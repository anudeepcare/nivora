import { logoImage } from "@/lib/logo-image";
import { account, failure, limit, privateJson } from "@/lib/server";
import { providerSymbol } from "@/lib/provider-symbol";
import { companyLogo } from "@/lib/company-profiles";
export async function GET(request: Request) {
  try {
    const { user } = await account(request, { market: true });
    await limit(`logos:${user.id}`, 12);
    const query = new URL(request.url).searchParams;
    const inline = query.get("format") === "inline";
    const tickers = new Set<string>();
    for (const raw of (query.get("symbols") || "").split(",").slice(0, 20)) {
      try {
        const symbol = providerSymbol(raw);
        if (!symbol.includes("/")) tickers.add(symbol);
      } catch {
        // A single unsupported listing must not blank the whole watchlist.
      }
    }
    const symbols = [...tickers];
    const results: Record<string, string | null> = {};
    let index = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, symbols.length) }, async () => {
        while (index < symbols.length) {
          const symbol = symbols[index++];
          const p = await companyLogo(symbol);
          results[symbol] = inline ? await logoImage(p.logoUrl) : p.logoUrl;
        }
      }),
    );
    return privateJson(results);
  } catch (e) {
    return failure(e);
  }
}
