import { Decimal } from 'decimal.js';
import { PAYOUT_POINTS_PER_SHARE } from '@core/constants';

Decimal.set({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP
});

export interface Quote {
  costPoints?: number;
  proceedsPoints?: number;
  pricePointsPerShare: number;
}

function logSumExp(values: Decimal[]): Decimal {
  const maxValue = Decimal.max(...values);
  const sum = values.reduce((accumulator, value) => {
    return accumulator.plus(value.minus(maxValue).exp());
  }, new Decimal(0));

  return maxValue.plus(sum.ln());
}

export function costFunction(qPoints: number[], bPoints: number): Decimal {
  const terms = qPoints.map((value) => new Decimal(value).dividedBy(bPoints));
  return new Decimal(bPoints).mul(logSumExp(terms));
}

export function computeBuyCost(
  qPoints: number[],
  targetIndex: number,
  shares: number,
  bPoints: number
): number {
  const deltaQ = shares * PAYOUT_POINTS_PER_SHARE;
  const next = qPoints.slice();
  next[targetIndex] += deltaQ;

  const raw = costFunction(next, bPoints).minus(costFunction(qPoints, bPoints));
  return raw.ceil().toNumber();
}

export function computeSellProceeds(
  qPoints: number[],
  targetIndex: number,
  shares: number,
  bPoints: number
): number {
  const deltaQ = shares * PAYOUT_POINTS_PER_SHARE;
  const next = qPoints.slice();
  next[targetIndex] -= deltaQ;

  const raw = costFunction(qPoints, bPoints).minus(costFunction(next, bPoints));
  return raw.floor().toNumber();
}

export function computeRawProbabilities(qPoints: number[], bPoints: number): Decimal[] {
  const exponentials = qPoints.map((value) => new Decimal(value).dividedBy(bPoints).exp());
  const denominator = exponentials.reduce((accumulator, value) => accumulator.plus(value), new Decimal(0));
  return exponentials.map((value) => value.dividedBy(denominator));
}

export function normalizePricePoints(qPoints: number[], bPoints: number): number[] {
  const probabilities = computeRawProbabilities(qPoints, bPoints);
  const rawPrices = probabilities.map((value) => value.mul(PAYOUT_POINTS_PER_SHARE));

  const rounded = rawPrices.map((value) => value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
  const sum = rounded.reduce((accumulator, value) => accumulator + value, 0);

  if (sum !== PAYOUT_POINTS_PER_SHARE) {
    let bestIndex = 0;
    for (let index = 1; index < rawPrices.length; index += 1) {
      if (rawPrices[index].greaterThan(rawPrices[bestIndex])) {
        bestIndex = index;
      }
    }

    rounded[bestIndex] += PAYOUT_POINTS_PER_SHARE - sum;
  }

  return rounded;
}

export function priceForOption(qPoints: number[], bPoints: number, optionIndex: number): number {
  return normalizePricePoints(qPoints, bPoints)[optionIndex] ?? 0;
}

export function maxLossPoints(optionCount: number, bPoints: number): number {
  return new Decimal(bPoints).mul(new Decimal(optionCount).ln()).ceil().toNumber();
}

export function voidPayoutForShares(totalShares: number, optionCount: number): number {
  return new Decimal(totalShares)
    .mul(PAYOUT_POINTS_PER_SHARE)
    .dividedBy(optionCount)
    .floor()
    .toNumber();
}
