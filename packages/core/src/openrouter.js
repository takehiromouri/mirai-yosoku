import { z } from 'zod';
import { AppError } from './errors.js';
import { sha256 } from './utils.js';

const japaneseCharRegex = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const MAX_LLM_ARTICLE_TEXT_CHARS = 20_000;
const MAX_LLM_FEED_SUMMARY_CHARS = 2_000;

function hasJapaneseText(value) {
    return japaneseCharRegex.test(value);
}

const candidateDraftSchema = z
    .object({
    market_question: z.string().trim().min(1).max(240),
    market_description: z.string().trim().min(1).max(2_000),
    category: z.string().trim().min(1).max(80),
    options: z.array(z.string().trim().min(1).max(80)).min(2).max(10),
    resolution_criteria: z.string().trim().min(1).max(2_000),
    resolution_source_hint: z.string().url().optional(),
    close_at_suggestion_utc: z.string().datetime().optional(),
    resolution_date_suggestion_utc: z.string().datetime().optional()
})
    .refine((value) => new Set(value.options.map((option) => option.toLowerCase())).size === value.options.length, {
    message: 'options must be unique',
    path: ['options']
})
    .refine((value) => hasJapaneseText(value.market_question), {
    message: 'market_question must contain Japanese text',
    path: ['market_question']
})
    .refine((value) => hasJapaneseText(value.market_description), {
    message: 'market_description must contain Japanese text',
    path: ['market_description']
})
    .refine((value) => value.options.every((option) => hasJapaneseText(option)), {
    message: 'options must contain Japanese text',
    path: ['options']
})
    .refine((value) => hasJapaneseText(value.resolution_criteria), {
    message: 'resolution_criteria must contain Japanese text',
    path: ['resolution_criteria']
})
    .refine((value) => hasJapaneseText(value.category), {
    message: 'category must contain Japanese text',
    path: ['category']
});

function buildCandidateDraftPrompt(input) {
  const trimmedArticleText = typeof input.articleText === 'string'
    ? input.articleText.slice(0, MAX_LLM_ARTICLE_TEXT_CHARS)
    : '';
  const trimmedFeedSummary = typeof input.feedSummary === 'string'
    ? input.feedSummary.slice(0, MAX_LLM_FEED_SUMMARY_CHARS)
    : '';
  return [
        {
            role: 'system',
            content: [
                'You are generating a prediction market draft.',
                'Return strict JSON only and follow the provided schema.',
                'Use objective, concise language and avoid sensational claims.',
                'Keep option labels short and mutually exclusive.',
                'All user-facing text fields MUST be written in Japanese (日本語).',
                'All timestamps must be UTC ISO-8601 if included.'
            ].join(' ')
        },
        {
            role: 'user',
            content: JSON.stringify({
                source_id: input.sourceId,
                source_domain: input.sourceDomain,
                source_url: input.sourceUrl,
                published_at: input.publishedAt,
                feed_title: input.feedTitle,
                feed_summary: trimmedFeedSummary,
                article_text: trimmedArticleText
            })
        }
    ];
}

function jsonSchemaForResponse() {
  // Keep the model constrained to machine-parseable JSON that maps directly to candidate conversion.
  return {
        name: 'candidate_market_draft',
        strict: true,
        schema: {
            type: 'object',
            additionalProperties: false,
            required: [
                'market_question',
                'market_description',
                'category',
                'options',
                'resolution_criteria',
                'resolution_source_hint',
                'close_at_suggestion_utc',
                'resolution_date_suggestion_utc'
            ],
            properties: {
                market_question: { type: 'string' },
                market_description: { type: 'string' },
                category: { type: 'string' },
                options: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 10,
                    items: { type: 'string' }
                },
                resolution_criteria: { type: 'string' },
                resolution_source_hint: { type: ['string', 'null'] },
                close_at_suggestion_utc: { type: ['string', 'null'] },
                resolution_date_suggestion_utc: { type: ['string', 'null'] }
            }
        }
    };
}

