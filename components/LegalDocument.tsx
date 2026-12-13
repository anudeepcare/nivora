"use client";
import { ContextLink, DocumentBack } from "./ContextLink";
import { PrivacyChoices } from "./AnalyticsConsent";
import { useState } from "react";
import {
  Search,
  Compass,
  ChartNoAxesCombined,
  Wallet,
  Layers3,
  Mail,
} from "lucide-react";
import PublicHomeLink from "./PublicHomeLink";
import styles from "./LegalDocument.module.css";
import {
  documents,
  legalConfiguration,
  type DocumentId,
} from "@/lib/legal-content";
export default function LegalDocument({ id }: { id: DocumentId }) {
  const categories = [
    ["All topics", Layers3],
    ["Basics", Compass],
    ["Research", ChartNoAxesCombined],
    ["Portfolio", Wallet],
  ] as const;
  function categoryOf(title: string) {
    if (/portfolio|paper trading/i.test(title)) return "Portfolio";
    if (/start|customize|iPhone|contact/i.test(title)) return "Basics";
    return "Research";
  }
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("All topics"),
    help = id === "help",
    d = documents[id],
    sections = d.sections.filter(
      (s) =>
        (!help ||
          category === "All topics" ||
          categoryOf(s.title) === category) &&
        (s.title + " " + s.text)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  const support = (
    <ContextLink page="contact">
      <Mail size={16} aria-hidden="true" />
      Contact support
    </ContextLink>
  );
  return (
    <main
      className={`legal-document atlas-document ${styles.document}`}
      data-document={id}
      data-plaid-page="documents"
    >
      <header>
        <PublicHomeLink className="legal-brand">
          <img src="/icon.svg" width="28" height="28" alt="" /> AURYN
        </PublicHomeLink>
        <div className={styles.documentActions}>
          {!help && support}
          <DocumentBack />
        </div>
      </header>
      <div className="document-layout">
        <article
          className="document-reading"
          data-document-version={legalConfiguration.version}
        >
          <div data-doc-intro="">
            <span className="document-eyebrow">
              {help ? "Help center" : "AURYN · Help & trust"}
            </span>
            <h1>{help ? "How can we help?" : d.title}</h1>
            {help ? (
              <label className="help-search">
                <Search size={20} aria-hidden="true" />
                <input
                  aria-label="Find a topic"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setCategory("All topics");
                  }}
                  placeholder="Search Pace, valuation, portfolio…"
                />
              </label>
            ) : (
              <>
                <p className="legal-intro">{d.intro}</p>
                <p className="document-updated">
                  Updated {legalConfiguration.updated}
                </p>
              </>
            )}
          </div>
          {help && !query && (
            <div role="group" data-topics="" aria-label="Filter help topics">
              {categories.map(([label, Icon]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={category === label}
                  onClick={() => setCategory(label)}
                >
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          )}
          {id === "help" && query && (
            <div className="help-search-result" role="status">
              <span>
                {sections.length} matching{" "}
                {sections.length === 1 ? "topic" : "topics"}
              </span>
              <button type="button" onClick={() => setQuery("")}>
                Clear search
              </button>
            </div>
          )}
          {id === "methodology" && (
            <section
              className={styles.methodologyIntro}
              aria-label="Method at a glance"
            >
              <h2>Business. Price. Pace.</h2>
              <p>
                {
                  d.sections.find((s) => s.title === "Three separate questions")
                    ?.text
                }
              </p>
              <p>
                Model conditions support research, not orders or personalized
                advice. Open a topic below for the exact rules, assumptions and
                limitations.
              </p>
            </section>
          )}
          <div
            className="document-sections"
            key={help && query.trim() ? "results" : category}
          >
            {sections
              .filter(
                (s) =>
                  id !== "methodology" ||
                  s.title !== "Three separate questions",
              )
              .map((s) =>
                id === "methodology" || id === "help" ? (
                  <details
                    key={s.title}
                    className={
                      id === "help"
                        ? styles.helpTopic
                        : styles.methodologyDetails
                    }
                    open={id === "help" && !!query.trim() ? true : undefined}
                  >
                    <summary>{s.title}</summary>
                    <p>{s.text}</p>
                  </details>
                ) : (
                  <section key={s.title}>
                    <h2>{s.title}</h2>
                    <p>{s.text}</p>
                  </section>
                ),
              )}
            {!sections.length && (
              <p>No matching topic. Try a shorter search.</p>
            )}
          </div>
          {help && (
            <div data-doc-contact="">
              <div>
                <h2>Still have a question?</h2>
                <p>Tell us what you were trying to do.</p>
              </div>
              {support}
            </div>
          )}
        </article>
        <nav aria-label="Help and legal documents">
          {(Object.keys(documents) as DocumentId[]).map((k) => (
            <ContextLink
              key={k}
              page={k}
              aria-current={k === id ? "page" : undefined}
            >
              {k === "risk"
                ? "Risk disclosure"
                : k[0].toUpperCase() + k.slice(1)}
            </ContextLink>
          ))}
        </nav>
      </div>
      <footer>
        {help && <span>Updated {legalConfiguration.updated}</span>}
        <p>{legalConfiguration.operator}</p>
        <a href={`mailto:${legalConfiguration.contact}`}>
          {legalConfiguration.contact}
        </a>
        <PrivacyChoices compact />
        <span>© {new Date().getFullYear()} AURYN. All rights reserved.</span>
      </footer>
    </main>
  );
}
