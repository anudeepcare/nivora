import type { Research } from "./types";

type Estimate = NonNullable<Research["evidence"]>["estimates"][number];

/** One unambiguous annual observation per fiscal end and reporting currency.
 * Repeated copies are not independent coverage. Conflicting snapshots cannot
 * be ordered by recency without row-level revision dates. Do not merge them. */
export function annualForecastIntegrity(rows: Estimate[]) {
  const unique = new Map<string, Estimate>();
  const conflicts = new Set<string>();
  const keyFor = (x: Estimate) => x.date + "|" + (x.currency ?? "");
  const comparable = (x: Estimate) => [
    x.period.toUpperCase(),
    x.eps ?? null,
    x.epsLow ?? null,
    x.epsHigh ?? null,
    x.revenue ?? null,
    x.revenueLow ?? null,
    x.revenueHigh ?? null,
    x.analysts ?? null,
    x.revenueAnalysts ?? null,
  ];
  for (const row of rows) {
    if (!/^(annual|year|yearly)$/i.test(row.frequency)) continue;
    if (
      !Number.isFinite(Date.parse(row.date)) ||
      new Date(Date.parse(row.date)).toISOString().slice(0, 10) !== row.date
    )
      continue;
    const key = keyFor(row);
    const previous = unique.get(key);
    if (previous) {
      const values = comparable(row),
        other = comparable(previous);
      if (values.some((v, i) => !Object.is(v, other[i]))) conflicts.add(key);
    } else unique.set(key, { ...row, frequency: "annual" });
  }
  return {
    rows: [...unique.entries()]
      .filter(([key]) => !conflicts.has(key))
      .map(([, row]) => row)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (a.currency ?? "").localeCompare(b.currency ?? ""),
      ),
    conflicts: [...conflicts].sort(),
  };
}
