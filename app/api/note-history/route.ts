import { account, failure, HttpError, privateJson } from "@/lib/server";
export async function GET(request: Request) {
  try {
    const { db, user } = await account(request, { market: false });
    const key = new URL(request.url).searchParams.get("key");
    if (!key || key.length > 80 || key.includes(":"))
      throw new HttpError("Choose a company.");
    const { data, error } = await db
      .from("auryn_note_history")
      .select("saved_at,body")
      .eq("user_id", user.id)
      .eq("key", key)
      .order("id", { ascending: false })
      .limit(20);
    if (error)
      throw new HttpError(
        "Note history is unavailable. Your current note is unchanged.",
        503,
      );
    return privateJson({ versions: data ?? [] });
  } catch (e) {
    return failure(e);
  }
}
