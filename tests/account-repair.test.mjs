import test from "node:test";
import assert from "node:assert/strict";
import { authReturnPath, completeAuthCallback } from "../lib/auth-callback.ts";
import { accountDirectory } from "../lib/owner-accounts.ts";
import { authErrorMessage } from "../lib/auth-navigation.ts";

test("fallback to the site URL exchanges once and strips unrelated query strings", async () => {
  for (const path of ["/", "/login", "/overview"]) {
    const target = authReturnPath(
      path,
      new URLSearchParams("code=a%2Bb&next=//other.test&token=private"),
    );
    assert.equal(target, "/auth/callback?code=a%2Bb");
    const url = new URL(target, "https://www.auryninvest.com");
    assert.equal(authReturnPath(url.pathname, url.searchParams), null);
    for (const redirectType of ["recovery", null]) {
      assert.equal(
        await completeAuthCallback(url.href, async (code) => {
          assert.equal(code, "a+b");
          return { error: null, data: { redirectType } };
        }),
        redirectType ? "/reset-password" : "/overview",
      );
    }
  }
  assert.equal(authReturnPath("/", new URLSearchParams("mode=signup")), null);
  assert.equal(
    authReturnPath("/api/workspace", new URLSearchParams("code=a")),
    null,
  );
  assert.equal(
    authReturnPath("/", new URLSearchParams("code=1&code=2")),
    "/login?auth_error=callback",
  );
  assert.equal(
    authReturnPath(
      "/",
      new URLSearchParams("error=access_denied&error_description=private"),
    ),
    "/login?auth_error=cancelled",
  );
  assert.equal(
    authReturnPath(
      "/",
      new URLSearchParams("error_code=otp_expired&type=recovery"),
    ),
    "/reset-password?auth_error=callback",
  );
  assert.equal(
    authReturnPath(
      "/",
      new URLSearchParams("type=recovery&token_hash=abc&next=//other.test"),
    ),
    "/auth/confirm?token_hash=abc&type=recovery",
  );
  assert.equal(
    authReturnPath("/", new URLSearchParams("type=email&token_hash=a")),
    "/auth/confirm?token_hash=a&type=email",
  );
  assert.equal(
    authReturnPath("/", new URLSearchParams("code=a&next=/reset-password")),
    "/auth/callback?code=a&next=%2Freset-password",
  );
  const missing = async () => ({
    error: { code: "pkce_code_verifier_not_found" },
  });
  assert.equal(
    await completeAuthCallback(
      "https://example.org/auth/callback?code=abc",
      missing,
    ),
    "/login?auth_error=browser",
  );
  assert.match(authErrorMessage("browser"), /Google/);
  assert.equal(
    await completeAuthCallback(
      "https://example.org/auth/callback?code=abc&next=/reset-password",
      missing,
    ),
    "/reset-password?auth_error=callback",
  );
});
test("owner list includes new free accounts and withholds unrelated identity details", async () => {
  const member = {
    id: "new",
    email: "new@example.invalid",
    created_at: "2026-12-14T12:00:00Z",
    email_confirmed_at: "2026-12-14T12:00:00Z",
    app_metadata: { providers: ["google"] },
    user_metadata: { full_name: "New User", phone: "private" },
    identities: [{ secret: "private" }],
  };
  const owner = {
    ...member,
    id: "owner",
    email: "owner@example.invalid",
    created_at: "2026-10-01T12:00:00Z",
    last_sign_in_at: "2026-12-01T12:00:00Z",
  };
  const pending = {
    ...member,
    id: "pending",
    email: "pending@example.invalid",
    created_at: "2026-11-01T12:00:00Z",
    email_confirmed_at: null,
  };
  const result = await accountDirectory("owner", async (page, per) =>
    page === 1
      ? Array(per).fill(owner)
      : [
          pending,
          member,
          { ...member, id: "deleted", deleted_at: "2026-12-14" },
          { ...member, id: "anon", is_anonymous: true },
        ],
  );
  assert.equal(result.partial, false);
  assert.deepEqual(
    result.accounts.map((a) => [a.email, a.owner, a.confirmed, !!a.last]),
    [
      [member.email, false, true, false],
      [pending.email, false, false, false],
      [owner.email, true, true, true],
    ],
  );
  assert.deepEqual(result.accounts[0].methods, ["Google"]);
  assert.doesNotMatch(
    JSON.stringify(result),
    /private|identities|user_metadata/,
  );
  await assert.rejects(
    accountDirectory("owner", async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
});