function normalizeOptionalNulls(rawObject) {
    if (!rawObject || typeof rawObject !== 'object') {
        return rawObject;
    }
    const normalized = { ...rawObject };
    const optionalKeys = ['resolution_source_hint', 'close_at_suggestion_utc', 'resolution_date_suggestion_utc'];
    for (const key of optionalKeys) {
        if (normalized[key] === null) {
            delete normalized[key];
        }
    }
    if (typeof normalized.resolution_source_hint === 'string') {
        try {
            // Drop non-URL hints instead of failing the entire draft.
            // Gemini can return plain text in this optional field.
            new URL(normalized.resolution_source_hint);
        }
        catch {
            delete normalized.resolution_source_hint;
        }
    }
    if (Array.isArray(normalized.options)) {
        normalized.options = normalized.options.map((option) => {
            if (typeof option !== 'string') {
                return option;
            }
            const trimmed = option.trim();
            const lower = trimmed.toLowerCase();
            if (lower === 'yes' || lower === 'true') {
                return 'はい';
            }
            if (lower === 'no' || lower === 'false') {
                return 'いいえ';
            }
            return option;
        });
    }
    return normalized;
}

function extractJsonText(payload) {
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
        return content;
    }
    if (Array.isArray(content)) {
        const textBlocks = content
            .filter((entry) => entry && typeof entry === 'object' && typeof entry.text === 'string')
            .map((entry) => entry.text);
        if (textBlocks.length > 0) {
            return textBlocks.join('\n');
        }
    }
    throw new Error('OpenRouter response missing assistant content');
}

function parseJsonObject(rawText) {
    try {
        return JSON.parse(rawText);
    }
    catch {
        const start = rawText.indexOf('{');
        const end = rawText.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return JSON.parse(rawText.slice(start, end + 1));
        }
        throw new Error('OpenRouter response did not contain parseable JSON');
    }
}

async function postWithTimeout(fetchImpl, url, options, timeoutMs) {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);
    try {
        const response = await fetchImpl(url, {
            ...options,
            signal: abortController.signal
        });
        return response;
    }
    finally {
        clearTimeout(timeoutId);
    }
}

export class OpenRouterClient {
    config;
    fetchImpl;
    constructor(config, fetchImpl = fetch) {
        this.config = config;
        this.fetchImpl = fetchImpl;
    }
    promptHash(input) {
        const prompt = buildCandidateDraftPrompt(input);
        return sha256(JSON.stringify(prompt));
    }
  async generateCandidateDraft(input) {
        if (!this.config.openRouterApiKey) {
            throw new AppError('VALIDATION_FAILED', 'OPENROUTER_API_KEY is required for LLM candidate generation.');
        }
        const prompt = buildCandidateDraftPrompt(input);
        const promptHash = sha256(JSON.stringify(prompt));
    let lastError = null;
    // Retry budget is fixed by config; caller drops candidate after this method fails.
    for (let attempt = 1; attempt <= this.config.openRouterMaxRetries; attempt += 1) {
            try {
                const response = await postWithTimeout(this.fetchImpl, `${this.config.openRouterBaseUrl.replace(/\/$/, '')}/chat/completions`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${this.config.openRouterApiKey}`
                    },
                    body: JSON.stringify({
                        model: this.config.openRouterModel,
                        messages: prompt,
                        response_format: {
                            type: 'json_schema',
                            json_schema: jsonSchemaForResponse()
                        }
                    })
                }, this.config.openRouterTimeoutMs);
                if (!response.ok) {
                    const text = await response.text().catch(() => '');
                    throw new Error(`OpenRouter HTTP ${response.status}: ${text.slice(0, 300)}`);
                }
                const payload = await response.json();
                const rawText = extractJsonText(payload);
                const rawObject = parseJsonObject(rawText);
                const parsed = candidateDraftSchema.parse(normalizeOptionalNulls(rawObject));
                return {
                    draft: parsed,
                    promptHash,
                    llmOutputSha256: sha256(JSON.stringify(rawObject)),
                    model: String(payload?.model ?? this.config.openRouterModel),
                    retriesUsed: attempt - 1
                };
            }
            catch (error) {
                lastError = error;
            }
        }
        const message = lastError instanceof Error ? lastError.message : 'unknown OpenRouter error';
        throw new AppError('VALIDATION_FAILED', `OpenRouter candidate generation failed after retries: ${message}`);
    }
}

export function createOpenRouterClient(config, fetchImpl = fetch) {
    return new OpenRouterClient(config, fetchImpl);
}

export { candidateDraftSchema };
