// Node server only. Only the authenticated dispatcher may call these adapters.
// An accepted request does not mean the user saw a notification.
import http2 from "node:http2";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from "node:crypto";

export type WebSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};
export type AlertTarget =
  | { channel: "email"; email: string; verified: boolean }
  | { channel: "ios"; token: string; environment: "sandbox" | "production" }
  | { channel: "web"; subscription: WebSubscription };
export type AlertMessage = {
  id: string;
  title: string;
  body: string;
  preview?: boolean;
  test?: boolean;
};
export type DeliveryResult =
  | "sent"
  | "retry"
  | "invalid"
  | "failed"
  | "disabled";

const lifespan = 300;
const timeout = 4500;
const settingsURL = "https://www.auryninvest.com/alerts";
const isProduction = () =>
  typeof window === "undefined" && process.env.VERCEL_ENV === "production";
const mailbox = (value: string) =>
  value.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);

export function validAppleToken(value: unknown): value is string {
  return (
    typeof value === "string" && /^(?:[a-fA-F0-9]{2}){16,256}$/.test(value)
  );
}

function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\#]/.test(value))
    return false;
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      u.href !== value ||
      u.pathname === "/"
    )
      return false;
    switch (u.hostname) {
      case "web.push.apple.com":
        return true;
      case "fcm.googleapis.com":
        return /^\/(fcm\/send|wp)\//.test(u.pathname);
      case "updates.push.services.mozilla.com":
        return u.pathname.startsWith("/wpush/");
      default:
        return /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname);
    }
  } catch {
    return false;
  }
}

function bytes(value: unknown, size: number): value is string {
  if (
    typeof value !== "string" ||
    value.length > 100 ||
    !/^[a-zA-Z0-9_-]+$/.test(value)
  )
    return false;
  const key = Buffer.from(value, "base64url");
  return key.length === size && key.toString("base64url") === value;
}

function publicPoint(p256dh: string) {
  const point = Buffer.from(p256dh, "base64url");
  if (point[0] !== 4) throw Error("Invalid public point.");
  const x = point.subarray(1, 33).toString("base64url");
  const y = point.subarray(33).toString("base64url");
  return { kty: "EC", crv: "P-256", x, y };
}

export function validWebSubscription(value: unknown): value is WebSubscription {
  const sub = value as Partial<WebSubscription> | null;
  if (
    !validEndpoint(sub?.endpoint) ||
    !bytes(sub?.keys?.auth, 16) ||
    !bytes(sub.keys.p256dh, 65)
  )
    return false;
  try {
    createPublicKey({ key: publicPoint(sub.keys.p256dh), format: "jwk" });
    return true;
  } catch {
    return false;
  }
}

function webConfig() {
  const subject = process.env.AURYN_VAPID_SUBJECT || "";
  const publicKey = process.env.AURYN_VAPID_PUBLIC_KEY;
  const privateKey = process.env.AURYN_VAPID_PRIVATE_KEY;
  if (
    !subject.startsWith("mailto:") ||
    !mailbox(subject.slice(7)) ||
    !bytes(publicKey, 65) ||
    !bytes(privateKey, 32)
  )
    return null;
  try {
    const jwk = publicPoint(publicKey);
    const key = createPrivateKey({
      key: { ...jwk, d: privateKey },
      format: "jwk",
    });
    const point = createPublicKey(key).export({ format: "jwk" });
    if (point.x !== jwk.x || point.y !== jwk.y) return null;
    return { subject, publicKey, privateKey };
  } catch {
    return null;
  }
}

function appleConfig() {
  const team = process.env.AURYN_APNS_TEAM_ID;
  const kid = process.env.AURYN_APNS_KEY_ID;
  const topic = process.env.AURYN_APNS_TOPIC || "com.auryninvest.companion";
  const pem = process.env.AURYN_APNS_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (
    !team ||
    !kid ||
    !pem ||
    !/^[A-Z0-9]{10}$/.test(team) ||
    !/^[A-Z0-9]{10}$/.test(kid) ||
    !/^[A-Za-z0-9.-]{1,255}$/.test(topic)
  )
    return null;
  try {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return null;
    return { team, kid, topic, key };
  } catch {
    return null;
  }
}
function emailConfig() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.AURYN_ALERT_FROM || process.env.AURYN_SUPPORT_FROM;
  return key && from && !/[\r\n]/.test(from) ? { key, from } : null;
}
export function deliveryCapabilities() {
  const enabled = isProduction();
  const vapid = enabled && webConfig();
  return {
    email: enabled && !!emailConfig(),
    ios: enabled && !!appleConfig(),
    web: !!vapid,
    vapid: vapid ? vapid.publicKey : "",
  };
}

function clip(text: string, length: number) {
  return [...text.replace(/\s+/g, " ").trim()].slice(0, length).join("");
}
function outcome(status: number): DeliveryResult {
  if (status >= 200 && status < 300) return "sent";
  return status >= 500 || status === 429 || status === 408 ? "retry" : "failed";
}

async function mail(
  target: Extract<AlertTarget, { channel: "email" }>,
  title: string,
  body: string,
  id: string,
): Promise<DeliveryResult> {
  const config = emailConfig();
  if (!config) return "disabled";
  if (target.verified !== true || !mailbox(target.email)) return "failed";
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + config.key,
      "Content-Type": "application/json",
      "Idempotency-Key": "auryn-alert-" + id,
    },
    body: JSON.stringify({
      from: config.from,
      to: [target.email],
      subject: "AURYN · " + title,
      text: [
        title,
        body,
        "Manage your alerts or turn off email updates at " + settingsURL,
      ].join("\n\n"),
    }),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  if (result.status === 409) return "retry";
  return outcome(result.status);
}

