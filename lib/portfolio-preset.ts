// Daily delivery is an explicit restriction on email. A server that cannot
// enforce it must never receive an opt-in to the unrestricted email channel.
export type PortfolioPreferences = {
  automatic: boolean;
  holdingMoves?: boolean;
  email: boolean;
  portfolioBrief?: boolean;
  dailyEmailOnly?: boolean;
  dailyMovePush?: boolean;
};

type Capabilities = {
  automatic: boolean;
  portfolio?: boolean;
  portfolioPreset?: boolean;
  email: boolean;
};

export function portfolioPreset<T extends PortfolioPreferences>(
  current: T,
  caps: Capabilities,
): T | null {
  if (
    caps.portfolioPreset !== true ||
    caps.portfolio !== true ||
    caps.automatic !== true ||
    current.holdingMoves !== false ||
    typeof current.portfolioBrief !== "boolean" ||
    // Existing subscribers can manage settings if the sender is unavailable.
    // The server would otherwise require dropping their email preference.
    (current.email && caps.email !== true)
  )
    return null;
  const next = {
    ...current,
    automatic: true,
    holdingMoves: true,
    dailyMovePush: true,
  };
  if (caps.email === true) {
    next.email = true;
    next.portfolioBrief = true;
    if (!current.email) next.dailyEmailOnly = true;
  }
  return next;
}

export function editPortfolioDelivery<T extends PortfolioPreferences>(
  original: T,
  changes: Partial<T>,
  portfolio: boolean,
): T {
  const next = { ...original, ...changes };
  const monitor = next.automatic && portfolio;
  if (!monitor && next.holdingMoves) next.holdingMoves = false;
  if (!next.holdingMoves && next.dailyMovePush) next.dailyMovePush = false;
  if ((!monitor || !next.email) && next.portfolioBrief)
    next.portfolioBrief = false;
  // Turning off the sole email must not subscribe the user to every event.
  if (original.dailyEmailOnly && !next.portfolioBrief) {
    next.email = false;
    next.dailyEmailOnly = false;
  }
  return next;
}

export function confirmedPreset(
  expected: PortfolioPreferences,
  saved: PortfolioPreferences,
) {
  return (
    saved.automatic === true &&
    !!saved.dailyMovePush === !!expected.dailyMovePush &&
    saved.holdingMoves === true &&
    saved.email === expected.email &&
    saved.portfolioBrief === expected.portfolioBrief &&
    !!saved.dailyEmailOnly === !!expected.dailyEmailOnly
  );
}
