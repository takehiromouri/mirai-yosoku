import { describe, expect, it } from 'vitest';
import { candidateDraftSchema } from '../../packages/core/src/openrouter.js';

describe('OpenRouter candidate draft language policy', () => {
  it('accepts Japanese draft fields', () => {
    const parsed = candidateDraftSchema.parse({
      market_question: '東京都知事選の投票率は60%を超えるか？',
      market_description: '2026年の東京都知事選の最終投票率を対象とする予測マーケットです。',
      category: '政治',
      options: ['はい', 'いいえ'],
      resolution_criteria: '東京都選挙管理委員会の確定発表値を採用する。'
    });
    expect(parsed.market_question).toContain('東京都知事選');
  });

  it('rejects English-only draft fields', () => {
    const result = candidateDraftSchema.safeParse({
      market_question: 'Will turnout exceed 60% in Tokyo election?',
      market_description: 'This market resolves to the final turnout published by officials.',
      category: 'politics',
      options: ['Yes', 'No'],
      resolution_criteria: 'Use official election commission report.'
    });
    expect(result.success).toBe(false);
  });
});
