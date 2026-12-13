export const amount = (
  n: number | null | undefined,
  currency = "USD",
  compact = false,
) => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (!/^[A-Z]{3}$/.test(currency))
    return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} · ${currency || "currency unknown"}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: compact ? 0 : 2,
    maximumFractionDigits: compact ? 1 : 2,
  }).format(n);
};
export const percent = (n: number | null | undefined, signed = false) =>
  typeof n !== "number" || !Number.isFinite(n)
    ? "—"
    : `${signed && n > 0 ? "+" : ""}${n.toFixed(1)}%`;
export const dateLabel = (s: string | null | undefined) =>
  s && Number.isFinite(Date.parse(s))
    ? new Date(s).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Date unavailable";
export const words = (s: string) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export function symbolInput(value: unknown) {
  let s = String(value ?? "")
    .trim()
    .toUpperCase();
  if (/^[A-Z0-9]{2,10}-USD$/.test(s)) s = s.replace(/-USD$/, "/USD");
  s =
    (
      {
        BTCUSD: "BTC/USD",
        "BTC-USD": "BTC/USD",
        BITCOIN: "BTC/USD",
        ETHUSD: "ETH/USD",
        "ETH-USD": "ETH/USD",
        ETHEREUM: "ETH/USD",
      } as Record<string, string>
    )[s] ?? s;
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}(\/[A-Z]{3,5})?$/.test(s))
    throw Error("Enter a valid stock symbol or crypto pair.");
  return s;
}
export const quoteTime = (
  s: string | null | undefined,
  compact = false,
  now = new Date(),
) => {
  if (!s || !Number.isFinite(Date.parse(s))) return "Timestamp unavailable";
  const date = new Date(s);
  const today =
    date.toLocaleDateString("en-US") === now.toLocaleDateString("en-US");
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  if (compact)
    return today
      ? time
      : `${date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })} · ${time}`;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
};
/** Per-share or per-unit prices: keeps enough decimals for sub-dollar instruments
 * so adjacent levels stay distinguishable, and compacts only very large values. */
export const priceAmount = (n: number | null | undefined, currency = "USD") => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const size = Math.abs(n);
  if (size >= 100000) return amount(n, currency, true);
  if (size >= 1 || size === 0 || !/^[A-Z]{3}$/.test(currency))
    return amount(n, currency);
  const digits = Math.min(10, Math.max(2, Math.ceil(-Math.log10(size)) + 3));
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(n);
};

/** A single linear scale for all cases. The tick is the dated reference.
 * Keep negative and zero values distinct from missing observations. */
export function comparisonScale(
  values: readonly number[],
  reference?: number | null,
) {
  const ref =
    reference != null && Number.isFinite(reference) && reference > 0
      ? reference
      : null;
  const finite = values.filter(Number.isFinite);
  const low = Math.min(0, ...finite);
  const high = Math.max(0, ref ?? 0, ...finite);
  const span = high - low;
  const position = (n: number) => (span ? ((n - low) / span) * 100 : 0);
  const zero = position(0);
  const size = Math.max(...finite.map((n) => Math.abs(n)), 0);
  return {
    size: size >= 100000 ? "long" : size >= 1000 ? "medium" : "short",
    bar: (n: number) => ({
      left: Math.min(zero, position(n)) + "%",
      width: Math.abs(position(n) - zero) + "%",
    }),
    comparison:
      ref === null || finite.length !== 3
        ? null
        : finite.every((n) => n < ref)
          ? "All three values are below the reference."
          : finite.every((n) => n > ref)
            ? "All three values are above the reference."
            : "The reference falls within this range.",
    marker: ref === null ? null : { left: position(ref) + "%" },
    gap: (n: number) =>
      ref !== null && Number.isFinite(n)
        ? percent((n / ref - 1) * 100, true)
        : null,
  };
}
