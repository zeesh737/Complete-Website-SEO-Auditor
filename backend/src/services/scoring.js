export function score(checks, weights) {
  const buckets = {};
  for (const check of checks) {
    if (!check.tested) continue;
    const bucket = buckets[check.category] ??= { earned: 0, possible: 0, testedChecks: 0 };
    const weight = check.weight ?? 1;
    const value = Number.isFinite(check.value)
      ? Math.max(0, Math.min(1, check.value))
      : check.passed ? 1 : 0;
    bucket.possible += weight;
    bucket.earned += weight * value;
    bucket.testedChecks++;
  }

  const categories = Object.fromEntries(
    Object.entries(buckets).map(([key, bucket]) => [
      key,
      bucket.possible ? Math.round((bucket.earned / bucket.possible) * 1000) / 10 : null,
    ]),
  );
  const active = Object.entries(categories).filter(([key, value]) => value !== null && weights[key] > 0);
  const totalWeight = active.reduce((sum, [key]) => sum + weights[key], 0);

  return {
    overall: totalWeight
      ? Math.round((active.reduce((sum, [key, value]) => sum + weights[key] * value, 0) / totalWeight) * 10) / 10
      : null,
    categories,
    coverage: buckets,
    note: "Only tested checks contribute; untested categories are excluded.",
  };
}
