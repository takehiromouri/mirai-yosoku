import { describe, expect, it } from 'vitest';
import { IdempotencyStore } from '../../packages/core/src/idempotency.js';
import { computeBuyCost, computeSellProceeds, normalizePricePoints } from '../../packages/core/src/lmsr.js';
import { Phase1Engine } from '../../packages/core/src/engine.js';
import { createInitialState, reconcileEventSources, reconcileStateSchema } from '../../packages/core/src/state.js';
import { calculateAgeInJst } from '../../packages/core/src/time.js';

describe('LMSR domain logic', () => {
  it('normalizes option prices to sum to 100', () => {
    const prices = normalizePricePoints([1500, 750, 0], 500);
    const total = prices.reduce((acc, value) => acc + value, 0);
    expect(total).toBe(100);
  });

  it('buy cost increases with share size', () => {
    const q = [0, 0];
    const cost5 = computeBuyCost(q, 0, 5, 500);
    const cost10 = computeBuyCost(q, 0, 10, 500);
    expect(cost10).toBeGreaterThan(cost5);
  });

  it('sell proceeds increase with share size', () => {
    const q = [2000, 0];
    const p5 = computeSellProceeds(q, 0, 5, 500);
    const p10 = computeSellProceeds(q, 0, 10, 500);
    expect(p10).toBeGreaterThanOrEqual(p5);
  });
});

describe('Idempotency store behavior', () => {
  it('replays same request body and rejects key reuse with different body', () => {
    const state = createInitialState();
    const store = new IdempotencyStore(state);

    const first = store.start('scope', 'key-1', { value: 1 });
    expect(first.replay).toBe(false);
    store.finish('scope', 'key-1', first.requestHash, 200, { ok: true });

    const replay = store.start('scope', 'key-1', { value: 1 });
    expect(replay.replay).toBe(true);
    expect(replay.statusCode).toBe(200);
    expect(replay.body).toEqual({ ok: true });

    expect(() => store.start('scope', 'key-1', { value: 2 })).toThrow(
      /Idempotency key reused with a different request body/
    );
  });
});

describe('JST age gate calculation', () => {
  it('enforces age >= 18 in JST', () => {
    const now = new Date('2026-02-14T12:00:00.000Z');
    expect(calculateAgeInJst('2008-02-15', now)).toBe(17);
    expect(calculateAgeInJst('2008-02-14', now)).toBe(18);
  });
});

describe('event source reconciliation', () => {
  it('removes legacy placeholder source and restores default real feeds', () => {
    const state = createInitialState();
    state.eventSources.clear();
    state.eventSources.set('source:official', {
      id: 'source:official',
      domain: 'example.com',
      feedUrl: 'https://example.com/feed.json'
    });

    reconcileEventSources(state);

    expect(state.eventSources.has('source:official')).toBe(false);
    expect(state.eventSources.has('source:nhk:top')).toBe(true);
    expect(state.eventSources.has('source:jma:regular')).toBe(true);
  });

  it('fills missing map fields when reconciling legacy state shapes', () => {
    const legacyState = {
      eventSources: new Map()
    };
    reconcileStateSchema(legacyState);
    expect(legacyState.jobs instanceof Map).toBe(true);
    expect(legacyState.operationalMetrics instanceof Map).toBe(true);
    expect(legacyState.operationalAlerts instanceof Map).toBe(true);
    expect(legacyState.eventSources.has('source:nhk:top')).toBe(true);
  });
});

describe('settlement run dedupe', () => {
  it('reuses active resolve run for same winning option across different idempotency keys', () => {
    const engine = new Phase1Engine({ allowlistStrictMode: false });
    const admin = [...engine.state.adminUsers.values()].find((row) => row.email === 'market@example.com');
    const now = Date.now();

    const created = engine.createMarket({
      adminId: admin.id,
      requestId: 'req-market',
      idempotencyKey: 'idem-market',
      title: 'resolve dedupe test',
      description: 'resolve dedupe test',
      category: 'スポーツ',
      options: [
        { label: 'はい', display_order: 1 },
        { label: 'いいえ', display_order: 2 }
      ],
      closeAt: new Date(now - 2 * 60 * 60_000).toISOString(),
      resolutionDate: new Date(now - 60 * 60_000).toISOString(),
      resolutionCriteria: 'official result',
      resolutionSourceHint: 'https://news.web.nhk/articles/result',
      status: 'open',
      reason: 'unit test'
    });
    const marketId = created.market_id;
    engine.closeMarketById(marketId, true);
    const winningOptionId = [...engine.state.marketOptions.values()].find((option) => option.marketId === marketId).id;

    const first = engine.adminResolveMarket({
      adminId: admin.id,
      requestId: 'req-resolve-1',
      idempotencyKey: 'idem-resolve-1',
      marketId,
      winningOptionId,
      resolutionNote: 'resolved',
      reason: 'unit test',
      evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'winner confirmed' }]
    });
    const second = engine.adminResolveMarket({
      adminId: admin.id,
      requestId: 'req-resolve-2',
      idempotencyKey: 'idem-resolve-2',
      marketId,
      winningOptionId,
      resolutionNote: 'resolved',
      reason: 'unit test',
      evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'winner confirmed' }]
    });

    const marketRuns = [...engine.state.settlementRuns.values()].filter((run) => run.marketId === marketId);
    expect(first.settlement_run_id).toBe(second.settlement_run_id);
    expect(second.settlement_status).toBe('queued');
    expect(marketRuns.length).toBe(1);
  });
});
