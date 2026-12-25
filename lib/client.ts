"use client";
import { fetchWithDeadline, settleWithDeadline } from "./request-deadline";
import { customerText } from "./customer-language";
import { authCookieOptions, persistenceCookie } from "./auth-persistence";
import {
  createBrowserClient,
  parseCookieHeader,
  serializeCookieHeader,
} from "@supabase/ssr";
import { completeSignOut } from "./auth-actions";
import { installation, unlinkBrowser } from "./alert-browser";
import { clearAccountCache, currentAccount } from "./account-cache";
import type { SupabaseClient } from "@supabase/supabase-js";
let client: SupabaseClient | null = null;
export function authClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw Error(
      "Sign-in is temporarily unavailable. Please try again or contact support.",
    );
  return (client ??= createBrowserClient(url, key, {
    cookieOptions: {
      secure:
        typeof window !== "undefined" && window.location.protocol === "https:",
    },
    cookies: {
      getAll: () =>
        parseCookieHeader(document.cookie).map(({ name, value }) => ({
          name,
          value: value ?? "",
        })),
      setAll: (
        writes: {
          name: string;
          value: string;
          options: import("@supabase/ssr").CookieOptions;
        }[],
      ) => {
        const remember =
          parseCookieHeader(document.cookie).find(
            (c) => c.name === persistenceCookie,
          )?.value !== "session";
        for (const { name, value, options } of writes)
          document.cookie = serializeCookieHeader(
            name,
            value,
            authCookieOptions(name, options, remember),
          );
      },
    },
  }));
}
export function setRememberSession(remember: boolean) {
  document.cookie = serializeCookieHeader(
    persistenceCookie,
    remember ? "remember" : "session",
    {
      path: "/",
      sameSite: "lax",
      secure: window.location.protocol === "https:",
      maxAge: 31536000,
    },
  );
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
type TokenRefresh = ReturnType<SupabaseClient["auth"]["refreshSession"]>;
const refreshes = new Map<object | string, TokenRefresh>();
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  expectedOwner?: string,
): Promise<T> {
  // Capture before the first await: the provider may change while getSession
  // or the response body is pending, including a sign-out followed by re-login.
  const account = currentAccount();
  const assertCurrent = () => {
    if (currentAccount() !== account)
      throw new ApiError("Your session changed. Please try again.", 401);
  };
  const { data, error } = await settleWithDeadline(
    authClient().auth.getSession(),
    10000,
  );
  assertCurrent();
  if (
    error ||
    !data.session ||
    (account && data.session.user.id !== account.owner) ||
    (expectedOwner && data.session.user.id !== expectedOwner)
  )
    throw new ApiError("Your session ended. Sign in again.", 401);
  const send = (token: string) =>
    fetchWithDeadline(
      `/api/${path}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          ...((): Record<string, string> => {
            try {
              const p = sessionStorage.getItem("auryn-owner-preview");
              return p === "free" || p === "pro"
                ? { "x-auryn-preview-plan": p }
                : {};
            } catch {
              return {};
            }
          })(),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal,
      },
      /^(workspace|access|preferences)(?:\?|$)/.test(path) ? 20000 : 90000,
    );
  let response = await send(data.session.access_token);
  // A rejected token has not authorized a mutation. Refresh once, sharing the
  // refresh across concurrent requests, then retry with the replacement token.
  if (response.status === 401 && !signal?.aborted) {
    assertCurrent();
    const key = account ?? data.session.user.id;
    let pending = refreshes.get(key);
    if (!pending) {
      pending = settleWithDeadline(authClient().auth.refreshSession(), 10000);
      refreshes.set(key, pending);
    }
    let refreshed;
    try {
      refreshed = await pending;
    } finally {
      if (refreshes.get(key) === pending) refreshes.delete(key);
    }
    assertCurrent();
    if (
      !refreshed.error &&
      refreshed.data.session &&
      refreshed.data.session.user.id === data.session.user.id &&
      !signal?.aborted
    )
      response = await send(refreshed.data.session.access_token);
  }
  const value = await settleWithDeadline(response.json(), 20000).catch(() => {
    if (response.ok)
      throw new ApiError(
        "The server response could not be read. Please try again.",
        502,
      );
    return {};
  });
  assertCurrent();
  if (!response.ok)
    throw new ApiError(
      customerText(value.error || "This request could not be completed."),
      response.status,
    );
  return value;
}

/** A full location replacement also drops mounted private state and Next client route cache. */
export async function signOutAndRedirect() {
  const binding = installation();
  if (binding) {
    const stop = new AbortController();
    try {
      const { data } = await settleWithDeadline(
        authClient().auth.getSession(),
        1000,
      );
      if (data.session?.user.id === binding.owner)
        await settleWithDeadline(
          Promise.allSettled([
            unlinkBrowser(binding),
            api(
              "notifications",
              { op: "remove", id: binding.id },
              stop.signal,
              binding.owner,
            ),
          ]),
          3000,
        );
    } catch {
      /* A network outage must not prevent sign-out. */
    } finally {
      stop.abort();
    }
  }
  await completeSignOut(
    () => authClient().auth.signOut(),
    clearAccountCache,
    (path) => window.location.replace(path),
  );
}
