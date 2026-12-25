"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import Link from "next/link";
import LaunchScreen from "./LaunchScreen";
import { api, ApiError, signOutAndRedirect } from "@/lib/client";
import { invalidateAccountResources } from "@/lib/account-cache";
import {
  resolveAccess,
  featureNames,
  type Access,
  type Feature,
} from "@/lib/access-policy";
const personal = resolveAccess({
  enabled: false,
  owner: false,
  licensed: false,
  now: "2026-01-01T00:00:00Z",
});
export type AccessView = Access & {
  researchUsed?: number;
  capabilities?: { paperTrading: boolean };
};
const Context = createContext<{ access: AccessView; refresh: () => void }>({
  access: personal,
  refresh: () => {},
});
export const useAccess = () => useContext(Context);
export function AccessBoundary({ children }: { children: React.ReactNode }) {
  const [access, setAccess] = useState<AccessView | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    invalidateAccountResources();
    setError("");
    setRevision((r) => r + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const a = await api<AccessView>("access");
        if (!alive) return;
        setError("");
        setAccess((old) => {
          if (old) {
            if (JSON.stringify(old) === JSON.stringify(a)) return old;
            // Counters change as stocks open. Only policy changes invalidate data.
            if (
              JSON.stringify({ ...old, researchUsed: a.researchUsed }) !==
              JSON.stringify(a)
            )
              invalidateAccountResources();
          }
          return a;
        });
      } catch (e) {
        if (alive) {
          // Preserve the mounted workspace on transient polling failures.
          // Explicit authorization failures still remove access immediately;
          // server authorization remains authoritative for every request.
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            setAccess(null);
            invalidateAccountResources();
          }
          setError(e instanceof Error ? e.message : "Access unavailable.");
        }
      } finally {
        pending = false;
      }
    };
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60000);
    const resume = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("auryn-access-refresh", refresh);
    document.addEventListener("visibilitychange", resume);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("auryn-access-refresh", refresh);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [revision, refresh]);
  if (!access)
    return (
      <LaunchScreen
        error={error || undefined}
        onRetry={refresh}
        onSignOut={error ? () => void signOutAndRedirect() : undefined}
      />
    );
  const context = { access, refresh };

  return (
    <Context.Provider value={context}>
      <div
        style={{ display: "contents" }}
        key={JSON.stringify([access.plan, access.sampleOnly, access.features])}
      >
        {children}
      </div>
    </Context.Provider>
  );
}
export function FeatureGate({
  feature,
  children,
  fallback,
}: {
  feature: Feature;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { access } = useAccess();
  const availableOnPro =
    access.plan === "free" &&
    access.proFeatures?.includes(feature) &&
    !access.sampleOnly;
  return access.features[feature] ? (
    children
  ) : fallback !== undefined ? (
    fallback
  ) : (
    <section className="feature-lock">
      <span className="eyebrow">
        {availableOnPro ? "Included with Pro" : "Unavailable"}
      </span>
      <h3>{featureNames[feature]}</h3>
      {availableOnPro ? (
        <Link href="/plans">Explore Pro →</Link>
      ) : (
        <p>
          {access.sampleOnly
            ? "Market data is unavailable for this account."
            : "This feature is disabled for your account."}
        </p>
      )}
    </section>
  );
}

export function AccessNotice() {
  return null;
}
