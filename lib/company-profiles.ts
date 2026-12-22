import { eodProfile } from "./eodhd";
import { safeLogoUrl } from "./logo-policy";
export type LogoProfile = { symbol: string; logoUrl: string | null };
export async function companyLogo(symbol: string): Promise<LogoProfile> {
  const fallback =
    symbol === "FPS" ? "https://eodhd.com/img/logos/US/FPS.png" : null;
  try {
    return {
      symbol,
      logoUrl: safeLogoUrl((await eodProfile(symbol)).logoUrl) ?? fallback,
    };
  } catch {
    return { symbol, logoUrl: fallback };
  }
}
