"use client";
import { BellRing, ChevronDown, Mail, Smartphone } from "lucide-react";
import { useState, useEffect, useId, useRef } from "react";
import { api } from "@/lib/client";
import {
  localDevice,
  installation,
  unlinkBrowser,
  pushIssue,
  subscribeBrowser,
} from "@/lib/alert-browser";
import styles from "./AlertDelivery.module.css";

type Preferences = {
  automatic: boolean;
  email: boolean;
  digest: boolean;
  portfolioDrop: number;
  holdingMoves?: boolean;
  portfolioBrief?: boolean;
  quiet: boolean;
  start: string;
  end: string;
  zone: string;
  preview: boolean;
};
type Device = { id: string; platform: "ios" | "web" };
type Delivery = {
  settings: Preferences;
  capabilities: {
    email: boolean;
    automatic: boolean;
    portfolio?: boolean;
    web: boolean;
    ios: boolean;
    vapid: string;
  };
  devices: Device[];
};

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
  const [feedbackAt, setFeedbackAt] = useState<"settings" | "devices">(
    "settings",
  );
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
          setData(value);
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
  const label = !data
    ? "In-app alerts"
    : [
        data.settings.automatic && caps?.automatic
          ? "Automatic checks"
          : "Manual checks",
        data.settings.email && caps?.email && "Email",
        devices.some((d) => caps?.[d.platform]) && "Push",
      ]
        .filter(Boolean)
        .join(" · ");
  function patch(fields: Partial<Preferences>) {
    setStatus("");
    setFailed("");
    if (!settings) return;
    const next = { ...settings, ...fields };
    // Opting back into a channel must never resume a portfolio email silently.
    if (!next.automatic) {
      // A hidden validation error must never block an opt-out. Cancel any
      // unsaved threshold edit and retain the last accepted value.
      next.portfolioDrop = data?.settings.portfolioDrop ?? 0;
      setDropText(undefined);
    }
    if (caps?.portfolio === false) next.portfolioDrop = 0;
    const canMonitor = next.automatic && caps?.portfolio !== false;
    if (!canMonitor && next.holdingMoves) next.holdingMoves = false;
    if ((!canMonitor || !next.email) && next.portfolioBrief)
      next.portfolioBrief = false;
    setDraft(next);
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
        setStatus(
          "Test queued. Allow a few minutes for the next delivery check.",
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
      setData(value);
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
    <details className={styles.panel}>
      <summary>
        <BellRing size={19} aria-hidden />
        <span>
          <strong>Delivery &amp; schedule</strong>
          <small>
            {data && !devices.length && !data.settings.email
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
                      ? "Monitor saved rules even when AURYN is closed."
                      : "Scheduled monitoring is unavailable."}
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
                    {caps.email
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
                      detail="Each USD stock vs. its previous close. One alert per direction per US trading day, in your inbox and enabled channels."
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
                      detail="US stock insights from 4 PM New York time on weekdays with fresh prices. Includes tickers and percentage changes even with push previews off."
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
                {(settings.quiet ||
                  (settings.digest && settings.automatic)) && (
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
                  <button type="button" className="button" onClick={clearDraft}>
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
              {feedbackAt === "settings" && feedback}
            </fieldset>
          </form>
          <fieldset disabled={!!busy || !!draft}>
            <legend>Push notifications</legend>
            {feedbackAt === "devices" && feedback}
            {draft && <p>Save or cancel changes before connecting a device.</p>}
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
  );
}
