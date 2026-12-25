"use client";
import "./SessionAccess.css";
import AuthLegalLinks from "./AuthLegalLinks";
import { settleWithDeadline } from "@/lib/request-deadline";
import { installation, unlinkBrowser } from "@/lib/alert-browser";
import { invalidateResource } from "@/lib/resource-cache";
import { usePathname, useRouter } from "next/navigation";
import { authDestination, authErrorMessage } from "@/lib/auth-navigation";
import {
  DAYLIGHT_EVENT,
  type ThemePreference,
  themePreference as parseThemePreference,
  resolvedTheme,
} from "@/lib/theme-preference";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { api, authClient, setRememberSession } from "@/lib/client";
import type { Research, Workspace } from "@/lib/types";
import { Logo } from "./Ui";
import LaunchScreen, { LaunchSequence } from "./LaunchScreen";
import experience from "./Session.module.css";
import {
  Sun,
  Moon,
  Check,
  ChartNoAxesCombined,
  Layers3,
  PieChart,
} from "lucide-react";
import { readResource, resourceSnapshot } from "@/lib/resource-cache";
import { accountCache, clearAccountCache } from "@/lib/account-cache";
export type DemoData = {
  homeFeed?: import("@/lib/home-feed").HomeFeed;
  benchmarkQuotes?: Record<string, Research["quote"]>;
  /** Empty for authenticated synthetic-data beta; undefined for localhost preview. */
  routePrefix?: "";
  research: Record<string, Research>;
  optionsPositioning?: Record<string, unknown>;
  workspace: Workspace;
};
type Store = {
  demo?: DemoData;
  owner: string;
  displayName?: string;
  marketProvider: "hybrid" | "eodhd" | "twelve" | "none" | "unknown";
  workspace: Workspace | null;
  workspaceError: string;
  reloadWorkspace: () => Promise<void>;
  mutate: (body: unknown) => Promise<void>;
  cache: Map<string, { at: number; value: unknown }>;
  theme: "light" | "dark";
  setTheme: (v: ThemePreference) => void;
  themePreference: ThemePreference;
  textSize: "standard" | "large";
  setTextSize: (v: "standard" | "large") => void;
  reduceMotion: boolean;
  setReduceMotion: (v: boolean) => void;
};
const Context = createContext<Store | null>(null);
export const useProduct = () => {
  const s = useContext(Context);
  if (!s) throw Error("Product context missing");
  return s;
};
export function ProductSession({
  children,
  demo,
}: {
  children: React.ReactNode;
  demo?: DemoData;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [recovering, setRecovering] = useState(false);
  const [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(!demo),
    [error, setError] = useState("");
  useEffect(() => {
    if (demo) return;
    let alive = true;
    let revision = 0;
    let initialized = false;
    try {
      const client = authClient();
      const apply = (next: Session | null) => {
        initialized = true;
        if (!next) clearAccountCache();
        setSession(next);
        setLoading(false);
      };
      // Startup, restored pages and auth notifications share a single order.
      // An old snapshot must not revive a signed-out or replaced account.
      const read = (initial: boolean) => {
        const token = ++revision;
        void settleWithDeadline(client.auth.getSession(), 10000)
          .then(({ data, error }) => {
            if (!alive || token !== revision) return;
            if (error) {
              if (!initial) return;
              setError("Your account session could not be loaded.");
              apply(null);
              return;
            }
            setError("");
            apply(data.session);
          })
          .catch(() => {
            if (initial && alive && token === revision) {
              setError(
                "Your session could not be loaded. Please sign in again.",
              );
              setLoading(false);
            }
          });
      };
      read(true);
      const { data } = client.auth.onAuthStateChange((event, next) => {
        if (!alive) return;
        ++revision;
        if (event === "PASSWORD_RECOVERY") setRecovering(true);
        else if (!next) setRecovering(false);
        setError("");
        apply(next);
      });
      const restored = (event: PageTransitionEvent) => {
        if (event.persisted) read(!initialized);
      };
      window.addEventListener("pageshow", restored);
      return () => {
        alive = false;
        window.removeEventListener("pageshow", restored);
        data.subscription.unsubscribe();
      };
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account unavailable");
      setLoading(false);
    }
  }, [demo, router]);
  // A session can also change in another tab or expire without a sign-out click.
  const activeOwner = session?.user.id;
  useEffect(() => {
    if (demo || loading || error) return;
    const binding = installation();
    if (!binding || binding.owner === activeOwner) return;
    let active = true;
    void authClient()
      .auth.getSession()
      .then(({ data, error }) => {
        if (active && !error && data.session?.user.id === activeOwner)
          return unlinkBrowser(binding);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [demo, loading, error, activeOwner]);
  const destination =
    !demo && !loading ? authDestination(pathname, !!session, recovering) : null;
  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);
  if (loading || destination)
    return (
      <LaunchSequence>
        <LaunchScreen />
      </LaunchSequence>
    );
  if (!demo && !session) return <Login initialError={error} />;
  return (
    <LaunchSequence>
      <StoreProvider
        key={demo ? "preview" : session!.user.id}
        owner={session?.user.id || "preview"}
        demo={demo}
        displayName={
          typeof session?.user.user_metadata?.full_name === "string"
            ? session.user.user_metadata.full_name
                .trim()
                .split(/\s+/)[0]
                .slice(0, 25)
            : undefined
        }
      >
        {children}
      </StoreProvider>
    </LaunchSequence>
  );
}
function StoreProvider({
  children,
  owner,
  demo,
  displayName,
}: {
  children: React.ReactNode;
  owner: string;
  demo?: DemoData;
  displayName?: string;
}) {
  const cache = useMemo(
    () =>
      demo
        ? new Map<string, { at: number; value: unknown }>()
        : accountCache(owner),
    [owner, demo],
  );
  const [marketProvider, setMarketProvider] = useState<
    "hybrid" | "eodhd" | "twelve" | "none" | "unknown"
  >(
    () =>
      (
        cache.get("provider-status")?.value as
          | { marketProvider: Store["marketProvider"] }
          | undefined
      )?.marketProvider ?? "unknown",
  );
  useEffect(() => {
    if (demo) return;
    let active = true;
    readResource(cache, "provider-status", 300000, () =>
      api<{ marketProvider: "hybrid" | "eodhd" | "twelve" | "none" }>(
        "provider-status",
      ),
    )
      .then((x) => {
        if (active) setMarketProvider(x.marketProvider);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [demo, cache]);
  const [workspace, setWorkspace] = useState<Workspace | null>(
      demo?.workspace ??
        (cache.get("workspace")?.value as Workspace | undefined) ??
        null,
    ),
    [workspaceError, setWorkspaceError] = useState(""),
    [theme, setThemeState] = useState<"light" | "dark">("light"),
    // Match the server render; the boot script already applies saved appearance.
    [themePreference, setThemePreference] = useState<ThemePreference>("light"),
    [textSize, setTextSizeState] = useState<"standard" | "large">("standard"),
    [reduceMotion, setReduceMotionState] = useState(false),
    [preferencesReady, setPreferencesReady] = useState(false);
  const alive = useRef(true);
  const workspaceRead = useRef(0);
  const reloadWorkspace = useCallback(async () => {
    if (demo) return;
    const read = ++workspaceRead.current;
    setWorkspaceError("");
    try {
      const value = await api<Workspace>(
        "workspace",
        undefined,
        undefined,
        owner,
      );
      if (alive.current && read === workspaceRead.current) {
        cache.set("workspace", { at: Date.now(), value });
        setWorkspace(value);
        setWorkspaceError("");
      }
    } catch (e) {
      if (alive.current && read === workspaceRead.current)
        setWorkspaceError(
          e instanceof Error ? e.message : "Saved investments unavailable",
        );
    }
  }, [demo, cache, owner]);
  useEffect(() => {
    alive.current = true;
    void reloadWorkspace();
    return () => {
      alive.current = false;
    };
  }, [reloadWorkspace, cache]);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("auryn-product-theme");
      setThemePreference(parseThemePreference(saved ?? "light"));
      setTextSizeState(
        localStorage.getItem("auryn-product-text") === "large"
          ? "large"
          : "standard",
      );
      setReduceMotionState(
        localStorage.getItem("auryn-product-motion") === "reduce",
      );
    } catch {}
    setPreferencesReady(true);
  }, []);
  useEffect(() => {
    if (!preferencesReady) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const value = resolvedTheme(themePreference, media.matches);
      document.documentElement.dataset.theme = value;
      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((meta) => {
          meta.content = value === "dark" ? "#080d18" : "#f7f7f5";
          meta.removeAttribute("media");
        });
      setThemeState(value);
    };
    apply();
    if (themePreference === "daylight") {
      window.addEventListener(DAYLIGHT_EVENT, apply);
      return () => window.removeEventListener(DAYLIGHT_EVENT, apply);
    }
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preferencesReady, themePreference]);
  useEffect(() => {
    if (!preferencesReady) return;
    document.documentElement.dataset.textSize = textSize;
  }, [preferencesReady, textSize]);
  useEffect(() => {
    if (!preferencesReady) return;
    document.documentElement.dataset.motion = reduceMotion
      ? "reduce"
      : "system";
  }, [preferencesReady, reduceMotion]);
  const setTheme = useCallback((value: ThemePreference) => {
    setThemePreference(value);
    try {
      localStorage.setItem("auryn-product-theme", value);
    } catch {}
  }, []);
  const setTextSize = useCallback((value: "standard" | "large") => {
    setTextSizeState(value);
    try {
      localStorage.setItem("auryn-product-text", value);
    } catch {}
  }, []);
  const setReduceMotion = useCallback((value: boolean) => {
    setReduceMotionState(value);
    try {
      localStorage.setItem("auryn-product-motion", value ? "reduce" : "system");
    } catch {}
  }, []);
  const mutate = useCallback(
    async (body: unknown) => {
      if (demo)
        throw Error(
          "This design preview is read-only. Your account is unchanged.",
        );
      await api("workspace", body, undefined, owner);
      if (alive.current) await reloadWorkspace();
    },
    [demo, owner, reloadWorkspace],
  );
  const value = useMemo(
    () => ({
      demo,
      owner,
      displayName,
      marketProvider,
      workspace,
      workspaceError,
      reloadWorkspace,
      mutate,
      cache,
      theme,
      setTheme,
      themePreference,
      textSize,
      setTextSize,
      reduceMotion,
      setReduceMotion,
    }),
    [
      marketProvider,
      demo,
      owner,
      displayName,
      workspace,
      workspaceError,
      reloadWorkspace,
      mutate,
      cache,
      theme,
      setTheme,
      themePreference,
      textSize,
      setTextSize,
      reduceMotion,
      setReduceMotion,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useResource<T>(
  key: string | null,
  preview?: T,
  ttl = 60_000,
  deferFirstRead = false,
) {
  const { cache, demo, owner } = useProduct(),
    [revision, setRevision] = useState(0),
    [state, setState] = useState<{
      key: string | null;
      data: T | null;
      loading: boolean;
      error: string;
    }>(() => ({
      key,
      data: demo
        ? (preview ?? null)
        : key
          ? ((cache.get(key)?.value as T) ?? null)
          : null,
      loading: !!key && !demo && !cache.has(key),
      error: "",
    }));
  useEffect(() => {
    if (!key) return;
    if (demo) return;
    let active = true;
    if (deferFirstRead && revision === 0) return;
    const old = cache.get(key);
    if (old && Date.now() - old.at < ttl) {
      setState((s) =>
        s.key === key && s.data === old.value && !s.loading && !s.error
          ? s
          : { key, data: old.value as T, loading: false, error: "" },
      );
      return;
    }
    setState((s) => ({
      key,
      data: resourceSnapshot<T>(cache, key) ?? (s.key === key ? s.data : null),
      loading: true,
      error: "",
    }));
    readResource<T>(cache, key, ttl, () =>
      api<T>(key, undefined, undefined, owner),
    )
      .then((data) => {
        if (!active) return;
        setState({ key, data, loading: false, error: "" });
      })
      .catch((e) => {
        if (active)
          setState((s) => ({
            ...s,
            loading: false,
            error: e.message || "Unable to load this view.",
          }));
      });
    return () => {
      active = false;
    };
  }, [key, cache, demo, owner, revision, ttl, deferFirstRead]);
  const refresh = useCallback(() => {
    if (key) invalidateResource(cache, key);
    setRevision((r) => r + 1);
  }, [cache, key]);
  if (demo)
    return {
      key,
      data: preview ?? null,
      loading: false,
      error:
        key && preview === undefined
          ? "This preview does not contain that data."
          : "",
      refresh,
    };
  return {
    ...(deferFirstRead && revision === 0
      ? {
          key,
          data: resourceSnapshot<T>(cache, key),
          loading: false,
          error: "",
        }
      : state.key === key
        ? state
        : {
            key,
            data: demo ? (preview ?? null) : resourceSnapshot<T>(cache, key),
            loading: !!key && !cache.has(key),
            error: "",
          }),
    refresh,
  };
}
// Small view preferences stay in this account's memory, not in URLs or storage.
export function useWorkspaceFilter(view: "watchlist" | "portfolio") {
  const { cache } = useProduct();
  const key = `view:${view}:filter`;
  const [query, update] = useState(
    () => (cache.get(key)?.value as string) || "",
  );
  const setQuery = (value: string) => {
    cache.set(key, { at: Date.now(), value });
    update(value);
  };
  return [query, setQuery] as const;
}
function Login({ initialError }: { initialError: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false),
    [mode, setMode] = useState<"login" | "signup" | "reset">("login"),
    [remember, setRemember] = useState(true),
    [notice, setNotice] = useState(""),
    [resendPending, setResendPending] = useState(false),
    [resendUntil, setResendUntil] = useState(0);
  useEffect(() => {
    if (
      typeof document !== "undefined" &&
      document.cookie
        ?.split(";")
        .some((pair) => pair.trim() === "auryn-remember-session=session")
    )
      setRemember(false);
    const params = new URLSearchParams(window.location.search);
    const requestedMode = params.get("mode");
    if (requestedMode === "signup" || requestedMode === "reset")
      setMode(requestedMode);
    const message = authErrorMessage(params.get("auth_error"));
    if (message) setError(message);
  }, []);
  const [socialProviders, setSocialProviders] = useState<{
    google: boolean | null;
    x: boolean | null;
  }>({ google: null, x: null });
  const [loginTheme, setLoginTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const root = document.documentElement;
    const sync = () =>
      setLoginTheme(root.dataset.theme === "light" ? "light" : "dark");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/providers", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (v && !controller.signal.aborted)
          setSocialProviders({
            google: typeof v.google === "boolean" ? v.google : null,
            x: typeof v.x === "boolean" ? v.x : null,
          });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!resendUntil) return;
    const timer = setTimeout(
      () => setResendUntil(0),
      Math.max(0, resendUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [resendUntil]);
  async function resendConfirmation() {
    if (resendPending || resendUntil > Date.now() || !email.trim()) return;
    setResendPending(true);
    setError("");
    try {
      const r = await authClient().auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (r.error) throw r.error;
      setNotice(
        "Check your inbox and spam folder. Open the newest confirmation link in this browser.",
      );
      setResendUntil(Date.now() + 60000);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Confirmation could not be requested.",
      );
    } finally {
      setResendPending(false);
    }
  }
  async function social(provider: "google" | "x") {
    if (busy) return;
    if (socialProviders[provider] === false) {
      setError(
        `${provider === "google" ? "Google" : "X"} sign-in has not been enabled yet. Please use email.`,
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setRememberSession(remember);
      const { error } = await authClient().auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch {
      setError(
        "This sign-in option is unavailable right now. Please use email or try again later.",
      );
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (
      busy ||
      resendPending ||
      (mode === "reset" && resendUntil > Date.now()) ||
      (mode === "signup" && notice)
    )
      return;
    setBusy(true);
    setUnconfirmed(false);
    setError("");
    setNotice("");
    try {
      if (mode !== "reset") setRememberSession(remember);
      const auth = authClient().auth;
      const result =
        mode === "login"
          ? await auth.signInWithPassword({ email: email.trim(), password })
          : mode === "signup"
            ? await auth.signUp({
                email: email.trim(),
                password,
                options: {
                  emailRedirectTo: `${window.location.origin}/auth/callback`,
                  data: { full_name: name.trim() },
                },
              })
            : await auth.resetPasswordForEmail(email.trim(), {
                redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
              });
      if (result.error) {
        if (mode === "login" && result.error.code === "email_not_confirmed") {
          setUnconfirmed(true);
          setNotice(
            "Confirm your email first. Check your inbox and spam folder, or request another confirmation below.",
          );
          return;
        }
        if (
          mode === "signup" &&
          ["user_already_exists", "email_exists"].includes(
            result.error.code ?? "",
          )
        ) {
          setMode("login");
          setPassword("");
          setShowPassword(false);
          setNotice(
            "If you already signed up, sign in with your usual method or use Forgot password.",
          );
          return;
        }
        throw result.error;
      }
      if ("data" in result && "session" in result.data && result.data.session)
        router.replace("/overview");
      else if (mode === "signup") {
        setNotice(
          `Check the inbox and spam folder for ${email.trim()}. Open the latest confirmation link in this browser. If you already have an account, sign in with your usual method.`,
        );
        setResendUntil(Date.now() + 60000);
      } else if (mode === "reset") {
        setResendUntil(Date.now() + 60000);
        setNotice(
          "Check your email for the password reset link. Open the newest link in this browser to choose a new password.",
        );
      } else {
        setError("Sign-in did not complete. Please try again.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }
  const emailOnly =
    socialProviders.google === false && socialProviders.x === false;
  const providerChoices = (
    <div
      className="mp-social-options"
      aria-label="Continue with a social account"
    >
      {(emailOnly || socialProviders.google !== false) && (
        <button
          type="button"
          className="mp-social-button"
          aria-label="Continue with Google"
          aria-describedby={emailOnly ? "provider-help" : undefined}
          disabled={busy || socialProviders.google === false}
          onClick={() => social("google")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.6h3.3c1.9-1.8 2.9-4.4 2.9-7.5Z"
            />
            <path
              fill="#34A853"
              d="M12 22c2.7 0 5-1 6.7-2.4l-3.3-2.6c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.2H3v2.7A10 10 0 0 0 12 22Z"
            />
            <path
              fill="#FBBC05"
              d="M6.4 13.8a6 6 0 0 1 0-3.6V7.5H3a10 10 0 0 0 0 9l3.4-2.7Z"
            />
            <path
              fill="#EA4335"
              d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.5l3.4 2.7C7.2 7.8 9.4 6 12 6Z"
            />
          </svg>
          <span>Use Google</span>
        </button>
      )}
      {(emailOnly || socialProviders.x !== false) && (
        <button
          type="button"
          className="mp-social-button"
          aria-label="Continue with X"
          disabled={busy || socialProviders.x === false}
          aria-describedby={emailOnly ? "provider-help" : undefined}
          onClick={() => social("x")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-7.4L5.6 22H2.4l7.3-8.4L1.9 2h6.5l4.4 6.8L18.9 2Zm-1.1 18h1.7L7.5 3.9H5.7L17.8 20Z"
            />
          </svg>
          <span>Use X</span>
        </button>
      )}
    </div>
  );
  return (
    <main
      className={`mp-auth ${experience.auth}`}
      data-auth-mode={mode}
      data-auryn-studio="access"
      data-plaid-page="access"
    >
      <header className={experience.accessBar}>
        <a href="/" className={experience.accessBrand} aria-label="AURYN home">
          <img src="/icon.svg" alt="" width="28" height="28" />
          AURYN
        </a>
        <div className={experience.accessActions}>
          <a href="/sample#product-guide">Try the demo</a>
          <button
            type="button"
            className={experience.themeToggle}
            aria-label={`Use ${loginTheme === "dark" ? "day" : "night"} theme`}
            onClick={() => {
              const next = loginTheme === "dark" ? "light" : "dark";
              document.documentElement.dataset.theme = next;
              document.documentElement.style.colorScheme = next;
              document
                .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
                .forEach((tag) => {
                  tag.content = next === "dark" ? "#080d18" : "#f7f7f5";
                  tag.removeAttribute("media");
                });
              try {
                localStorage.setItem("auryn-product-theme", next);
              } catch {
                /* Optional preference persistence. */
              }
              setLoginTheme(next);
            }}
          >
            {loginTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      <section className={experience.main} aria-label="Account access">
        <div data-access-art="">
          <div className="studio-access-copy">
            <h2>Bring your research together.</h2>
            <p>See how each company fits your portfolio.</p>
            <div className="studio-access-pillars">
              <div>
                <Layers3 aria-hidden="true" />
                <span>
                  <b>Atlas</b>
                  <small>Compare bear, base and bull valuations.</small>
                </span>
              </div>
              <div>
                <ChartNoAxesCombined aria-hidden="true" />
                <span>
                  <b>Pace</b>
                  <small>Check price zones against the business.</small>
                </span>
              </div>
              <div>
                <PieChart aria-hidden="true" />
                <span>
                  <b>Portfolio</b>
                  <small>Track returns and concentration.</small>
                </span>
              </div>
            </div>
          </div>
          <div className="studio-access-artwork" aria-hidden="true">
            <img src="/auryn-layers.svg" width="600" height="474" alt="" />
          </div>
        </div>
        <div
          className={`mp-auth-panel ${mode === "reset" ? "mp-reset-panel" : ""}`}
        >
          <div className="mp-auth-heading">
            <img src="/icon.svg" width="48" height="48" alt="" />
            <h1>
              {mode === "login"
                ? "Sign in to AURYN"
                : mode === "signup"
                  ? "Create your workspace"
                  : "Reset your password"}
            </h1>
            {mode === "reset" && (
              <p>We’ll email a link to reset your password.</p>
            )}
          </div>
          {mode !== "reset" && !emailOnly && (
            <>
              {providerChoices}
              <div className="mp-form-divider">
                <span>or use email</span>
              </div>
            </>
          )}
          <form className="mp-auth-form" onSubmit={submit} aria-busy={busy}>
            {mode === "signup" && (
              <details className={experience.secondaryOptions}>
                <summary>Add your name (optional)</summary>
                <div className="mp-form-field">
                  <label htmlFor="auryn-signup-name">
                    Full name{" "}
                    <span className="mp-field-optional">(optional)</span>
                  </label>
                  <input
                    id="auryn-signup-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="Your name"
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </details>
            )}
            <div className="mp-form-field">
              <label htmlFor="auryn-signin-email">Email address</label>
              <input
                type="email"
                name="email"
                id="auryn-signin-email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setNotice("");
                  setUnconfirmed(false);
                }}
              />
            </div>
            {mode !== "reset" && (
              <div className="mp-form-field">
                <div className="mp-field-label">
                  <label htmlFor="auryn-signin-password">Password</label>
                  {mode === "login" && (
                    <button
                      className="mp-inline-link"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setMode("reset");
                        setError("");
                        setNotice("");
                        setShowPassword(false);
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="mp-password-field">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    id="auryn-signin-password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={mode === "signup" ? 8 : undefined}
                    required
                    placeholder={
                      mode === "signup"
                        ? "Create a password"
                        : "Enter your password"
                    }
                    aria-describedby={
                      mode === "signup" ? "auryn-password-hint" : undefined
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={!!showPassword}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    <svg
                      width="20"
                      height="20"
                      className="mp-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                      {showPassword && <path d="m3 3 18 18" />}
                    </svg>
                  </button>
                </div>
                {mode === "signup" && (
                  <small id="auryn-password-hint">At least 8 characters.</small>
                )}
              </div>
            )}
            {mode === "login" && (
              <div className={experience.remember}>
                <label>
                  <input
                    type="checkbox"
                    checked={remember}
                    aria-describedby={
                      !remember ? "auth-session-note" : undefined
                    }
                    disabled={busy}
                    onChange={(e) => setRemember(e.target.checked)}
                  />{" "}
                  Remember me on this browser
                </label>
                {!remember && (
                  <small id="auth-session-note">
                    Browser restore can retain session cookies. Sign out on
                    shared devices.
                  </small>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="mp-form-message error">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="mp-form-message success">
                {mode === "reset" && (
                  <strong style={{ display: "block", fontSize: "1.2rem" }}>
                    Check your inbox
                  </strong>
                )}
                {notice}
              </p>
            )}
            {(mode === "signup" || (mode === "login" && unconfirmed)) &&
              notice && (
                <button
                  type="button"
                  className="mp-button mp-button-secondary mp-resend-button"
                  disabled={resendPending || !!resendUntil}
                  onClick={() => void resendConfirmation()}
                >
                  {resendPending
                    ? "Requesting…"
                    : resendUntil
                      ? "Resend confirmation email in one minute"
                      : "Resend confirmation email"}
                </button>
              )}
            {!(mode === "signup" && notice) && (
              <button
                type="submit"
                className="mp-button mp-button-primary mp-form-submit"
                disabled={
                  busy || resendPending || (mode === "reset" && !!resendUntil)
                }
              >
                {busy
                  ? "Please wait…"
                  : mode === "login"
                    ? "Sign in"
                    : mode === "signup"
                      ? "Create workspace"
                      : notice
                        ? resendUntil
                          ? "Wait one minute to resend"
                          : "Resend reset link"
                        : "Send reset link"}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </form>
          <p className="mp-switch-auth">
            {mode === "reset"
              ? "Remember your password?"
              : mode === "signup"
                ? "Already have an account?"
                : "New to Auryn?"}
            <button
              type="button"
              className="mp-inline-link"
              disabled={busy}
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setUnconfirmed(false);
                setError("");
                setNotice("");
                setShowPassword(false);
              }}
            >
              {mode === "login" ? "Create an account" : "Back to sign in"}
            </button>
          </p>
          {mode !== "reset" && emailOnly && (
            <details data-provider-help="">
              <summary>Can I use Google or X?</summary>
              <p id="provider-help">
                Google sign-in is not enabled yet. X is also unavailable. Use
                your email and password.
              </p>
              {providerChoices}
            </details>
          )}
          <div className="mp-auth-disclaimer">
            <AuthLegalLinks />
          </div>
        </div>
      </section>
    </main>
  );
}
