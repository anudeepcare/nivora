// Hypothetical ordinary purchased US taxable equity lot, no tax determination.
// IRS Topic 409 and Publication 550: adjusted basis, amount realized, holding
// period and wash-sale review window. Input dates are trade dates, not settlements.
export type TaxLotInput = {
  quantity: number;
  adjustedBasisPerShare: number;
  salePricePerShare: number;
  saleFees: number;
  acquired: string;
  sale: string;
};

const DAY = 86_400_000;
function calendarDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 10) === value
    ? ms
    : null;
}
function dateKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}
export function taxLotScenario(input: TaxLotInput) {
  const { quantity, adjustedBasisPerShare, salePricePerShare, saleFees } =
    input;
  if (
    ![quantity, adjustedBasisPerShare, salePricePerShare, saleFees].every(
      Number.isFinite,
    ) ||
    quantity <= 0 ||
    adjustedBasisPerShare < 0 ||
    salePricePerShare < 0 ||
    saleFees < 0
  )
    return null;
  const acquired = calendarDate(input.acquired),
    sale = calendarDate(input.sale);
  if (acquired === null || sale === null || sale < acquired) return null;
  // Set annual anniversary before comparing calendar days (not a 365-day test).
  const anniversary = new Date(acquired);
  const month = anniversary.getUTCMonth();
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
  if (anniversary.getUTCMonth() !== month) anniversary.setUTCDate(0); // Feb 29 purchase -> Feb 28 next calendar year.
  const gross = quantity * salePricePerShare;
  const basis = quantity * adjustedBasisPerShare;
  if (!Number.isFinite(gross) || !Number.isFinite(basis) || saleFees > gross)
    return null;
  const proceeds = gross - saleFees;
  const gain = proceeds - basis;
  if (!Number.isFinite(gain)) return null;
  // The calculation is an estimate, shown to cents. Do not suggest a wash-sale
  // window for a rounding-only negative result.
  const displayedGain =
    (Math.sign(gain) * Math.round(Math.abs(gain) * 100 + 1e-8)) / 100 || 0;
  if (!Number.isFinite(displayedGain)) return null;
  return {
    gross,
    proceeds,
    basis,
    gain: displayedGain,
    term:
      sale > anniversary.getTime()
        ? ("long-term" as const)
        : ("short-term" as const),
    longTermFrom: dateKey(anniversary.getTime() + DAY),
    washReview:
      displayedGain < 0
        ? { first: dateKey(sale - DAY * 30), last: dateKey(sale + DAY * 30) }
        : null,
  };
}
