import { authCookieOptions, persistenceCookie } from "@/lib/auth-persistence";
import { recoveryProof, recoveryCookieName } from "@/lib/recovery-proof";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { completeAuthCallback } from "@/lib/auth-callback";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const cookieStore = await cookies();
  // Collect cookies even on exchange failure, so Supabase can remove stale verifier cookies.
  const writes: {
    name: string;
    value: string;
    options: import("@supabase/ssr").CookieOptions;
  }[] = [];
  let proof = "";
  const destination = await completeAuthCallback(request.url, async (code) => {
    if (!url || !key) return { error: "configuration" };
    const client = createServerClient(url, key, {
      cookieOptions: { secure: new URL(request.url).protocol === "https:" },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (values: typeof writes) => {
          writes.push(...values);
        },
      },
    });
    const result = await client.auth.exchangeCodeForSession(code);
    if (result.error || !result.data.session)
      return { error: result.error ?? "missing_session" };
    const redirectType = (
      result.data as typeof result.data & { redirectType?: string | null }
    ).redirectType;
    const isRecovery =
      redirectType === "recovery" ||
      new URL(request.url).searchParams.get("next") === "/reset-password";
    if (!result.error && isRecovery && result.data.session) {
      proof = recoveryProof(
        result.data.session.user.id,
        result.data.session.access_token,
        process.env.SUPABASE_SERVICE_ROLE_KEY || "",
      );
    }
    return { error: result.error, data: { redirectType } };
  });
  // Relative Location keeps the exchange on the browser's actual origin. Never trust forwarded-host.
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      Location: destination,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
  for (const { name, value, options } of writes)
    response.cookies.set(
      name,
      value,
      authCookieOptions(
        name,
        options,
        cookieStore.get(persistenceCookie)?.value !== "session",
      ),
    );
  response.cookies.set(recoveryCookieName, proof, {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: proof ? 900 : 0,
  });
  return response;
}
