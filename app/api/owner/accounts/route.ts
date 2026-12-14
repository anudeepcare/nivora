import { account, failure, HttpError, privateJson } from "@/lib/server";
import { accessDb, exactOwner } from "@/lib/access-server";
import { accountDirectory } from "@/lib/owner-accounts";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const { user } = await account(request, { market: false });
    if (!exactOwner(user.id))
      throw new HttpError("Workspace owner access required.", 403);
    const admin = accessDb().auth.admin;
    const directory = await accountDirectory(user.id, async (page, perPage) => {
      const { data, error } = await admin.listUsers({ page, perPage });
      if (error)
        throw new HttpError(
          "Accounts could not be loaded. Try refreshing.",
          503,
        );
      return data.users;
    });
    return privateJson(directory);
  } catch (error) {
    return failure(error);
  }
}
