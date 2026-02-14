import { Decimal } from 'decimal.js';
import { PAYOUT_POINTS_PER_SHARE } from './constants.js';
Decimal.set({
    precision: 40,
    rounding: Decimal.ROUND_HALF_UP
});
function logSumExp(values) {
    const maxValue = Decimal.max(...values);
    const sum = values.reduce((accumulator, value) => {
        return accumulator.plus(value.minus(maxValue).exp());
    }, new Decimal(0));
    return maxValue.plus(sum.ln());
}
export function costFunction(qPoints, bPoints) {
    const terms = qPoints.map((value) => new Decimal(value).dividedBy(bPoints));
    return new Decimal(bPoints).mul(logSumExp(terms));
}
export function computeBuyCost(qPoints, targetIndex, shares, bPoints) {
    const deltaQ = shares * PAYOUT_POINTS_PER_SHARE;
    const next = qPoints.slice();
    next[targetIndex] += deltaQ;
    const raw = costFunction(next, bPoints).minus(costFunction(qPoints, bPoints));
    return raw.ceil().toNumber();
}
export function computeSellProceeds(qPoints, targetIndex, shares, bPoints) {
    const deltaQ = shares * PAYOUT_POINTS_PER_SHARE;
    const next = qPoints.slice();
    next[targetIndex] -= deltaQ;
    const raw = costFunction(qPoints, bPoints).minus(costFunction(next, bPoints));
    return raw.floor().toNumber();
}
export function computeRawProbabilities(qPoints, bPoints) {
    const exponentials = qPoints.map((value) => new Decimal(value).dividedBy(bPoints).exp());
    const denominator = exponentials.reduce((accumulator, value) => accumulator.plus(value), new Decimal(0));
    return exponentials.map((value) => value.dividedBy(denominator));
}
export function normalizePricePoints(qPoints, bPoints) {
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
export function priceForOption(qPoints, bPoints, optionIndex) {
    return normalizePricePoints(qPoints, bPoints)[optionIndex] ?? 0;
}
export function maxLossPoints(optionCount, bPoints) {
    return new Decimal(bPoints).mul(new Decimal(optionCount).ln()).ceil().toNumber();
}
export function voidPayoutForShares(totalShares, optionCount) {
    return new Decimal(totalShares)
        .mul(PAYOUT_POINTS_PER_SHARE)
        .dividedBy(optionCount)
        .floor()
        .toNumber();
}