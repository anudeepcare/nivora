"use client";
import layout from "./Plans.module.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import {
  defaultAccessConfig,
  featureNames,
  type AccessConfig,
  type Access,
  type Feature,
} from "@/lib/access-policy";
import { useAccess } from "./Access";
type Billing = {
  ready: boolean;
  mode: string;
  config: AccessConfig;
  access: Access;
  subscription: {
    status: string;
    paid_until: string;
    cancel_at_period_end: boolean;
  } | null;
  canManage: boolean;
  setup: string[];
};
export function PricingCards({
  config = defaultAccessConfig,
  access,
  ready = false,
  busy = false,
  onUpgrade,
  publicPage = true,
}: {
  config?: AccessConfig;
  access?: Access;
  ready?: boolean;
  busy?: boolean;
  onUpgrade?: () => void;
  publicPage?: boolean;
}) {
  const included = (plan: "free" | "pro") =>
    (Object.keys(featureNames) as Feature[]).filter((k) => {
      const r = config.rules[k] ?? "pro";
      if (k === "ai" && (plan === "free" || config.proAi === 0)) return false;
      return r === "free" || (plan === "pro" && r === "pro");
    });
  const owner = access?.owner;
  return (
    <div className={`pricing-cards ${layout.cards}`}>
      {(["pro", "free"] as const).map((plan) => {
        const features = included(plan);
        const highlights = (
          plan === "pro"
            ? (["value", "options", "portfolio", "advanced"] as Feature[])
            : (["overview", "news", "home"] as Feature[])
        )
          .filter((k) => features.includes(k))
          .slice(0, 2);
        const more = features.filter((k) => !highlights.includes(k));
        return (
          <section
            key={plan}
            data-plan={plan}
            className={plan === "pro" ? "pricing-pro" : ""}
            aria-label={`${plan === "free" ? "Free" : "Pro"} plan`}
          >
            <div className="pricing-card-title">
              <div>
                <span className="tier-emblem" aria-hidden="true">
                  <svg viewBox="0 0 40 40" width="38" height="38">
                    <path fill="currentColor" d="M3 17 13 6h14l10 11-17 18Z" />
                    <path
                      fill="#fff"
                      opacity=".48"
                      d="m3 17 10-11 1 11zm11 0 6-11 6 11Z"
                    />
                    <path fill="#112756" opacity=".22" d="M26 17h11L20 35Z" />
                    <path fill="#fff" opacity=".26" d="m14 17 6 18L3 17Z" />
                  </svg>
                </span>
                <h2>{plan === "free" ? "Free" : "Pro"}</h2>
              </div>
              {!publicPage && access?.plan === plan && (
                <span className="plan-pill">
                  {access.preview
                    ? "Preview"
                    : owner
                      ? "Included"
                      : "Current plan"}
                </span>
              )}
            </div>
            <p className="pricing-amount">
              {plan === "free" ? "$0" : "$2.99"}
              <small>{plan === "free" ? " / forever" : " / month"}</small>
            </p>

            {publicPage ? (
              <Link
                className={`button ${plan === "pro" ? "primary" : ""}`}
                href={
                  plan === "free"
                    ? "/login?mode=signup"
                    : "/login?next=%2Fplans"
                }
              >
                {plan === "free" ? "Get started free" : "Explore Pro"}
              </Link>
            ) : plan === "free" ? (
              access?.plan === "free" && access.admitted ? (
                <Link className="button" href="/overview">
                  Continue with Free
                </Link>
              ) : (
                <span className="pricing-current">
                  {access?.plan === "free"
                    ? "Your current plan"
                    : "Always available"}
                </span>
              )
            ) : (
              <button
                className="button primary"
                disabled={
                  busy ||
                  owner ||
                  (access?.plan === "pro" &&
                    access.source !== "complimentary") ||
                  !ready
                }
                onClick={onUpgrade}
              >
                {busy
                  ? "Opening…"
                  : owner
                    ? access?.preview
                      ? "Preview only"
                      : "Included with owner access"
                    : access?.source === "complimentary" && ready
                      ? "Subscribe for $2.99/month"
                      : access?.plan === "pro"
                        ? "Your Pro access"
                        : ready
                          ? "Upgrade to Pro"
                          : "Coming soon"}
              </button>
            )}
            <ul className="tier-highlights">
              <li>
                {plan === "pro"
                  ? "Unlimited company research"
                  : "100 companies / month"}
              </li>
              {highlights.map((k) => (
                <li key={k}>{featureNames[k]}</li>
              ))}
            </ul>
            {!publicPage && (
              <dl
                className={layout.limits}
                aria-label={`${plan === "free" ? "Free" : "Pro"} limits`}
              >
                <div>
                  <dt>Watchlist</dt>
                  <dd>
                    {plan === "free"
                      ? config.freeWatchlist
                      : config.proWatchlist}
                  </dd>
                </div>
                {features.includes("ai") && (
                  <div>
                    <dt>AI requests per month</dt>
                    <dd>{config.proAi}</dd>
                  </div>
                )}
              </dl>
            )}
            {more.length > 0 && (
              <details className="tier-extras">
                <summary>
                  {more.length} more{" "}
                  {more.length === 1 ? "feature" : "features"}
                </summary>
                <ul>
                  {more.map((k) => (
                    <li key={k}>{featureNames[k]}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
function SignedInPlans() {
  const { access, refresh } = useAccess(),
    [billing, setBilling] = useState<Billing | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const portalReturn =
      new URLSearchParams(window.location.search).get("billing") === "return";
    const returned = new URLSearchParams(window.location.search).get(
      "checkout",
    );
    let attempts = 0;
    async function load() {
      try {
        if (returned === "success" || portalReturn) {
          await api("billing", { action: "sync" }, abort.signal);
        }
        const b = await api<Billing>("billing", undefined, abort.signal);
        if (abort.signal.aborted) return;
        setBilling(b);
        if (portalReturn) {
          refresh();
          window.history.replaceState(null, "", "/plans");
        }
        if (returned === "success") {
          if (b.access.source === "subscription") {
            setMessage("You’re on Pro. Welcome aboard.");
            refresh();
            window.history.replaceState(null, "", "/plans");
          } else if (attempts++ < 5) {
            setMessage("Confirming your payment…");
            timer = setTimeout(load, 3000);
          } else
            setMessage(
              "Payment confirmation is still processing. Refresh this page shortly.",
            );
        } else if (returned === "cancelled")
          setMessage("Checkout cancelled. Your plan is unchanged.");
        else if (
          new URLSearchParams(window.location.search).get("welcome") === "1"
        )
          setMessage("Your account is ready. Review your membership below.");
      } catch (e) {
        if (!abort.signal.aborted)
          setMessage(
            e instanceof Error ? e.message : "Plans could not be loaded.",
          );
      }
    }
    void load();
    return () => {
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [refresh]);
  async function open(action: "checkout" | "portal") {
    setBusy(true);
    setMessage("");
    try {
      const r = await api<{ url: string }>("billing", { action });
      const url = new URL(r.url);
      if (
        url.protocol !== "https:" ||
        !["checkout.stripe.com", "billing.stripe.com"].includes(url.hostname)
      )
        throw Error("The payment page could not be opened.");
      window.location.assign(url.href);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
      setBusy(false);
    }
  }
  const a =
      access.owner && access.preview ? access : (billing?.access ?? access),
    owner = a.owner,
    sub = billing?.subscription;
  const date = (s: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
      new Date(s),
    );
  return (
    <>
      {message && (
        <section className="membership-feedback" role="status">
          <strong>{message}</strong>
          {billing?.access.source === "subscription" && (
            <p>
              <Link className="button primary" href="/overview">
                Open your workspace
              </Link>
            </p>
          )}
        </section>
      )}
      <section
        className="plan-account-row"
        data-atlas="membership"
        aria-label="Your membership"
      >
        <div>
          <strong>
            {owner && a.preview
              ? `Preview · ${a.preview === "free" ? "Free" : "Pro"}`
              : owner
                ? "Owner · Full access"
                : a.source === "complimentary"
                  ? "Complimentary Pro"
                  : a.plan === "pro"
                    ? "AURYN Pro"
                    : "AURYN Free"}
          </strong>
          {owner && a.preview ? (
            <p>Previewing member access. Billing is unchanged.</p>
          ) : owner ? (
            <p>You have access to the full workspace.</p>
          ) : a.source === "complimentary" ? (
            <p>
              Included until {date(a.grantUntil!)}. You can subscribe anytime;
              your access stays active during checkout.
            </p>
          ) : sub && a.source === "subscription" ? (
            <p>
              {sub.status === "past_due" ? "Payment needs attention. " : ""}
              {sub.cancel_at_period_end ? "Access ends" : "Paid through"}{" "}
              {date(sub.paid_until)}.
            </p>
          ) : (
            <p>
              {a.sampleOnly
                ? "Market data is currently unavailable."
                : a.limits.research === -1
                  ? "Unlimited company research."
                  : `${access.researchUsed === -1 ? "Usage unavailable" : (access.researchUsed ?? 0) + " of 100 companies explored this month"}.`}
            </p>
          )}
        </div>
        {owner ? (
          <Link className="button" href="/owner">
            Admin controls
          </Link>
        ) : null}
        {billing?.canManage && !a.preview ? (
          <button
            className="button"
            disabled={busy || !billing.ready}
            onClick={() => void open("portal")}
          >
            Manage or cancel subscription
          </button>
        ) : null}
        {billing && !a.preview && (
          <details
            className="billing-notes"
            open={
              !!(
                billing.canManage &&
                (!billing.ready || sub?.cancel_at_period_end)
              )
            }
          >
            <summary>
              {billing.canManage
                ? "Billing & cancellation"
                : "No billing account linked"}
            </summary>
            <p className="plans-footnote plan-billing-status" role="status">
              {billing.canManage
                ? billing.ready
                  ? sub?.cancel_at_period_end
                    ? "Cancellation is scheduled. Open Stripe to review your access end date and available options."
                    : "Open Stripe to manage billing or cancel your subscription. Review the effective date and confirm there; opening the portal does not cancel anything. If cancellation is not offered, contact billing support using your Stripe receipt."
                  : "Subscription management is temporarily unavailable. No subscription has been cancelled. Contact billing support using your Stripe receipt."
                : "No Stripe billing account is linked to this sign-in. Free and complimentary access do not require cancellation. If you paid using another account or provider, manage the subscription there."}
            </p>
          </details>
        )}
      </section>
      <PricingCards
        config={billing?.config}
        access={a}
        ready={!!billing?.ready}
        busy={busy}
        publicPage={false}
        onUpgrade={() => void open("checkout")}
      />

      {billing?.mode === "test" && billing.ready && (
        <p className="plans-footnote">Test checkout · no real charges.</p>
      )}
      {owner && billing?.setup.length ? (
        <p className="plans-footnote">
          Payment setup: {billing.setup.join(", ")}.
        </p>
      ) : null}
    </>
  );
}
export default function Plans({
  publicPage = false,
}: {
  publicPage?: boolean;
}) {
  return (
    <div
      data-plaid-page="plans"
      data-membership={!publicPage ? "account" : undefined}
      className={`plans-page ${layout.page} ${publicPage ? "plans-public" : ""}`}
    >
      {publicPage && (
        <nav aria-label="Plans navigation" data-phone-header="plans">
          <Link href="/" className="brand-link">
            <img src="/icon.svg" width="32" height="32" alt="" /> AURYN
          </Link>
          <Link href="/login">Sign in →</Link>
        </nav>
      )}
      <header className="plans-heading" data-reading-heading="">
        <h1>{publicPage ? "AURYN plans" : "Your membership"}</h1>
        {publicPage && <p>Start free. Upgrade when you need more detail.</p>}
      </header>
      {publicPage ? <PricingCards /> : <SignedInPlans />}
      <p className="plans-footnote">
        Stripe handles checkout and cancellation. Pro renews monthly. Research
        support, not investment advice.
      </p>
      {publicPage && (
        <footer>
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/risk">Investment risks</Link>
        </footer>
      )}
    </div>
  );
}
