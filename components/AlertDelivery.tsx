"use client";
import { BellRing, ChevronDown, Mail, Smartphone } from "lucide-react";
import { useState, useEffect, useId, useRef } from "react";
import { api } from "@/lib/client";
import {
  confirmedPreset,
  editPortfolioDelivery,
  portfolioPreset,
  type PortfolioPreferences,
} from "@/lib/portfolio-preset";
import {
  localDevice,
  installation,
  unlinkBrowser,
  pushIssue,
  subscribeBrowser,
} from "@/lib/alert-browser";
import styles from "./AlertDelivery.module.css";

type Preferences = PortfolioPreferences & {
  digest: boolean;
  portfolioDrop: number;
  quiet: boolean;
  start: string;
  end: string;
  zone: string;
  preview: boolean;
};
type Device = { id: string; platform: "ios" | "web" };
type TestReceipt = {
  channel: "email" | "ios" | "web";
  deviceId: string | null;
  status: "queued" | "accepted" | "failed";
  created: string;
};
type Delivery = {
  zoneSaved?: boolean;
  lastScan?: string | null;
  recentTests?: TestReceipt[];
  settings: Preferences;
  capabilities: {
    email: boolean;
    automatic: boolean;
    portfolio?: boolean;
    portfolioPreset?: boolean;
    web: boolean;
    ios: boolean;
    vapid: string;
  };
  devices: Device[];
};

// Never change a saved schedule when the owner travels or switches devices.
function firstVisit(value: Delivery) {
  if (value.zoneSaved !== false) return value;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return { ...value, settings: { ...value.settings, zone } };
}

