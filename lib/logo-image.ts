import { eodLogoUrl, maxLogoBytes } from "./logo-policy.ts";

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function rasterType(bytes: Buffer) {
  if (bytes.length < 24) return null;
  if (
    bytes.subarray(0, 8).equals(png) &&
    bytes.toString("ascii", 12, 16) === "IHDR"
  ) {
    const w = bytes.readUInt32BE(16),
      h = bytes.readUInt32BE(20);
    return w >= 8 && h >= 8 && w <= 2048 && h <= 2048 ? "image/png" : null;
  }
  if (
    bytes.readUIntBE(0, 3) === 0xffd8ff &&
    bytes.readUInt16BE(bytes.length - 2) === 0xffd9
  )
    return "image/jpeg";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}

/** The authenticated batch handler passes a verified company profile URL.
 * No API token, session cookies, arbitrary URLs, redirects or SVGs.
 */
export async function logoImage(
  profileUrl: string | null,
  read: typeof fetch = fetch,
): Promise<string | null> {
  const url = eodLogoUrl(profileUrl);
  if (!url) return null;
  try {
    const response = await read(url, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    const mime = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (
      !response.ok ||
      response.redirected ||
      !response.body ||
      Number(response.headers.get("content-length")) > maxLogoBytes ||
      !mime ||
      !["image/png", "image/jpeg", "image/webp"].includes(mime)
    ) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxLogoBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
    const bytes = Buffer.concat(chunks);
    return rasterType(bytes) === mime
      ? "data:" + mime + ";base64," + bytes.toString("base64")
      : null;
  } catch {
    return null;
  }
}
