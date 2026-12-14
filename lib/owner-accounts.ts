import type { User } from "@supabase/supabase-js";

export type AccountRow = {
  email: string;
  name: string;
  methods: string[];
  created: string;
  last: string | null;
  confirmed: boolean;
  owner: boolean;
};
export type AccountDirectory = {
  accounts: AccountRow[];
  partial: boolean;
  asOf: string;
};

// Keep the auth records on the server. Never send identities, tokens, provider
// metadata, contact numbers or unrelated user attributes to the browser.
export async function accountDirectory(
  ownerId: string,
  readPage: (page: number, perPage: number) => Promise<User[]>,
): Promise<AccountDirectory> {
  const rows = new Map<string, AccountRow>();
  const perPage = 100;
  let partial = true;
  for (let page = 1; page <= 10; page++) {
    const users = await readPage(page, perPage);
    for (const user of users) {
      if (user.deleted_at || user.is_anonymous) continue;
      const name = user.user_metadata?.full_name;
      const providers = user.app_metadata?.providers ?? [
        user.app_metadata?.provider,
      ];
      rows.set(user.id, {
        email: user.email ?? "",
        name: typeof name === "string" ? name.trim().slice(0, 100) : "",
        methods: Array.isArray(providers)
          ? providers
              .filter((p): p is string => typeof p === "string")
              .map((p) =>
                p === "google"
                  ? "Google"
                  : p === "email"
                    ? "Email"
                    : p === "x" || p === "twitter"
                      ? "X"
                      : "Other",
              )
          : [],
        created: user.created_at,
        last: user.last_sign_in_at || null,
        confirmed: Boolean(user.email_confirmed_at),
        owner: user.id === ownerId,
      });
    }
    if (users.length < perPage) {
      partial = false;
      break;
    }
  }
  return {
    accounts: Array.from(rows.values()).sort(
      (a, b) => Date.parse(b.created) - Date.parse(a.created),
    ),
    partial,
    asOf: new Date().toISOString(),
  };
}
