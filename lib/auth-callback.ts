/** Exchanges a one-time PKCE code. No arbitrary return URL or raw provider errors. */
export async function completeAuthCallback(
  input: string,
  exchange: (
    code: string,
  ) => Promise<{ error: unknown; data?: { redirectType?: string | null } }>,
): Promise<string> {
  const url = new URL(input);
  const failure =
    url.searchParams.get("next") === "/reset-password"
      ? "/reset-password?auth_error=callback"
      : "/login?auth_error=callback";
  if (url.searchParams.has("error"))
    return failure.startsWith("/reset-password")
      ? failure
      : "/login?auth_error=cancelled";
  const code = url.searchParams.get("code");
  if (!code || code.length > 4096) return failure;
  try {
    const { error, data } = await exchange(code);
    if (error) {
      if (
        failure.startsWith("/login") &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "pkce_code_verifier_not_found"
      )
        return "/login?auth_error=browser";
      return failure;
    }
    return data?.redirectType === "recovery" ||
      url.searchParams.get("next") === "/reset-password"
      ? "/reset-password"
      : "/overview";
  } catch {
    return failure;
  }
}

/** Used with Supabase email templates; works without a same-browser PKCE verifier. */
export async function completeEmailConfirmation(
  input: string,
  verify: (value: {
    token_hash: string;
    type: "email" | "recovery";
  }) => Promise<{ error: unknown }>,
): Promise<string> {
  const params = new URL(input).searchParams;
  const type = params.get("type"),
    token_hash = params.get("token_hash");
  const failure =
    type === "recovery"
      ? "/reset-password?auth_error=callback"
      : "/login?auth_error=callback";
  if (
    !token_hash ||
    token_hash.length > 4096 ||
    (type !== "email" && type !== "recovery")
  )
    return failure;
  try {
    const { error } = await verify({ token_hash, type });
    return error
      ? failure
      : type === "recovery"
        ? "/reset-password"
        : "/overview";
  } catch {
    return failure;
  }
}

/** A provider can fall back to the configured Site URL without the requested
 * callback path. Handle it before rendering a public page or starting the SPA.
 * Only forward the fields consumed by our two existing verification handlers. */
export function authReturnPath(
  path: string,
  params: URLSearchParams,
): string | null {
  if (!["/", "/login", "/overview", "/reset-password"].includes(path))
    return null;
  const type = params.get("type");
  const reset =
    path === "/reset-password" ||
    type === "recovery" ||
    params.get("next") === "/reset-password";
  const failed = reset
    ? "/reset-password?auth_error=callback"
    : "/login?auth_error=callback";
  if (params.has("error_code") || params.has("error")) {
    return !reset &&
      params.get("error") === "access_denied" &&
      !params.has("error_code")
      ? "/login?auth_error=cancelled"
      : failed;
  }
  const hashes = params.getAll("token_hash");
  const codes = params.getAll("code");
  if (hashes.length) {
    if (
      hashes.length !== 1 ||
      codes.length ||
      !hashes[0] ||
      hashes[0].length > 4096 ||
      (type !== "email" && type !== "recovery")
    )
      return failed;
    return (
      "/auth/confirm?" + new URLSearchParams({ token_hash: hashes[0], type })
    );
  }
  if (!codes.length) return null;
  if (codes.length !== 1 || !codes[0] || codes[0].length > 4096) return failed;
  const query = new URLSearchParams({ code: codes[0] });
  if (reset) query.set("next", "/reset-password");
  return "/auth/callback?" + query;
}