async function web(
  sub: WebSubscription,
  title: string,
  body: string,
  tag: string,
): Promise<DeliveryResult> {
  const vapidDetails = webConfig();
  if (!vapidDetails) return "disabled";
  if (!validWebSubscription(sub)) return "invalid";
  const { default: push } = await import("web-push");
  const {
    endpoint,
    headers,
    body: encrypted,
  } = push.generateRequestDetails(sub, JSON.stringify({ title, body, tag }), {
    TTL: lifespan,
    contentEncoding: "aes128gcm",
    vapidDetails,
  });
  if (!validEndpoint(endpoint) || endpoint !== sub.endpoint) return "invalid";
  const h = new Headers();
  for (const [name, value] of Object.entries(headers))
    h.set(name, String(value));
  const result = await fetch(endpoint, {
    method: "POST",
    body: new Uint8Array(encrypted),
    headers: h,
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  if (result.status === 410 || result.status === 404) return "invalid";
  return outcome(result.status);
}

// APNs expects token reuse for 20–60 minutes. Keep separate HTTP/2 connections
// for the development and production environments across a warm worker.
let cached:
  | { team: string; kid: string; issued: number; jwt: string }
  | undefined;
function appleJWT(
  config: NonNullable<ReturnType<typeof appleConfig>>,
  now: number,
) {
  const { team, kid, key } = config;
  if (
    cached &&
    cached.team === team &&
    cached.kid === kid &&
    now >= cached.issued &&
    now - cached.issued < 2700
  )
    return cached.jwt;
  const encode = (x: object) =>
    Buffer.from(JSON.stringify(x)).toString("base64url");
  const input =
    encode({ alg: "ES256", kid }) + "." + encode({ iss: team, iat: now });
  const signature = sign("sha256", Buffer.from(input), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  const jwt = input + "." + signature.toString("base64url");
  cached = { team, kid, issued: now, jwt };
  return jwt;
}
const sessions = new Map<string, http2.ClientHttp2Session>();
function connection(host: string) {
  const prior = sessions.get(host);
  if (prior && !prior.closed && !prior.destroyed) return prior;
  const session = http2.connect(host);
  sessions.set(host, session);
  const forget = () => {
    if (sessions.get(host) === session) sessions.delete(host);
  };
  session.once("close", forget);
  session.once("goaway", forget);
  session.on("error", () => {
    forget();
    session.destroy();
  });
  session.setTimeout(30_000, () => session.close());
  session.unref();
  return session;
}
function apple(
  target: Extract<AlertTarget, { channel: "ios" }>,
  title: string,
  body: string,
  id: string,
): Promise<DeliveryResult> {
  const config = appleConfig();
  if (!config) return Promise.resolve("disabled");
  if (
    !validAppleToken(target.token) ||
    !["sandbox", "production"].includes(target.environment)
  )
    return Promise.resolve("invalid");
  const host =
    target.environment === "sandbox"
      ? "https://api.sandbox.push.apple.com"
      : "https://api.push.apple.com";
  const now = Math.floor(Date.now() / 1000);
  const jwt = appleJWT(config, now);
  return new Promise<DeliveryResult>((resolve) => {
    const stream = connection(host).request({
      ":method": "POST",
      ":path": "/3/device/" + target.token,
      authorization: "bearer " + jwt,
      "apns-topic": config.topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(now + lifespan),
      "apns-collapse-id": id,
    });
    const timer = setTimeout(() => {
      stream.destroy();
      resolve("retry");
    }, timeout);
    let status = 0,
      detail = "";
    stream.setEncoding("utf8");
    stream.on("response", (headers) => {
      status = Number(headers[":status"]);
    });
    stream.on("data", (chunk) => {
      if (detail.length < 1024) detail += chunk;
    });
    stream.on("error", () => {
      clearTimeout(timer);
      resolve("retry");
    });
    stream.on("close", () => {
      clearTimeout(timer);
      resolve("retry");
    });
    stream.on("end", () => {
      clearTimeout(timer);
      let reason = "";
      try {
        reason = JSON.parse(detail || "{}").reason;
      } catch {
        /* No payload on success. */
      }
      if (reason === "ExpiredProviderToken") {
        if (cached?.jwt === jwt) cached = undefined;
        resolve("retry");
      } else if (
        status === 410 ||
        reason === "BadDeviceToken" ||
        reason === "DeviceTokenNotForTopic"
      ) {
        resolve("invalid");
      } else resolve(status ? outcome(status) : "retry");
    });
    stream.end(
      JSON.stringify({
        aps: { alert: { title, body }, sound: "default" },
        auryn: "alerts",
      }),
    );
  });
}

export async function deliverAlert(
  target: AlertTarget,
  message: AlertMessage,
): Promise<DeliveryResult> {
  if (!isProduction()) return "disabled";
  if (!message.id) return "failed";
  const id = createHash("sha256").update(message.id).digest("hex");
  const title = message.test
    ? "Test notification"
    : clip(message.title, 100) || "New activity";
  const body = message.test
    ? "AURYN notifications are working."
    : message.body.trim();
  try {
    if (target.channel === "email")
      return await mail(target, title, body.slice(0, 5000), id);
    const visible = message.preview === true || message.test === true;
    const heading = visible ? title : "AURYN";
    const detail = visible
      ? clip(body, 220)
      : "Open AURYN to view your latest alert.";
    if (target.channel === "web")
      return await web(target.subscription, heading, detail, id);
    if (target.channel === "ios")
      return await apple(target, heading, detail, id);
    return "failed";
  } catch {
    // Never propagate tokens, keys, endpoint URLs or recipient details.
    return "retry";
  }
}
