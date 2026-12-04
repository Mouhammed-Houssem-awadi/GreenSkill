// Summary statistics and the noise rule.
export function summarize(xs) {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  const q = (p) => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  return { n, min: s[0], median: q(0.5), max: s[n - 1], q1: q(0.25), q3: q(0.75), runs: xs };
}
/**
 * Noise rule: a difference is claimed only if the before and after ranges (min-max) do not overlap.
 * Lower is better for every metric here. Returns 'gain' | 'regression' | 'no-measurable-difference'.
 */
export function judge(before, after) {
  if (after.max < before.min) return 'gain';
  if (after.min > before.max) return 'regression';
  return 'no-measurable-difference';
}
export const pct = (before, after) => (before.median === 0 ? null : +(((after.median - before.median) / before.median) * 100).toFixed(1));
