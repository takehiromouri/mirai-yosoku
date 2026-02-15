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
    expect(legacyState.marketOptionIdsByMarketId instanceof Map).toBe(true);
    expect(legacyState.latestProbabilitySnapshotIdByMarketId instanceof Map).toBe(true);
    expect(legacyState.ledgerEntryIdByIdempotencyKey instanceof Map).toBe(true);
    expect(legacyState.tradeIdsByUserId instanceof Map).toBe(true);
    expect(legacyState.settlementMarketIdsByUserId instanceof Map).toBe(true);
    expect(legacyState.jobIdByJobKey instanceof Map).toBe(true);
    expect(legacyState.eventSources.has('source:nhk:top')).toBe(true);
  });
});

describe('ledger balance index', () => {
  it('rebuilds account balances from ledger entries during state reconciliation', () => {
    const state = createInitialState();
    state.ledgerEntries.set('entry-1', {
      id: 'entry-1',
      accountId: 'ledger:platform',
      amount: -200,
      type: 'test',
      referenceType: 'test',
      referenceId: '1',
      idempotencyKey: null,
      reason: null,
      createdAt: '2026-02-14T00:00:00.000Z'
    });
    state.ledgerEntries.set('entry-2', {
      id: 'entry-2',
      accountId: 'ledger:platform',
      amount: 10,
      type: 'test',
      referenceType: 'test',
      referenceId: '2',
      idempotencyKey: null,
      reason: null,
      createdAt: '2026-02-14T00:00:00.000Z'
    });

    state.ledgerBalanceByAccountId.clear();
    reconcileStateSchema(state);
    expect(state.ledgerBalanceByAccountId.get('ledger:platform')).toBe(9_999_810);
  });

  it('rebuilds user trade and settlement indexes during reconciliation', () => {
    const state = createInitialState();
    state.trades.set('trade-1', {
      id: 'trade-1',
      userId: 'user-1',
      marketId: 'market-1',
      optionId: 'option-1',
      side: 'buy',
      shares: 1,
      costPoints: 100,
      proceedsPoints: null,
      createdAt: '2026-02-14T00:00:00.000Z',
      idempotencyKey: 'idem-1'
    });
    state.settlementByMarketId.set('market-1', {
      marketId: 'market-1',
      resultType: 'resolved',
      settledAt: '2026-02-14T01:00:00.000Z',
      winnerOptionId: 'option-1',
      payoutByUserId: { 'user-1': 100 },
      voidPayoutByUserId: {}
    });

    state.tradeIdsByUserId.clear();
    state.settlementMarketIdsByUserId.clear();
    reconcileStateSchema(state);

    expect(state.tradeIdsByUserId.get('user-1')).toEqual(['trade-1']);
    expect(state.settlementMarketIdsByUserId.get('user-1')).toEqual(['market-1']);
  });

  it('rebuilds option, snapshot, ledger-idempotency, and job-key indexes during reconciliation', () => {
    const state = createInitialState();
    state.marketOptions.set('option-1', {
      id: 'option-1',
      marketId: 'market-1',
      label: 'yes',
      displayOrder: 2,
      qPoints: 0,
      isWinner: null
    });
    state.marketOptions.set('option-2', {
      id: 'option-2',
      marketId: 'market-1',
      label: 'no',
      displayOrder: 1,
      qPoints: 0,
      isWinner: null
    });
    state.probabilitySnapshots.set('snapshot-old', {
      id: 'snapshot-old',
      marketId: 'market-1',
      snapshotAt: '2026-02-14T00:00:00.000Z',
      bPoints: 500,
      options: []
    });
    state.probabilitySnapshots.set('snapshot-new', {
      id: 'snapshot-new',
      marketId: 'market-1',
      snapshotAt: '2026-02-14T01:00:00.000Z',
      bPoints: 500,
      options: []
    });
    state.ledgerEntries.set('entry-a', {
      id: 'entry-a',
      accountId: 'ledger:platform',
      amount: -10,
      type: 'test',
      referenceType: 'test',
      referenceId: 'a',
      idempotencyKey: 'idem-a',
      reason: null,
      createdAt: '2026-02-14T00:00:00.000Z'
    });
    state.jobs.set('job-a', {
      id: 'job-a',
      jobKey: 'market.close:1',
      jobType: 'market.close',
      payload: { market_id: '1' },
      status: 'queued',
      attempts: 0,
      maxAttempts: 3,
      scheduledAt: '2026-02-14T00:00:00.000Z',
      startedAt: null,
      finishedAt: null,
      lastError: null,
      createdAt: '2026-02-14T00:00:00.000Z',
      updatedAt: '2026-02-14T00:00:00.000Z'
    });

    state.marketOptionIdsByMarketId.clear();
    state.latestProbabilitySnapshotIdByMarketId.clear();
    state.ledgerEntryIdByIdempotencyKey.clear();
    state.jobIdByJobKey.clear();
    reconcileStateSchema(state);

    expect(state.marketOptionIdsByMarketId.get('market-1')).toEqual(['option-2', 'option-1']);
    expect(state.latestProbabilitySnapshotIdByMarketId.get('market-1')).toBe('snapshot-new');
    expect(state.ledgerEntryIdByIdempotencyKey.get('idem-a')).toBe('entry-a');
    expect(state.jobIdByJobKey.get('market.close:1')).toBe('job-a');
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

describe('engine housekeeping', () => {
  it('prunes stale idempotency records by retention', () => {
    const engine = new Phase1Engine({
      housekeepingIntervalSeconds: 0,
      idempotencyRetentionSeconds: 60
    });
    const now = new Date('2026-02-14T00:10:00.000Z');
    engine.setNowProvider(() => now);

    engine.state.idempotencyRecords.set('old', {
      key: 'old',
      scope: 'scope',
      requestHash: 'hash-old',
      statusCode: 200,
      responseBody: { ok: true },
      createdAt: '2026-02-14T00:00:00.000Z'
    });
    engine.state.idempotencyRecords.set('fresh', {
      key: 'fresh',
      scope: 'scope',
      requestHash: 'hash-fresh',
      statusCode: 200,
      responseBody: { ok: true },
      createdAt: '2026-02-14T00:09:30.000Z'
    });

    const result = engine.runHousekeeping();
    expect(result.idempotency_pruned).toBe(1);
    expect(engine.state.idempotencyRecords.has('old')).toBe(false);
    expect(engine.state.idempotencyRecords.has('fresh')).toBe(true);
  });

  it('bounds housekeeping scans to avoid large one-pass sweeps', () => {
    const engine = new Phase1Engine({
      housekeepingIntervalSeconds: 0,
      housekeepingScanLimit: 1,
      idempotencyRetentionSeconds: 60
    });
    const now = new Date('2026-02-14T00:10:00.000Z');
    engine.setNowProvider(() => now);

    engine.state.idempotencyRecords.set('old-1', {
      key: 'old-1',
      scope: 'scope',
      requestHash: 'hash-old-1',
      statusCode: 200,
      responseBody: { ok: true },
      createdAt: '2026-02-14T00:00:00.000Z'
    });
    engine.state.idempotencyRecords.set('old-2', {
      key: 'old-2',
      scope: 'scope',
      requestHash: 'hash-old-2',
      statusCode: 200,
      responseBody: { ok: true },
      createdAt: '2026-02-14T00:00:00.000Z'
    });

    const result = engine.runHousekeeping();
    expect(result.idempotency_pruned).toBe(1);
    expect(engine.state.idempotencyRecords.size).toBe(1);
  });

  it('prunes expired rate-limit counters by retention', () => {
    const engine = new Phase1Engine({
      housekeepingIntervalSeconds: 0,
      rateLimitRetentionSeconds: 60
    });
    const now = new Date('2026-02-14T00:10:00.000Z');
    engine.setNowProvider(() => now);

    engine.state.rateLimitCounters.set('expired', {
      id: 'expired',
      key: 'user-1',
      windowSeconds: 60,
      windowStartEpochSeconds: Math.floor(new Date('2026-02-14T00:00:00.000Z').getTime() / 1000),
      count: 3
    });
    engine.state.rateLimitCounters.set('active', {
      id: 'active',
      key: 'user-1',
      windowSeconds: 60,
      windowStartEpochSeconds: Math.floor(new Date('2026-02-14T00:09:00.000Z').getTime() / 1000),
      count: 1
    });

    const result = engine.runHousekeeping();
    expect(result.rate_limits_pruned).toBe(1);
    expect(engine.state.rateLimitCounters.has('expired')).toBe(false);
    expect(engine.state.rateLimitCounters.has('active')).toBe(true);
  });

  it('prunes terminal outbox events by retention', () => {
    const engine = new Phase1Engine({
      housekeepingIntervalSeconds: 0,
      outboxRetentionSeconds: 60
    });
    const now = new Date('2026-02-14T00:10:00.000Z');
    engine.setNowProvider(() => now);

    engine.state.outboxEvents.set('stale', {
      id: 'stale',
      status: 'delivered',
      eventType: 'market_resolved',
      payload: {},
      createdAt: '2026-02-14T00:00:00.000Z',
      deliveredAt: '2026-02-14T00:01:00.000Z',
      attempts: 1,
      nextAttemptAt: null,
      lastError: null
    });
    engine.state.outboxEvents.set('fresh', {
      id: 'fresh',
      status: 'failed',
      eventType: 'market_resolved',
      payload: {},
      createdAt: '2026-02-14T00:09:30.000Z',
      deliveredAt: '2026-02-14T00:09:30.000Z',
      attempts: 2,
      nextAttemptAt: null,
      lastError: 'failed'
    });
    engine.state.outboxEvents.set('pending', {
      id: 'pending',
      status: 'pending',
      eventType: 'market_resolved',
      payload: {},
      createdAt: '2026-02-14T00:00:00.000Z',
      deliveredAt: null,
      attempts: 0,
      nextAttemptAt: null,
      lastError: null
    });

    const result = engine.runHousekeeping();
    expect(result.outbox_pruned).toBe(1);
    expect(engine.state.outboxEvents.has('stale')).toBe(false);
    expect(engine.state.outboxEvents.has('fresh')).toBe(true);
    expect(engine.state.outboxEvents.has('pending')).toBe(true);
  });
});
