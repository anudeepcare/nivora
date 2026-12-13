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
    const data = await research(symbol);
    return privateJson(
      projectResearch({ ...data, snapshot: canonical(data) }, access),
    );
  } catch (e) {
    return failure(e);
  }
}
