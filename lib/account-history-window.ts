/** Display-only slicing of already validated account equity. Never backfill observations. */
export function accountHistoryWindow(dates: string[], period: string) {
  const valid = dates
    .filter(
      (d) =>
        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().slice(0, 10) === d,
    )
    .sort();
  const end = valid.at(-1) ?? null;
  let cutoff = -Infinity;
  const months = (
    { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "2Y": 24 } as Record<string, number>
  )[period];
  if (end) {
    const time = Date.parse(end);
    if (months) {
      const d = new Date(time),
        target = new Date(
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1),
        );
      const lastDay = new Date(
        Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
      ).getUTCDate();
      target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
      cutoff = target.getTime();
    } else if (period === "YTD")
      cutoff = Date.parse(end.slice(0, 4) + "-01-01");
  }
  const actual = valid.filter((d) => Date.parse(d) >= cutoff);
  return {
    cutoff,
    requestedStart: Number.isFinite(cutoff)
      ? new Date(cutoff).toISOString().slice(0, 10)
      : null,
    actualStart: actual[0] ?? null,
    actualEnd: actual.at(-1) ?? null,
    shortHistory:
      !!end && Number.isFinite(cutoff) && Date.parse(valid[0]) > cutoff,
  };
}

type AccountPoint = { date: string; equity: number; netContributions: number };
type Comparison = { symbol: string; points: { date: string; value: number }[] };
/** Dollar P&L between two validated balances. The opening balance already
 * includes all transactions through its observation date. */
export function accountWindowChange(
  points: AccountPoint[],
  comparisons: Comparison[],
) {
  if (
    points.length < 2 ||
    points.some(
      (p, i) =>
        !Number.isFinite(p.equity) ||
        !Number.isFinite(p.netContributions) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ||
        !Number.isFinite(Date.parse(p.date)) ||
        new Date(p.date).toISOString().slice(0, 10) !== p.date ||
        (i > 0 && p.date <= points[i - 1].date),
    )
  )
    return null;
  const first = points[0],
    last = points.at(-1)!;
  const flows = last.netContributions - first.netContributions;
  const change = last.equity - first.equity;
  const gain = change - flows;
  if (![flows, change, gain].every(Number.isFinite)) return null;
  const differences = comparisons.flatMap((b) => {
    if (
      b.points.length !== points.length ||
      b.points.some(
        (p, i) => p.date !== points[i].date || !Number.isFinite(p.value),
      )
    )
      return [];
    const difference = change - (b.points.at(-1)!.value - b.points[0].value);
    return Number.isFinite(difference)
      ? [{ symbol: b.symbol, difference }]
      : [];
  });
  return { flows, change, gain, differences };
}
