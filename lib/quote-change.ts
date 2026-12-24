/** Shared arithmetic for unverified quote observations, not a historical-return
 * model. A discontinuity of 50% down or 100% up requires split/session/venue
 * reconciliation before it may drive a normal daily move or alert.
 * A dated, independently validated history observation can still show a real
 * large move. Do not substitute a provider percentage for an invalid close. */
export function equityQuoteMove(
  price: number | null | undefined,
  previousClose: number | null | undefined,
  reported: number | null | undefined,
): number | null {
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  if (
    previousClose != null &&
    (!Number.isFinite(previousClose) || previousClose <= 0)
  )
    return null;
  const move =
    previousClose != null
      ? ((price - previousClose) * 100) / previousClose
      : reported;
  return move != null && Number.isFinite(move) && move > -50 && move < 100
    ? move
    : null;
}
