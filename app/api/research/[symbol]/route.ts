import { analystStatus } from "@/lib/analyst-status";
import { requestAccess, reserveAccess } from "@/lib/access-server";
import { projectResearch } from "@/lib/access-policy";
import { canonical } from "@/lib/canonical";
import { account, failure, limit, privateJson } from "@/lib/server";
import { research, researchSymbol } from "@/lib/providers";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ symbol: string }> },
) {
  try {
    const { user } = await account(request, { market: true });
    const symbol = researchSymbol((await params).symbol);
    const [, access] = await Promise.all([
      limit(`research:${user.id}`, 12),
      requestAccess(request, user.id),
    ]);
    await reserveAccess(user.id, access, "research", symbol);
    const data = await research(symbol, {
      analystFallback:
        !access.sampleOnly &&
        (!access.enabled ||
          access.owner ||
          access.features.overview ||
          access.features.value ||
          access.features.analysts),
    });
    const projected = projectResearch(
      { ...data, snapshot: canonical(data) },
      access,
    );
    if (new URL(request.url).searchParams.get("format") === "equity-pdf") {
      const [{ equityBook }, { renderBook }] = await Promise.all([
        import("@/lib/equity33"),
        import("@/lib/pdf30"),
      ]);
      const book = equityBook(projected, access.features);
      const bytes = await renderBook(book);
      return privateJson({
        symbol: projected.company.symbol,
        asOf: book.date,
        pdf: Buffer.from(bytes).toString("base64"),
      });
    }
    if (new URL(request.url).searchParams.get("desk") === "1") {
      const { researchDesk } = await import("@/lib/equity33");
      const status = analystStatus(process.env, !!user.email_confirmed_at);
      return privateJson({
        ...projected,
        desk: researchDesk(projected, access.features),
        onlineReady:
          !!access.features.ai && !access.sampleOnly && status.available,
      });
    }
    return privateJson(projected);
  } catch (e) {
    return failure(e);
  }
}
