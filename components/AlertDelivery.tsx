"use client";
import { BellRing, ChevronDown, Mail, Smartphone } from "lucide-react";
import { useState, useEffect, useRef } from "react";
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
    if (settings) setDraft({ ...settings, ...fields });
  }

  async function update(
    action: "register" | "settings" | "remove" | "test",
    channel?: "email" | "web" | "ios",
    id?: string,
  ) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || busy || !data) return;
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
        setStatus("Test queued. Delivery depends on the next dispatch.");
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
      if (!signal.aborted) {
        setBusy("");
        setIssue(pushIssue());
      }
    }
  }

  return (
    <details className={styles.panel}>
      <summary>
        <BellRing size={19} aria-hidden />
        <span>
          <strong>Delivery &amp; schedule</strong>
          <small>{label}</small>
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
              void update("settings");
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
                      ? "Send alerts to my verified account email."
                      : "Email delivery is unavailable."}
                  </small>
                </span>
                <input
                  type="checkbox"
                  disabled={!caps.email && !settings.email}
                  checked={settings.email}
                  onChange={(e) => patch({ email: e.target.checked })}
                />
              </label>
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
                  <label className={styles.threshold}>
                    <span>
                      Portfolio drop · %
                      <small>
                        Requires fresh prices for a full USD equity portfolio.
                        Mixed or incomplete portfolios are skipped. Leave blank
                        to disable.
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
              {(settings.quiet || (settings.digest && settings.automatic)) && (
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
                    Allow alert details on the lock screen of connected devices.
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.preview}
                  onChange={(e) => patch({ preview: e.target.checked })}
                />
              </label>
              <div className={styles.actions}>
                <button
                  type="submit"
                  className="button primary"
                  disabled={!draft}
                >
                  {busy === "settings" ? "Saving…" : "Save preferences"}
                </button>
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
                      <Mail size={15} aria-hidden /> Test email
                    </button>
                  )
                )}
              </div>
            </fieldset>
          </form>
          <fieldset disabled={!!busy || !!draft}>
            <legend>Push notifications</legend>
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
      {failed && <p role="alert">{failed}</p>}
      {status && <p role="status">{status}</p>}
    </details>
  );
}
