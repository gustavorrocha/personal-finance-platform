/**
 * Splits `cash` among investment classes without selling anything. Every class below
 * its target share (of the portfolio after the contribution) gets part of the cash in
 * proportion to what it lacks, so each moves the same fraction of the way to its target
 * and a small class is never left out. Cash beyond the gaps (targets under 100%) is
 * split by the targets. Amounts come back in cents and always add up to the cash.
 */
export function splitContribution(
  held: number[],
  targets: number[],
  cash: number,
): number[] {
  const total = held.reduce((sum, value) => sum + value, 0) + cash;
  const gaps = held.map((value, index) =>
    Math.max(0, (targets[index] / 100) * total - value),
  );
  const short = gaps.reduce((sum, gap) => sum + gap, 0);
  const weight = targets.reduce((sum, target) => sum + target, 0);
  const raw = gaps.map((gap, index) =>
    cash <= 0
      ? 0
      : short >= cash
        ? (cash * gap) / short
        : gap + (weight > 0 ? ((cash - short) * targets[index]) / weight : 0),
  );
  const cents = raw.map((value) => Math.floor(value * 100));
  let rest = Math.round(cash * 100) - cents.reduce((a, b) => a + b, 0);
  const byRemainder = raw
    .map((value, index) => ({ index, part: value * 100 - cents[index] }))
    .filter(({ index }) => raw[index] > 0)
    .sort((a, b) => b.part - a.part);
  for (let i = 0; rest > 0 && byRemainder.length > 0; i++, rest--)
    cents[byRemainder[i % byRemainder.length].index]++;
  return cents.map((value) => value / 100);
}
