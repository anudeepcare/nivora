/** Historic events predate the present quote integrity guard. Preserve their
 * identity, read state and original text, but don't present an unconfirmed
 * discontinuity as a verified daily move. No database mutation is needed. */
export function qualifyHistoricalPriceAlert<
  T extends {
    symbol: string;
    title?: string;
    detail?: string;
    event_key?: string | null;
  },
>(event: T): T {
  const reading =
    /^(?:Holding move · |Crypto · )?([A-Z0-9./-]+) (up|down) ([0-9]+(?:\.[0-9]+)?)%$/i.exec(
      event.title ?? "",
    );
  if (!reading || reading[1].toUpperCase() !== event.symbol.toUpperCase())
    return event;
  const isPrice =
    /^(?:price:day-(?:down|up):|holding-move:|crypto-move:)/.test(
      event.event_key ?? "",
    ) ||
    /^(?:Daily move on|Move since the previous close|Compared with the feed)/i.test(
      event.detail ?? "",
    );
  const magnitude = Number(reading[3]);
  if (
    !isPrice ||
    !Number.isFinite(magnitude) ||
    magnitude < (reading[2].toLowerCase() === "down" ? 50 : 100)
  )
    return event;
  return {
    ...event,
    title: `${event.symbol} · Price move verification required`,
    detail: `Unverified historical alert: ${event.title}. ${event.detail ?? ""} Confirm the previous close, corporate actions and source before using this observation.`,
  };
}
