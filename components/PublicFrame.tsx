import Link from "next/link";
import PublicHomeLink from "./PublicHomeLink";
import type { ReactNode } from "react";
import s from "./PublicFrame.module.css";
export default function PublicFrame({
  title,
  intro,
  children,
  tool,
  education,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  education?: "pace" | "about";
  tool?: "track-record" | "portfolio-check";
}) {
  return (
    <main
      data-plaid-page="guide"
      className={tool ? `${s.page} ${s.toolPage}` : s.page}
    >
      <header className={s.header}>
        <PublicHomeLink className={s.brand}>
          <img src="/icon.svg" width="32" height="32" alt="" />
          AURYN
        </PublicHomeLink>
        <nav aria-label="Public navigation">
          <Link
            href="/about"
            aria-current={education === "about" ? "page" : undefined}
          >
            How it works
          </Link>
          <Link
            href="/track-record"
            aria-current={tool === "track-record" ? "page" : undefined}
          >
            Pace &amp; evidence
          </Link>
          <Link
            href="/portfolio-check"
            aria-current={tool === "portfolio-check" ? "page" : undefined}
          >
            Portfolio check
          </Link>
        </nav>
        <Link href="/login" className={s.login}>
          Sign in
        </Link>
      </header>
      <div className={s.intro}>
        {tool && (
          <span className={s.toolLabel}>
            {tool === "track-record" ? "Pace & evidence" : "Portfolio check"}
          </span>
        )}
        <h1>{title}</h1>
        <p>{intro}</p>
      </div>
      {children}
      <footer className={s.footer}>
        <span>AURYN · Research with perspective</span>
        <Link href="/methodology">Methodology</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </main>
  );
}
