export type Smart = {
  mode: "Off" | "Essential" | "Balanced" | "Comprehensive";
  watch: boolean;
  news: boolean;
  filings: boolean;
  research: boolean;
  overnight: boolean;
  amounts: boolean;
  favorites: string;
  threshold: number;
  weight: number;
};
export const initialSmart: Smart = {
  mode: "Off",
  watch: true,
  news: true,
  filings: true,
  research: true,
  overnight: false,
  amounts: false,
  favorites: "",
  threshold: 5,
  weight: 20,
};
export function parseSmart(v: Smart): Smart | null {
  if (
    !v ||
    !["Off", "Essential", "Balanced", "Comprehensive"].includes(v.mode) ||
    ![5, 10, 15, 20].includes(v.threshold) ||
    ![10, 15, 20, 25, 30, 50, 100].includes(v.weight) ||
    typeof v.favorites !== "string" ||
    v.favorites.length > 400
  )
    return null;
  for (const k of [
    "watch",
    "news",
    "filings",
    "research",
    "overnight",
    "amounts",
  ] as const)
    if (typeof v[k] !== "boolean") return null;
  const names = v.favorites
    .toUpperCase()
    .split(/[,\s]+/)
    .filter(Boolean);
  if (
    names.length > 20 ||
    names.some((n) => !/^[A-Z0-9][A-Z0-9.-]{0,14}(\/USD)?$/.test(n))
  )
    return null;
  return {
    mode: v.mode,
    watch: v.watch,
    news: v.news,
    filings: v.filings,
    research: v.research,
    overnight: v.overnight,
    amounts: v.amounts,
    threshold: v.threshold,
    weight: v.weight,
    favorites: [...new Set(names)].join(","),
  };
}
export function tier(change: number, old: number) {
  const level =
    [20, 15, 10, 5, 3].find((n) => Math.abs(change) + 1e-9 >= n) ?? 0;
  return Number.isFinite(change) && level > old ? level : 0;
}
export function classify(t: string) {
  if (
    /\b(bankrupt\w*|default|going concern|restatement|fraud|investigation|liquidity crisis)\b/i.test(
      t,
    )
  )
    return "Risk disclosure";
  if (
    /\b(offering|dilution|convertible notes|share issuance|shelf registration)\b/i.test(
      t,
    )
  )
    return "Financing";
  if (/\b(earnings|guidance|quarterly results|revenue outlook|eps)\b/i.test(t))
    return "Results and outlook";
  if (
    /\b(merger|acquisition|acquire[sd]?|contract|resigns?|steps down|takeover|fda approval)\b/i.test(
      t,
    )
  )
    return "Company development";
  if (/analyst|price target|upgrade|downgrade/i.test(t))
    return "Analyst update";
  return "News";
}
export function forms(
  recent: Record<string, string[]>,
  cik: string,
  day: string,
) {
  if (!/^\d{1,10}$/.test(cik) || !Array.isArray(recent?.form)) return [];
  return recent.form.slice(0, 200).flatMap((form, i) => {
    const date = recent.filingDate?.[i],
      acc = recent.accessionNumber?.[i],
      doc = recent.primaryDocument?.[i];
    if (
      !/^(10-K|10-Q|8-K|4|S-1|S-3|424B\d*|SC 13[DG]|SCHEDULE 13[DG]|13F-HR|6-K|20-F)(\/A)?$/.test(
        form,
      ) ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      date > day ||
      !/^\d{10}-\d\d-\d{6}$/.test(acc) ||
      !doc ||
      !/^[-\w.]+\.(htm[l]?|xml|txt)$/i.test(doc)
    )
      return [];
    return [
      {
        form,
        date,
        title: String(recent.primaryDocDescription?.[i] || form).slice(0, 120),
        url:
          "https://www.sec.gov/Archives/edgar/data/" +
          Number(cik) +
          "/" +
          acc.replaceAll("-", "") +
          "/" +
          doc,
      },
    ];
  });
}
