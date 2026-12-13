"use client";
import { createContext, useContext, useEffect, useState } from "react";
import styles from "./LaunchScreen.module.css";

const LaunchStartedAt = createContext<number | null>(null);

/** One in-memory clock across startup gates; a later sign-in gets a fresh sequence. */
export function LaunchSequence({ children }: { children: React.ReactNode }) {
  const [startedAt] = useState(() => Date.now());
  return (
    <LaunchStartedAt.Provider value={startedAt}>
      {children}
    </LaunchStartedAt.Provider>
  );
}

/** Shared by authentication, access and saved-workspace gates. No minimum delay. */
export default function LaunchScreen({
  error,
  onRetry,
  onSignOut,
  page,
}: {
  page?: string;
  error?: string;
  onRetry?: () => void;
  onSignOut?: () => void;
} = {}) {
  const startedAt = useContext(LaunchStartedAt);
  const [slow, setSlow] = useState(false);
  const [showBrand, setShowBrand] = useState(false);
  // Only the indicator waits. The same budget covers both auth and access.
  useEffect(() => {
    if (page || error || startedAt === null) return;
    const remaining = 180 - (Date.now() - startedAt);
    if (remaining <= 0) {
      setShowBrand(true);
      return;
    }
    const timer = window.setTimeout(() => setShowBrand(true), remaining);
    return () => window.clearTimeout(timer);
  }, [startedAt, page, error]);
  useEffect(() => {
    const remaining =
      startedAt === null
        ? 10000
        : Math.max(0, 10000 - (Date.now() - startedAt));
    const timer = window.setTimeout(() => setSlow(true), remaining);
    return () => window.clearTimeout(timer);
  }, [startedAt]);
  // Once authorized, keep the navigation and footer in normal document flow.
  if (page && !slow && !error) return <PageSkeleton page={page} />;
  return (
    <section
      className={page ? styles.inline : styles.launch}
      aria-label={page ? "Saved data" : "Workspace launch"}
    >
      <div className={styles.content}>
        {!page && (
          <div
            className={styles.mark}
            hidden={!showBrand && !slow && !error}
            aria-hidden="true"
          >
            <img src="/icon.svg" width="34" height="34" alt="" />
            AURYN
            {!error && <span className={styles.track} />}
          </div>
        )}
        <div role={error ? "alert" : "status"} aria-busy={!error}>
          {error ? (
            <h1>
              {page
                ? "Couldn’t load your saved data"
                : "Your workspace could not be opened"}
            </h1>
          ) : (
            <span className={styles.sr}>
              {page ? "Loading saved data" : "Opening your workspace"}
            </span>
          )}
        </div>
        <div className={styles.recovery}>
          {error ? (
            <p>{error}</p>
          ) : slow ? (
            <p role="status">
              Taking longer than usual. Check your connection and try again.
            </p>
          ) : null}
          {(error || slow) && (
            <div className={styles.actions}>
              <button
                type="button"
                onClick={onRetry || (() => window.location.reload())}
              >
                {error || onRetry ? "Try again" : "Reload"}
              </button>
              {onSignOut && (
                <button type="button" onClick={onSignOut}>
                  Sign out
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Local shape while a secondary workspace chunk loads; never replaces cached data. */
export function PageSkeleton({ page = "workspace" }: { page?: string }) {
  const table = page === "portfolio" || page === "watchlist";
  return (
    <section
      className={styles.skeleton}
      role="status"
      aria-busy="true"
      aria-label={`Opening ${page}`}
    >
      <span className={styles.skeletonHeading} aria-hidden="true" />
      <span className={styles.skeletonLine} aria-hidden="true" />
      <div className={table ? styles.table : styles.chart} aria-hidden="true">
        {Array.from({ length: table ? 5 : 3 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </section>
  );
}
