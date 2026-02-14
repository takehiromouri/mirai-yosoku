import { describe, expect, it } from 'vitest';
import {
  computeBuyCost,
  computeSellProceeds,
  maxLossPoints,
  normalizePricePoints,
  voidPayoutForShares
} from '../../packages/core/src/lmsr.js';
import { calculateAgeInJst } from '../../packages/core/src/time.js';

describe('LMSR core math', () => {
  it('normalizes price points to exactly 100 across options', () => {
    const prices = normalizePricePoints([0, 0, 0], 500);
    expect(prices.reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it('buy cost increases with more shares', () => {
    const q = [0, 0];
    const cost5 = computeBuyCost(q, 0, 5, 500);
    const cost10 = computeBuyCost(q, 0, 10, 500);
    expect(cost10).toBeGreaterThan(cost5);
  });

  it('sell proceeds are floor-rounded and never exceed buy cost for same move', () => {
    const q = [0, 0];
    const buy = computeBuyCost(q, 0, 5, 500);
    const qAfterBuy = [500, 0];
    const sell = computeSellProceeds(qAfterBuy, 0, 5, 500);
    expect(sell).toBeLessThanOrEqual(buy);
  });

  it('max loss is positive and bounded by option count', () => {
    const loss2 = maxLossPoints(2, 500);
    const loss5 = maxLossPoints(5, 500);
    expect(loss2).toBeGreaterThan(0);
    expect(loss5).toBeGreaterThan(loss2);
  });

  it('void payout follows floor((shares * 100) / option_count)', () => {
    expect(voidPayoutForShares(5, 2)).toBe(250);
    expect(voidPayoutForShares(5, 3)).toBe(166);
  });
});

describe('JST age gate', () => {
  it('calculates age boundary in JST', () => {
    const now = new Date('2026-02-14T03:00:00.000Z');
    expect(calculateAgeInJst('2008-02-14', now)).toBe(18);
    expect(calculateAgeInJst('2008-02-15', now)).toBe(17);
  });
});
