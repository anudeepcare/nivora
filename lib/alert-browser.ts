import { newRequestId } from "./client-id";

// Keep only an account binding and an opaque installation id here. Subscription
// endpoints and encryption material stay with PushManager.
type Binding = { owner: string; id: string };
const key = "auryn.push.installation.v1";
export function installation(): Binding | null {
  try {
    const x = JSON.parse(localStorage.getItem(key) || "null");
    return typeof x?.owner === "string" && typeof x.id === "string"
      ? { owner: x.owner, id: x.id }
      : null;
  } catch {
    return null;
  }
}
function matches({ owner, id }: Binding) {
  const current = installation();
  return current?.owner === owner && current.id === id;
}
export function pushIssue() {
  if (
    !window.isSecureContext ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return "On iPhone, add AURYN to your Home Screen from Safari, then open it from there. Other devices need a browser with notifications.";
  if (Notification.permission === "denied")
    return "Notifications are blocked. Allow them in your device or browser settings first.";
  return "";
}

export async function unlinkBrowser(binding: Binding) {
  if (!matches(binding)) return;
  const reg = await navigator.serviceWorker?.getRegistration("/");
  const sub = await reg?.pushManager?.getSubscription();
  if (!matches(binding)) return;
  if (sub) await sub.unsubscribe();
  if (matches(binding)) localStorage.removeItem(key);
}
export async function localDevice(owner: string) {
  const binding = installation();
  if (!binding || binding.owner !== owner) return null;
  const reg = await navigator.serviceWorker?.getRegistration("/");
  return (await reg?.pushManager?.getSubscription()) && matches(binding)
    ? binding.id
    : null;
}
export async function subscribeBrowser(
  owner: string,
  vapid: string,
  signal: AbortSignal,
) {
  const issue = pushIssue();
  if (issue) throw Error(issue);
  // iOS must see a real user gesture. Never ask on load or as a result of login.
  if ((await Notification.requestPermission()) !== "granted")
    throw Error("Push was not enabled. You can still check your alerts here.");
  signal.throwIfAborted();
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg?.active || reg.waiting)
    throw Error("Update or reopen AURYN, then try again.");
  const prior = installation();
  const sub = await reg.pushManager.getSubscription();
  signal.throwIfAborted();
  if (prior && prior.owner !== owner)
    throw Error("This device is switching accounts. Reopen AURYN to finish.");
  const b = prior ?? { owner, id: newRequestId() };
  try {
    localStorage.setItem(key, JSON.stringify(b));
  } catch {
    throw Error("Allow site storage to connect this browser.");
  }
  const decoded = atob(vapid.replaceAll("-", "+").replaceAll("_", "/"));
  const applicationServerKey = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
  const existing = sub?.options?.applicationServerKey;
  const reuse =
    prior &&
    existing &&
    existing.byteLength === applicationServerKey.length &&
    new Uint8Array(existing).every(
      (byte, i) => byte === applicationServerKey[i],
    );
  if (sub && !reuse) await sub.unsubscribe();
  signal.throwIfAborted();
  if (!matches(b)) throw Error("The active account changed. Reopen alerts.");
  const s =
    reuse && sub
      ? sub
      : await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
  if (!matches(b) || signal.aborted) {
    if (!reuse && !installation()) await s.unsubscribe();
    throw Error("Reopen alerts for this account.");
  }
  return {
    op: "register",
    platform: "web",
    id: b.id,
    subscription: s.toJSON(),
  };
}