function localTime(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function LastTest({ receipt }: { receipt?: TestReceipt }) {
  if (!receipt) return null;
  const state =
    receipt.status === "accepted"
      ? receipt.channel === "ios"
        ? "Accepted by Apple"
        : "Accepted by provider"
      : receipt.status === "queued"
        ? "Queued"
        : "Unsuccessful";
  return (
    <small role="status">
      Last test · {localTime(receipt.created)} · {state}
    </small>
  );
}

function zoneNames(zone: string) {
  const system = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = Intl.supportedValuesOf?.("timeZone") ?? [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
  ];
  return [...new Set([zone, system, "UTC", ...zones])];
}

function PortfolioOption({
  title,
  detail,
  requirement,
  checked,
  onChange,
}: {
  title: string;
  detail: string;
  requirement: string;
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const id = useId();
  return (
    <label className={styles.switch + " " + styles.option}>
      <span id={id}>{title}</span>
      <input
        type="checkbox"
        aria-labelledby={id}
        aria-describedby={id + "-help"}
        disabled={!!requirement && !checked}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={styles.description} id={id + "-help"}>
        <small>{detail}</small>
        {requirement && (
          <small className={styles.requirement}>{requirement}</small>
        )}
      </span>
    </label>
  );
}

export default function AlertDelivery({ owner }: { owner: string }) {
  const [data, setData] = useState<Delivery>();
  const [draft, setDraft] = useState<Preferences>();
  const [dropText, setDropText] = useState<string>();
  function clearDraft() {
    setDraft(undefined);
    setDropText(undefined);
  }
  const [local, setLocal] = useState<string | null>(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState("");
  const sending = useRef(false);
  const [feedbackAt, setFeedbackAt] = useState<
    "preset" | "settings" | "devices"
  >("settings");
  const consent = useId();
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState("");
  const [reload, setReload] = useState(0);
  const lifetime = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    lifetime.current = controller;
    async function refresh() {
      const current = await localDevice(owner).catch(() => null);
      if (signal.aborted) return;
      setLocal(current);
      setIssue(pushIssue());
    }
    void refresh();
    window.addEventListener("focus", refresh);
    void api<Delivery>("notifications", undefined, signal, owner)
      .then((value) => {
        if (!signal.aborted) {
          setData(firstVisit(value));
          setFailed("");
        }
      })
      .catch(() => {
        if (!signal.aborted)
          setFailed(
            "Delivery settings are unavailable. Your in-app rules still work.",
          );
      });
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, [owner, reload]);

  const [checkTests, setCheckTests] = useState(0);
  const queued = data?.recentTests?.some((t) => t.status === "queued");
  // Only watch recent channel tests. Never replace an in-progress edit.
  useEffect(() => {
    if (!checkTests && !queued) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function refreshTest() {
      if (signal.aborted || ++attempts > 12) return;
      if (document.visibilityState === "visible" && !sending.current) {
        try {
          const next = await api<Delivery>(
            "notifications",
            undefined,
            signal,
            owner,
          );
          if (signal.aborted) return;
          if (!next.recentTests) return;
          setData((previous) =>
            previous
              ? {
                  ...previous,
                  recentTests: next.recentTests,
                  lastScan: next.lastScan,
                }
              : previous,
          );
          if (!next.recentTests.some((t) => t.status === "queued")) return;
        } catch {
          if (signal.aborted) return;
        }
      }
      timer = setTimeout(refreshTest, 30000);
    }
    timer = setTimeout(refreshTest, checkTests && !queued ? 1000 : 30000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [owner, checkTests, queued]);

  const settings = draft ?? data?.settings;
  const caps = data?.capabilities;
  // Each choice is opt-in and must be supported by this account and API.
  const showMoves =
    caps?.portfolio === true &&
    typeof data?.settings.holdingMoves === "boolean";
  const showBrief =
    caps?.portfolio === true &&
    typeof data?.settings.portfolioBrief === "boolean";
  const automatic = caps?.automatic && settings?.automatic;
  const email = caps?.email && settings?.email;
  const devices = data?.devices ?? [];
  const connected = devices.some((d) => d.platform === "web" && d.id === local);
  const preset = data && portfolioPreset(data.settings, data.capabilities);
  const offerBrowser = !!(caps?.web && caps.vapid && !issue && !connected);
  const otherPush = devices.some((d) => caps?.[d.platform] && d.id !== local);
  const label = !data
    ? "In-app alerts"
    : [
        data.settings.automatic && caps?.automatic
          ? data.settings.holdingMoves
            ? "Portfolio moves on"
            : "Automatic checks"
          : "Manual checks",
        data.settings.email &&
          caps?.email &&
          (data.settings.dailyEmailOnly ? "Closing email only" : "Email"),
        devices.some((d) => caps?.[d.platform]) && "Push",
      ]
        .filter(Boolean)
        .join(" · ");
  function patch(fields: Partial<Preferences>) {
    setStatus("");
    setFailed("");
    if (!settings) return;
    const next = editPortfolioDelivery(
      settings,
      fields,
      caps?.portfolio !== false,
    );
    // Opting back into a channel must never resume a portfolio email silently.
    if (!next.automatic) {
      // A hidden validation error must never block an opt-out. Cancel any
      // unsaved threshold edit and retain the last accepted value.
      next.portfolioDrop = data?.settings.portfolioDrop ?? 0;
      setDropText(undefined);
    }
    if (caps?.portfolio === false) next.portfolioDrop = 0;
    setDraft(next);
  }

  async function enablePortfolio() {
    const signal = lifetime.current?.signal;
    if (
      !signal ||
      signal.aborted ||
      sending.current ||
      draft ||
      !preset ||
      !caps
    )
      return;
    sending.current = true;
    setBusy("preset");
    setFeedbackAt("preset");
    setFailed("");
    setStatus("");
    try {
      // Request permission inside the click gesture. A refusal still leaves
      // inbox delivery available. Register only once consent has been saved.
      const permission = offerBrowser
        ? subscribeBrowser(owner, caps.vapid, signal).catch(() => null)
        : undefined;
      const saved = await api<Delivery>(
        "notifications",
        { op: "settings", settings: preset },
        signal,
        owner,
      );
      if (signal.aborted) return;
      setData(firstVisit(saved));
      if (!confirmedPreset(preset, saved.settings)) {
        setFailed(
          "Some changes weren’t confirmed. Review Delivery & schedule.",
        );
        return;
      }
      const confirmation = [
        "Portfolio alerts are on in your inbox.",
        saved.settings.email &&
          (saved.settings.dailyEmailOnly
            ? "Closing email only."
            : "Individual move emails and your closing brief are on."),
      ]
        .filter(Boolean)
        .join(" ");
      let enabled = connected && !issue && caps.web;
      if (permission) {
        setStatus(confirmation + " Checking browser permission…");
        const registration = await permission;
        if (signal.aborted) return;
        if (registration) {
          try {
            const result = await api<Delivery>(
              "notifications",
              registration,
              signal,
              owner,
            );
            if (signal.aborted) return;
            setData(firstVisit(result));
            if (!confirmedPreset(preset, result.settings)) {
              setFailed(
                "Your preferences changed. Review Delivery & schedule.",
              );
              return;
            }
            enabled =
              result.capabilities.web &&
              result.devices.some(
                (d) => d.platform === "web" && d.id === registration.id,
              );
            if (enabled) setLocal(registration.id);
          } catch {
            if (signal.aborted) return;
          }
        }
      }
      setStatus(
        confirmation +
          (enabled
            ? " Push is on for this browser."
            : permission
              ? " Browser push wasn’t confirmed. Retry under Delivery & schedule."
              : otherPush
                ? " Push goes to your connected devices."
                : " Push isn’t available in this browser."),
      );
    } catch {
      if (!signal.aborted)
        setFailed(
          "Couldn’t confirm portfolio alerts. Check your connection and try again.",
        );
    } finally {
      sending.current = false;
      if (!signal.aborted) {
        setBusy("");
        setIssue(pushIssue());
      }
    }
  }

  async function update(
    action: "register" | "settings" | "remove" | "test",
    channel?: "email" | "web" | "ios",
    id?: string,
  ) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || sending.current || !data) return;
    if (
      action === "test" &&
      (draft ||
        !window.confirm(
          channel === "email"
            ? "Send a test to your verified account email? You can request three tests per hour across all channels."
            : "Send a test notification to this device? You can request three tests per hour across all channels.",
        ))
    )
      return;
    if (
      action === "remove" &&
      !window.confirm("Stop sending alerts to this device?")
    )
      return;
    sending.current = true;
    setFeedbackAt(
      action === "settings" || channel === "email" ? "settings" : "devices",
    );
    setBusy(action);
    setStatus("");
    setFailed("");
    try {
      if (action === "test") {
        const result = await api<{ queued: boolean }>(
          "notifications",
          { op: action, channel, id },
          signal,
          owner,
        );
        if (!result.queued)
          throw Error("Unable to queue a test. Try again later.");
        if (signal.aborted) return;
        if (data.zoneSaved !== undefined) {
          setData(
            (old) =>
              old && {
                ...old,
                recentTests: old.recentTests?.filter(
                  (t) => t.channel !== channel || t.deviceId !== (id ?? null),
                ),
              },
          );
          setCheckTests((value) => value + 1);
        }
        setStatus(
          "Test requested. The server checks for work every 5 minutes.",
        );
        return;
      }
      if (
        action === "settings" &&
        settings?.quiet &&
        settings.start === settings.end
      )
        throw Error("Choose a different start and end for quiet hours.");
      const body =
        action === "register"
          ? await subscribeBrowser(owner, data.capabilities.vapid, signal)
          : action === "settings"
            ? { op: action, settings }
            : { op: action, id };
      const value = await api<Delivery>("notifications", body, signal, owner);
      if (signal.aborted) return;
      setData(firstVisit(value));
      if (action === "settings") clearDraft();
      const current = installation();
      if (
        action === "remove" &&
        current?.id === id &&
        current?.owner === owner
      ) {
        await unlinkBrowser(current);
      }
      setLocal(await localDevice(owner).catch(() => null));
      setStatus(
        action === "register"
          ? "Push enabled on this device."
          : action === "remove"
            ? "Device removed."
            : "Delivery settings saved.",
      );
    } catch (error) {
      if (signal.aborted) return;
      setFailed(
        error instanceof Error && error.name === "Error"
          ? error.message
          : action === "register"
            ? "Could not enable push. Check permissions and try again."
            : "Could not complete your request. Check the settings and try again.",
      );
    } finally {
      sending.current = false;
      if (!signal.aborted) {
        setBusy("");
        setIssue(pushIssue());
      }
    }
  }

  const feedback = failed ? (
    <p role="alert">{failed}</p>
  ) : status ? (
    <p role="status">{status}</p>
  ) : null;
  return (
    <>
      {preset && (
        <section className={styles.quick} aria-labelledby={consent + "-title"}>
          <div>
            <h3 id={consent + "-title"}>
              <BellRing size={18} aria-hidden />
              Portfolio alerts
            </h3>
            <div id={consent}>
              <p>
                Get an inbox alert when any USD stock you own rises or falls 5%
                from its previous close. Push covers the first move each trading
                day. Other moves stay in your inbox.
              </p>
              <p>
                {preset.email
                  ? preset.dailyEmailOnly
                    ? "One closing email with stock names and moves. No individual alert emails."
                    : "Your email setting includes individual 5% moves and one closing brief."
                  : "Email is unavailable."}{" "}
                {offerBrowser
                  ? "Allow notifications for push on this browser."
                  : (connected && !issue && caps?.web) || otherPush
                    ? "Push goes to connected devices."
                    : "Browser push is unavailable."}
                {preset.preview && " Push previews stay on."}
                {!data?.settings.automatic &&
                  " Also enables automatic checks for saved rules."}
                {!data?.settings.automatic &&
                  preset.digest &&
                  " Resumes the morning briefing."}
                {!data?.settings.automatic &&
                  preset.portfolioDrop > 0 &&
                  " Resumes your portfolio drop alert."}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="button primary"
            disabled={!!busy || !!draft}
            aria-describedby={consent}
            onClick={enablePortfolio}
          >
            {busy === "preset" ? "Enabling…" : "Enable portfolio alerts"}
          </button>
        </section>
      )}
      {feedbackAt === "preset" && feedback && (
        <div className={styles.receipt}>{feedback}</div>
      )}
      <details className={styles.panel}>
        <summary>
          <BellRing size={19} aria-hidden />
          <span>
            <strong>Delivery &amp; schedule</strong>
            <small>
              {data &&
              !devices.length &&
              !data.settings.email &&
              !data.settings.holdingMoves
                ? "Set up or test email and push"
                : label}
            </small>
          </span>
          <ChevronDown size={18} aria-hidden />
        </summary>
        {!data &&
          (!failed ? (
            <p role="status">Loading preferences…</p>
          ) : (
            <button
              type="button"
              className="button"
              onClick={() => {
                setFailed("");
                setReload((n) => n + 1);
              }}
            >
              Retry
            </button>
          ))}
        {data && settings && caps && (
          <div className={styles.grid}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (draft) void update("settings");
              }}
            >
              <fieldset disabled={!!busy}>
                <legend>Alert preferences</legend>
                <label className={styles.switch}>
                  <span>
                    Automatic checks
                    <small>
                      {caps.automatic
                        ? "The server checks for work every 5 minutes, even with AURYN closed. Timing depends on load and price availability."
                        : "Scheduled monitoring is unavailable."}
                      {caps.automatic &&
                        data.settings.automatic &&
                        localTime(data.lastScan) && (
                          <>
                            <br />
                            Last scan started · {localTime(data.lastScan)}
                          </>
                        )}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    disabled={!caps.automatic && !settings.automatic}
                    checked={settings.automatic}
                    onChange={(e) => patch({ automatic: e.target.checked })}
                  />
                </label>
                <label className={styles.switch}>
                  <span>
                    Email alerts
                    <small>
                      {settings.dailyEmailOnly
                        ? "Only the closing email is on. Change this under Schedule and privacy."
                        : caps.email
                          ? settings.email
                            ? data.settings.email
                              ? "Uses your verified account email."
                              : "Save preferences to reveal Test email."
                            : "Enable and save to send a test email."
                          : "Email unavailable. Check that your account email is verified."}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    disabled={!caps.email && !settings.email}
                    checked={settings.email}
                    onChange={(e) => patch({ email: e.target.checked })}
                  />
                </label>
                {(showMoves || showBrief) && (
                  <fieldset className={styles.portfolio}>
                    <legend>Portfolio alerts</legend>
                    {showMoves && (
                      <PortfolioOption
                        title="Holding moves of ±5%"
                        detail={
                          settings.dailyMovePush
                            ? "One inbox alert per direction per USD stock each session. Only the first move sends a push."
                            : "Every USD stock you own vs. its previous close. One alert per direction per US trading day in your inbox and enabled channels."
                        }
                        requirement={
                          automatic ? "" : "Requires automatic checks."
                        }
                        checked={settings.holdingMoves === true}
                        onChange={(holdingMoves) => patch({ holdingMoves })}
                      />
                    )}
                    {showBrief && (
                      <PortfolioOption
                        title="Daily portfolio email"
                        detail={
                          settings.dailyEmailOnly
                            ? "Get stock names and moves after the US close on weekdays with fresh prices. Turning this off also turns off email."
                            : "US stock moves after the market closes, including early closes. Requires fresh prices. Includes tickers and percentages even with push previews off."
                        }
                        requirement={
                          automatic && email
                            ? ""
                            : automatic
                              ? "Requires email alerts."
                              : email
                                ? "Requires automatic checks."
                                : "Requires automatic checks and email."
                        }
                        checked={settings.portfolioBrief === true}
                        onChange={(portfolioBrief) => patch({ portfolioBrief })}
                      />
                    )}
                  </fieldset>
                )}
                <details className={styles.schedule}>
                  <summary>Schedule and privacy</summary>
                  {(settings.dailyEmailOnly ||
                    (caps.portfolioPreset &&
                      settings.email &&
                      settings.portfolioBrief)) && (
                    <PortfolioOption
                      title="Closing email only"
                      detail="Turn off to receive individual alert emails and enabled recaps too. You can always request a test email."
                      requirement=""
                      checked={settings.dailyEmailOnly === true}
                      onChange={(dailyEmailOnly) => patch({ dailyEmailOnly })}
                    />
                  )}
                  {settings.automatic && (
                    <>
                      <label className={styles.switch}>
                        <span>
                          8 AM briefing
                          <small>
                            Summarize the last 24 hours of alert activity.
                          </small>
                        </span>
                        <input
                          type="checkbox"
                          checked={settings.digest}
                          onChange={(e) => patch({ digest: e.target.checked })}
                        />
                      </label>
                      {caps.portfolio !== false && (
                        <label className={styles.threshold}>
                          <span>
                            Portfolio drop · %
                            <small>
                              Requires fresh prices for a full USD equity
                              portfolio. Mixed or incomplete portfolios are
                              skipped. Leave blank to disable.
                            </small>
                          </span>
                          <input
                            type="number"
                            min=".01"
                            max="100"
                            step=".01"
                            placeholder="Off"
                            value={dropText ?? (settings.portfolioDrop || "")}
                            onChange={(e) => {
                              setDropText(e.target.value);
                              patch({ portfolioDrop: Number(e.target.value) });
                            }}
                          />
                        </label>
                      )}
                    </>
                  )}
                  <label className={styles.switch}>
                    <span>Quiet hours</span>
                    <input
                      type="checkbox"
                      checked={settings.quiet}
                      onChange={(e) => patch({ quiet: e.target.checked })}
                    />
                  </label>
                  {settings.quiet && (
                    <div className={styles.hours}>
                      <label>
                        From
                        <input
                          required
                          type="time"
                          value={settings.start}
                          onChange={(e) => patch({ start: e.target.value })}
                        />
                      </label>
                      <label>
                        Until
                        <input
                          required
                          type="time"
                          value={settings.end}
                          onChange={(e) => patch({ end: e.target.value })}
                        />
                      </label>
                    </div>
                  )}
                  {(settings.quiet || settings.automatic) && (
                    <label>
                      Time zone
                      <select
                        value={settings.zone}
                        onChange={(e) => patch({ zone: e.target.value })}
                      >
                        {zoneNames(settings.zone).map((zone) => (
                          <option key={zone} value={zone}>
                            {(zone === settings.zone && zone.length > 18
                              ? zone.slice(zone.lastIndexOf("/") + 1)
                              : zone
                            ).replaceAll("_", " ")}
                          </option>
                        ))}
                      </select>
                      {settings.zone.length > 18 && (
                        <small style={{ overflowWrap: "anywhere" }}>
                          {settings.zone.replaceAll("_", " ")}
                        </small>
                      )}
                    </label>
                  )}
                  <label className={styles.switch}>
                    <span>
                      Show push previews
                      <small>
                        Allow alert details on the lock screen of connected
                        devices.
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.preview}
                      onChange={(e) => patch({ preview: e.target.checked })}
                    />
                  </label>
                </details>
                <div className={styles.actions}>
                  {draft && (
                    <button type="submit" className="button primary">
                      {busy === "settings" ? "Saving…" : "Save preferences"}
                    </button>
                  )}
                  {draft ? (
                    <button
                      type="button"
                      className="button"
                      onClick={clearDraft}
                    >
                      Cancel
                    </button>
                  ) : (
                    data.settings.email &&
                    caps.email && (
                      <button
                        type="button"
                        className="button"
                        onClick={() => update("test", "email")}
                      >
                        <Mail size={15} aria-hidden />{" "}
                        {busy === "test" && feedbackAt === "settings"
                          ? "Queuing…"
                          : "Test email"}
                      </button>
                    )
                  )}
                </div>
                <LastTest
                  receipt={data.recentTests?.find((t) => t.channel === "email")}
                />
                {feedbackAt === "settings" && feedback}
              </fieldset>
            </form>
            <fieldset disabled={!!busy || !!draft}>
              <legend>Push notifications</legend>
              {feedbackAt === "devices" && feedback}
              {draft && (
                <p>Save or cancel changes before connecting a device.</p>
              )}
              {!caps.web || !caps.vapid ? (
                <p>Browser push is unavailable.</p>
              ) : issue ? (
                <p>{issue}</p>
              ) : (
                !connected && (
                  <div className={styles.connect}>
                    <p>
                      Receive alerts on this device. You can remove it at any
                      time.
                    </p>
                    <button
                      type="button"
                      className="button"
                      onClick={() => update("register")}
                    >
                      <Smartphone size={16} aria-hidden />
                      {busy === "register"
                        ? "Connecting…"
                        : "Enable on this device"}
                    </button>
                  </div>
                )
              )}
              {devices.map(({ id, platform }, i) => {
                const name =
                  platform === "web" && id === local
                    ? "This browser"
                    : (platform === "ios" ? "Apple device " : "Web browser ") +
                      (i + 1);
                return (
                  <div key={id} className={styles.device}>
                    <span>
                      {name}
                      {!caps[platform] && <small>Delivery unavailable</small>}
                      <LastTest
                        receipt={data.recentTests?.find(
                          (t) => t.channel === platform && t.deviceId === id,
                        )}
                      />
                    </span>
                    <div className={styles.actions}>
                      {caps[platform] && !(id === local && issue) && (
                        <button
                          className="button"
                          type="button"
                          aria-label={"Send test to " + name}
                          onClick={() => update("test", platform, id)}
                        >
                          Test
                        </button>
                      )}
                      <button
                        className="button"
                        type="button"
                        aria-label={"Remove " + name}
                        onClick={() => update("remove", platform, id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </fieldset>
          </div>
        )}
        {!data && feedback}
      </details>
    </>
  );
}
