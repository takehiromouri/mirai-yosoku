import { canonicalUrl, parseDomain, sha256 } from '../../../packages/core/src/utils.js';

function toIsoWindow(date, intervalMinutes) {
  const windowMs = Math.max(intervalMinutes, 1) * 60_000;
  const floored = Math.floor(date.getTime() / windowMs) * windowMs;
  return new Date(floored).toISOString().slice(0, 16).replace(/[-:T]/g, '');
}

function parseRssItems(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  for (const block of blocks) {
    const title = normalizeXmlText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const url = normalizeXmlText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const summary = normalizeXmlText(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    const publishedAt = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]?.trim() ?? '';
    if (!title || !url) {
      continue;
    }
    items.push({
      title,
      url,
      summary,
      published_at: publishedAt ? new Date(publishedAt).toISOString() : new Date().toISOString()
    });
  }
  return items;
}

function parseAtomEntries(xml) {
  const items = [];
  const blocks = xml.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of blocks) {
    const title = normalizeXmlText(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link =
      block.match(/<link[^>]*href="([^"]+)"/i)?.[1]?.trim() ??
      normalizeXmlText(block.match(/<id[^>]*>([\s\S]*?)<\/id>/i)?.[1] ?? '');
    const summary =
      normalizeXmlText(block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ?? '') ||
      normalizeXmlText(block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ?? '');
    const publishedAt = (
      normalizeXmlText(block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1] ?? '') ||
      normalizeXmlText(block.match(/<published[^>]*>([\s\S]*?)<\/published>/i)?.[1] ?? '')
    );
    if (!title || !link) {
      continue;
    }
    items.push({
      title,
      url: link,
      summary,
      published_at: publishedAt ? new Date(publishedAt).toISOString() : new Date().toISOString()
    });
  }
  return items;
}

function parseRdfItems(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  for (const block of blocks) {
    const title = normalizeXmlText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const url = normalizeXmlText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const summary = normalizeXmlText(block.match(/<dc:subject>([\s\S]*?)<\/dc:subject>/i)?.[1] ?? '');
    const publishedAt = normalizeXmlText(block.match(/<dc:date>([\s\S]*?)<\/dc:date>/i)?.[1] ?? '');
    if (!title || !url) {
      continue;
    }
    items.push({
      title,
      url,
      summary,
      published_at: publishedAt ? new Date(publishedAt).toISOString() : new Date().toISOString()
    });
  }
  return items;
}

function normalizeXmlText(value) {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJsonFeed(payloadText) {
  const payload = JSON.parse(payloadText);
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.items)) {
    return payload.items;
  }
  return [];
}

async function fetchWithTimeout(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchFeedEntries(source, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const response = await fetchWithTimeout(fetchImpl, source.feedUrl, timeoutMs);
  if (!response.ok) {
    throw new Error(`Feed fetch failed with HTTP ${response.status}`);
  }
  const text = await response.text();
  const sourceType = String(source.type ?? 'json').toLowerCase();
  const rawItems =
    sourceType === 'rss'
      ? parseRssItems(text)
      : sourceType === 'atom'
        ? parseAtomEntries(text)
        : sourceType === 'rdf'
          ? parseRdfItems(text)
          : parseJsonFeed(text);
  return rawItems
    .map((item) => {
      const title = String(item.title ?? '').trim();
      const url = String(item.url ?? item.link ?? '').trim();
      if (!title || !url) {
        return null;
      }
      return {
        title,
        url,
        summary: String(item.summary ?? item.description ?? '').trim(),
        publishedAt: String(item.published_at ?? item.publishedAt ?? item.pubDate ?? new Date().toISOString()),
        canonicalUrl: canonicalUrl(url),
        sourceDomain: parseDomain(url)
      };
    })
    .filter(Boolean);
}

export async function fetchArticleText(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxBytes = options.maxBytes ?? 1_048_576;
  const response = await fetchWithTimeout(fetchImpl, url, timeoutMs);
  const body = await response.text();
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    text: body.slice(0, maxBytes),
    sha256: sha256(body.slice(0, maxBytes))
  };
}

export function ingestWindowKey(now, source) {
  return toIsoWindow(now, source.fetchIntervalMinutes ?? 10);
}
