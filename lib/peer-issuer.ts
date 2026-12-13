// A conservative name match for alternate depositary listings. Keep unrelated
// companies with similar prefixes separate, even in the same industry.
export function issuerKey(name: string | undefined, symbol: string) {
  const key = name
    ?.toLowerCase()
    .replace(/[.,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /(?: (?:sponsored|unsponsored|adr|adrs|ads|american depositary shares?|american depositary receipts?|corporation|corp|limited|ltd|incorporated|inc|plc))+$/,
      "",
    );
  return key ? "name:" + key : "symbol:" + symbol;
}
export function uniqueIssuers<T extends { name: string; symbol: string }>(
  rows: T[],
  subject?: string,
) {
  const seen = new Set(subject ? [issuerKey(subject, "")] : []);
  return rows.filter((row) => {
    const key = issuerKey(row.name, row.symbol);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
