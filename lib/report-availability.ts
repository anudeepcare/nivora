import type { SentiSenseResult } from "./sentisense-api";
import { sameProviderSymbol } from "./provider-symbol.ts";

// Check both the response envelope and any echoed issuer before rendering.
// A named result for another company must never become fallback content.
export function reportIssue(
  result: SentiSenseResult | null,
  symbol: string,
  dataset: SentiSenseResult["dataset"],
) {
  const unavailable = {
    message: `This report is temporarily unavailable for ${symbol}.`,
    retry: true,
  };
  if (!result) return unavailable;
  const body = result.data as { ticker?: unknown; symbol?: unknown } | null;
  if (
    result.dataset !== dataset ||
    !sameProviderSymbol(result.symbol, symbol) ||
    [body?.ticker, body?.symbol].some(
      (id) => id != null && !sameProviderSymbol(id, symbol),
    ) ||
    result.status === "subject-mismatch"
  )
    return {
      message: `We couldn’t verify this report for ${symbol}.`,
      retry: true,
    };
  switch (result.status) {
    case "available":
    case "preview":
      return null;
    case "invalid-request":
      return {
        message: `This report does not support ${symbol}.`,
        retry: false,
      };
    case "no-coverage":
      return {
        message: `No coverage for ${symbol} in this report.`,
        retry: false,
      };
    case "unauthorized":
    case "restricted":
      return { message: "Access to this report is restricted.", retry: false };
    case "rate-limited": {
      const wait = result.retryAfterSeconds;
      return {
        message:
          wait && wait > 0
            ? `The provider is busy. Try again in ${wait} ${wait === 1 ? "second" : "seconds"}.`
            : "The provider is busy. Try again shortly.",
        retry: true,
      };
    }
    default:
      return unavailable;
  }
}
