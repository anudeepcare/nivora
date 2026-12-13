"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { releases, latestPublished } from "@/lib/releases";
import { DocumentBack, ContextLink } from "./ContextLink";
import styles from "./ReleaseNotes.module.css";
const dates = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function Entry({ release }: { release: (typeof releases)[number] }) {
  const checks = release.groups["Still being verified"];
  return (
    <article>
      <div className={styles.meta}>
        <time dateTime={release.date}>
          {dates.format(new Date(release.date))}
        </time>
        <span>v{release.version}</span>
        <strong>
          {release.status === "candidate" ? "In review" : "Published"}
        </strong>
      </div>
      <h2>{release.title}</h2>
      <div className={styles.changes}>
        {Object.entries(release.groups)
          .filter(([title]) => title !== "Still being verified")
          .map(([title, items]) => (
            <section key={title}>
              <h3>{title}</h3>
              {items.map((item) => (
                <p key={item}>{item}</p>
              ))}
            </section>
          ))}
      </div>
      {checks?.length > 0 && (
        <details>
          <summary>Review notes</summary>
          {checks.map((item) => (
            <p key={item}>{item}</p>
          ))}
        </details>
      )}
    </article>
  );
}
export default function ReleaseNotes() {
  const [current, ...earlier] = releases;
  return (
    <main data-plaid-page="updates" className={styles.page}>
      <header>
        <Link href="/" className="legal-brand" aria-label="AURYN home">
          <img src="/icon.svg" alt="" width={32} height={32} /> AURYN
        </Link>
        <DocumentBack />
      </header>
      <h1>What’s new</h1>
      <Entry release={current} />
      {earlier.length > 0 && (
        <details className={styles.archive}>
          <summary>Earlier updates</summary>
          {earlier.map((r) => (
            <Entry key={r.version} release={r} />
          ))}
        </details>
      )}
      <ContextLink page="contact">Share feedback →</ContextLink>
    </main>
  );
}
export function ReleaseNotice() {
  const release = latestPublished();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (release)
      try {
        setShow(localStorage.getItem("auryn-release-seen") !== release.version);
      } catch {}
  }, [release]);
  if (!release || !show) return null;
  return (
    <aside className={styles.notice}>
      <ContextLink page="changelog">What’s new · {release.title}</ContextLink>
      <button
        aria-label="Dismiss release update"
        onClick={() => {
          setShow(false);
          try {
            localStorage.setItem("auryn-release-seen", release.version);
          } catch {}
        }}
      >
        ×
      </button>
    </aside>
  );
}
