import { describe, expect, it } from 'vitest';
import { IdempotencyStore } from '../../packages/core/src/idempotency.js';
import { computeBuyCost, computeSellProceeds, normalizePricePoints } from '../../packages/core/src/lmsr.js';
import { createInitialState } from '../../packages/core/src/state.js';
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
