/** Profiles may contain a full URL or a path, with or without a leading slash.
 * Never resolve a caller's URL against the current page or guess an image by ticker.
 */
export function eodLogoUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 384) return null;
  const path = value
    .trim()
    .replace(/^https:\/\/eodhd\.com\//i, "")
    .replace(/^\//, "");
  if (
    !/^img\/logos\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:png|jpe?g|webp)$/i.test(
      path,
    )
  )
    return null;
  return "https://eodhd.com/" + path;
}

// Compatibility for older profile consumers. The web/PWA logo transport
// below accepts only validated inline rasters, never third-party src values.
export function safeLogoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (u.hostname === "eodhd.com") return eodLogoUrl(value);
    return u.protocol === "https:" &&
      ([
        "static2.finnhub.io",
        "static.finnhub.io",
        "logo.twelvedata.com",
      ].includes(u.hostname) ||
        (u.hostname === "api.twelvedata.com" &&
          u.pathname.startsWith("/logo/"))) &&
      !u.username &&
      !u.password &&
      !u.port &&
      !u.hash &&
      !u.search
      ? u.href
      : null;
  } catch {
    return null;
  }
}

// Even at the cap, a batch of 20 base64 images stays below 3 MiB.
export const maxLogoBytes = 96 * 1024;
export function inlineLogo(value: unknown): string | null {
  return typeof value === "string" &&
    value.length <= 32 + (maxLogoBytes * 4) / 3 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    ? value
    : null;
}
