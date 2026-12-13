import type { ResourceCache } from "./resource-cache";
import type { Company } from "./types";
import { cryptoSearchSymbol, searchListingKey } from "./search-selection.ts";

/** Only suggest listings actually seen in this session. The server owns the final list. */
export function quickSearch(
  query: string,
  cache: ResourceCache,
  now = Date.now(),
) {
  const term = query
    .trim()
    .replace(/^\$/, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (!term) return [];
  const crypto = cryptoSearchSymbol(term);
  const found = new Map<
    string,
    { company: Company; rank: number; at: number }
  >();
  function add(company: Company | undefined, at: number) {
    if (!company?.symbol || !company.name || !company.exchange) return;
    const symbol = company.symbol.toUpperCase(),
      name = company.name.toUpperCase();
    const rank =
      symbol === crypto
        ? 0
        : symbol === term
          ? 1
          : name === term
            ? 2
            : symbol.startsWith(term)
              ? 3
              : name.startsWith(term)
                ? 4
                : name.includes(term)
                  ? 5
                  : -1;
    if (rank < 0) return;
    const key = searchListingKey(company);
    if ((found.get(key)?.at ?? -Infinity) < at)
      found.set(key, { company, rank, at });
  }
  for (const [key, { value, at }] of cache) {
    if (at > now || now - at >= 300000) continue;
    if (key.startsWith("search?q=")) {
      const rows = (value as { results?: Company[] })?.results;
      if (Array.isArray(rows)) for (const c of rows) add(c, at);
    } else if (/^(quote:|research[:/])/.test(key))
      add((value as { company?: Company })?.company, at);
  }
  return [...found.values()]
    .sort(
      (a, b) =>
        a.rank - b.rank || a.company.symbol.localeCompare(b.company.symbol),
    )
    .slice(0, 8)
    .map((x) => x.company);
}

// Session cache only. Discovering peers and preloading results do not count as views.
export function rememberCompany(cache: ResourceCache, company: Company) {
  const rows = recentCompanies(cache).filter(
    (c) => c.symbol !== company.symbol,
  );
  cache.set("view:recent-companies", {
    at: Date.now(),
    value: [
      {
        symbol: company.symbol,
        name: company.name,
        assetType: company.assetType,
      },
      ...rows,
    ].slice(0, 4),
  });
}
export function recentCompanies(cache: ResourceCache) {
  return (
    (cache.get("view:recent-companies")?.value as
      | Pick<Company, "name" | "symbol" | "assetType">[]
      | undefined) ?? []
  );
}
