import { describe, expect, test } from 'vitest';
import {
  computeBuyCost,
  computeSellProceeds,
  maxLossPoints,
  normalizePricePoints,
  voidPayoutForShares
} from '@core/lmsr';

describe('LMSR deterministic math', () => {
  test('prices normalize to 100 points across options', () => {
    const prices = normalizePricePoints([0, 0, 0], 500);
    const sum = prices.reduce((total, value) => total + value, 0);
    expect(sum).toBe(100);
    for (const price of prices) {
      expect(price).toBeGreaterThanOrEqual(0);
      expect(price).toBeLessThanOrEqual(100);
    }
  });

  test('buy uses ceil and sell uses floor', () => {
    const qPoints = [0, 0];
    const buy = computeBuyCost(qPoints, 0, 5, 500);
    const afterBuy = [500, 0];
    const sell = computeSellProceeds(afterBuy, 0, 5, 500);

    expect(buy).toBe(311);
    expect(sell).toBe(310);
    expect(buy).toBeGreaterThanOrEqual(sell);
  });

  test('bounded max loss formula for market subsidy', () => {
    expect(maxLossPoints(2, 500)).toBe(347);
    expect(maxLossPoints(10, 500)).toBeGreaterThan(maxLossPoints(2, 500));
  });

  test('void payout follows floor((shares * 100) / option_count)', () => {
    expect(voidPayoutForShares(7, 3)).toBe(Math.floor((7 * 100) / 3));
    expect(voidPayoutForShares(1, 2)).toBe(50);
  });
});
