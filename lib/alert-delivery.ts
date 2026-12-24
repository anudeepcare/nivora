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
  | {
      channel: "ios";
      app?: "staging";
      token: string;
      environment: "sandbox" | "production";
    }
  | { channel: "web"; subscription: WebSubscription };
export type AlertMessage = {
  id: string;
  title: string;
  body: string;
  preview?: boolean;
  test?: boolean;
  diagnostics?: { automatic: boolean; close: boolean; phones: number | null };
};
export type DeliveryResult =
  | "sent"
  | "retry"
  | "invalid"
  | "failed"
  | "disabled";

const lifespan = 300;
const timeout = 4500;
const site = () => "https://www.auryninvest.com";
// Use the same Vercel deployment boundary as the shared production scheduler.
// Both app variants register here. Preview deployments never send directly.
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

let logged = false;
function appleSigningKey(input: string | undefined) {
  if (!input || input.length > 8192) return null;
  const normalize = (value: string) =>
    value
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/\\+[rn]/g, "\n")
      .trim();
  let value = normalize(input);
  if (/^[A-Za-z0-9+/=\s_-]+$/.test(value) && !value.includes("BEGIN")) {
    const decoded = Buffer.from(value, "base64").toString("utf8");
    if (decoded.includes("-----BEGIN PRIVATE KEY-----"))
      value = normalize(decoded);
  }
  const wrapped =
    /^-----BEGIN PRIVATE KEY-----([\s\S]+)-----END PRIVATE KEY-----$/.exec(
      value,
    );
  const body = (wrapped?.[1] ?? value).replace(/\s+/g, "");
  if (!/^[a-zA-Z0-9+/_-]+={0,2}$/.test(body)) return null;
  try {
    const key = createPrivateKey({
      key: Buffer.from(body, "base64"),
      format: "der",
      type: "pkcs8",
    });
    return key.asymmetricKeyType === "ec" &&
      key.asymmetricKeyDetails?.namedCurve === "prime256v1"
      ? key
      : null;
  } catch {
    return null;
  }
}
function appleConfig() {
  const team = process.env.AURYN_APNS_TEAM_ID?.trim();
  const kid = process.env.AURYN_APNS_KEY_ID?.trim();
  const topic =
    process.env.AURYN_APNS_TOPIC?.trim() || "com.auryninvest.companion";
  const key = appleSigningKey(process.env.AURYN_APNS_PRIVATE_KEY);
  if (
    !team ||
    !kid ||
    !key ||
    !/^[A-Z0-9]{10}$/.test(team) ||
    !/^[A-Z0-9]{10}$/.test(kid) ||
    topic !== "com.auryninvest.companion"
  )
    return null;
  return { team, kid, topic, key };
}
function emailConfig() {
  const key = process.env.RESEND_API_KEY;
  const from = (
    process.env.AURYN_ALERT_FROM || process.env.AURYN_SUPPORT_FROM
  )?.trim();
  return key && from && !/[\r\n]/.test(from) ? { key, from } : null;
}
export function deliveryCapabilities() {
  const enabled = isProduction();
  const vapid = enabled && webConfig();
  const ios = enabled && !!appleConfig();
  const email = enabled && !!emailConfig();
  if (!logged && process.env.VERCEL_ENV === "production") {
    logged = true;
    console.info("Notification adapters", {
      enabled,
      ios,
      email,
      teamFormat: /^[A-Z0-9]{10}$/.test(
        process.env.AURYN_APNS_TEAM_ID?.trim() ?? "",
      ),
      keyIdFormat: /^[A-Z0-9]{10}$/.test(
        process.env.AURYN_APNS_KEY_ID?.trim() ?? "",
      ),
      keyPresent: !!process.env.AURYN_APNS_PRIVATE_KEY,
      topicValid:
        !process.env.AURYN_APNS_TOPIC ||
        process.env.AURYN_APNS_TOPIC.trim() === "com.auryninvest.companion",
    });
  }
  return {
    email,
    ios,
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

function escapeEmail(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// The queue stores final plain text, shared with the signed-in inbox. Enhance
// only the exact insights format. Unknown versions keep all their original
// content, including any new coverage limits, in the plain layout below.
const insightsCopy = new RegExp(
  [
    /^(?<stamp>\d{4}-\d\d-\d\d near close · USD stocks vs\. previous close\.) /,
    /(?:Weighted stock move (?<move>[+-]?\d+\.\d\d%) on current quantities\.|(?<partial>Partial coverage of your holdings\. \d+ of \d+ eligible USD stocks observed\. Overall move unavailable\.)) /,
    /(?<up>\d+) up, (?<down>\d+) down, (?<flat>\d+) flat\. /,
    /(?:Top gainer (?<gainer>[A-Z0-9.-]{1,20}) (?<gain>\+\d+\.\d\d%)\. )?/,
    /(?:Top loser (?<loser>[A-Z0-9.-]{1,20}) (?<loss>-\d+\.\d\d%)\. )?/,
    /(?<note>Quotes may be delayed\. Excludes cash, borrowing and other assets\.)$/,
  ]
    .map((part) => part.source)
    .join(""),
);

function dailyInsights(body: string) {
  const data = insightsCopy.exec(body)?.groups;
  if (!data) return null;
  const ink = (amount: string) =>
    amount.startsWith("-")
      ? 'class="loss" style="color:#ad2548;'
      : amount.startsWith("+")
        ? 'class="gain" style="color:#006f60;'
        : 'class="ink" style="color:#182139;';
  const movement = data.move
    ? `<p style="margin:0 0 4px">Weighted stock move</p>
       <p ${ink(data.move)}margin:0;font-weight:600;font-size:36px;line-height:44px;letter-spacing:-1px">${escapeEmail(data.move)}</p>
       <p class="muted" style="margin:0;color:#505a73;font-size:15px">on current quantities.</p>`
    : `<p style="margin:0">${escapeEmail(data.partial)}</p>`;
  const count = (label: string, value: string) =>
    `<td width="33%" align="center" style="padding:12px 0;font-size:14px;line-height:22px">
       <strong style="font-size:21px">${escapeEmail(value)}</strong><br>${escapeEmail(label)}
     </td>`;
  const mover = (label: string, symbol?: string, value?: string) =>
    !symbol || !value
      ? ""
      : `<tr><th scope="row" align="left" style="padding:7px 8px 7px 0;font-weight:400">
        <span class="muted" style="color:#505a73;font-size:14px">${escapeEmail(label)}</span>
        <strong style="display:inline-block">${escapeEmail(symbol)}</strong></th>
       <td align="right" ${ink(value)}padding:7px 0;font-weight:600">${escapeEmail(value)}</td></tr>`;
  const rows =
    mover("Top gainer", data.gainer, data.gain) +
    mover("Top loser", data.loser, data.loss);
  return `<p class="muted" style="margin:0 0 20px;color:#505a73;font-size:14px;line-height:21px">${escapeEmail(data.stamp)}</p>
    ${movement}
    <table role="presentation" class="counts" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0 12px;background:#f0f3fc;border-radius:12px">
      <tr>${count("Up", data.up)}${count("Down", data.down)}${count("Flat", data.flat)}</tr>
    </table>
    ${rows ? `<table aria-label="Largest stock moves" width="100%" cellspacing="0" cellpadding="0" style="font-size:16px;line-height:23px">${rows}</table>` : ""}
    <p class="muted" style="color:#505a73;margin:14px 0 0;font-size:14px;line-height:21px">${escapeEmail(data.note)}</p>`;
}

// All visual elements are part of the message. No external fonts, imagery,
// user-specific URL parameters or client-side tracking are needed.
function alertHTML(title: string, body: string) {
  const [overview, ...lines] = body.split("\n");
  const main =
    title === "Daily portfolio insights" ? dailyInsights(overview) : null;
  const receipt = title === "Your email delivery check";
  const details = receipt
    ? lines.reduce(
        (html, line) =>
          html +
          '<p style="margin:0;padding:12px 0;border-top:1px solid #a6b5ca55;font-size:15px;line-height:22px">' +
          escapeEmail(line) +
          "</p>",
        '<p style="margin:0 0 18px">' + escapeEmail(overview) + "</p>",
      )
    : main
      ? main +
        lines
          .map((line) =>
            line === "Past 24 hours"
              ? '<h2 style="font-size:18px;margin:24px 0 10px">Past 24 hours</h2>'
              : '<p style="font-size:15px;line-height:22px;padding:10px 0;margin:0;border-bottom:1px solid #a6b5ca55">' +
                escapeEmail(line) +
                "</p>",
          )
          .join("")
      : null;
  const settings = escapeEmail(site() + "/alerts");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>AURYN · ${escapeEmail(title)}</title>
  <style>
    @media (prefers-color-scheme:dark) {
      .canvas { background:#080f1c!important }
      .sheet { background:#121d31!important }
      .counts { background:#202e48!important }
      .ink, .sheet { color:#f6f8ff!important }
      .muted { color:#bbc7df!important }
      .gain { color:#67e3c5!important }
      .loss { color:#ff97ac!important }
      .settings { color:#cbbaff!important }
    }
  </style>
</head>
<body class="canvas" style="margin:0;background:#f1f3fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden">Your AURYN update is ready. Sign in to review activity and manage delivery.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center" style="padding:20px 10px">
      <table role="presentation" class="sheet" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;table-layout:fixed;background:#ffffff;color:#182139;border-radius:18px;font-variant-numeric:tabular-nums">
        <tr><td align="left" bgcolor="#182044" style="background:linear-gradient(116deg,#152041,#302b65 65%,#135459);border-radius:18px 18px 0 0;padding:23px 20px 25px;color:#ffffff;overflow-wrap:anywhere;word-break:break-word">
          <div style="font-size:14px;font-weight:600;line-height:20px;letter-spacing:3px"><span aria-hidden="true" style="color:#76ead3;font-size:18px">&#9670;</span> AURYN</div>
          <h1 style="font-size:25px;line-height:32px;letter-spacing:-.4px;margin:16px 0 0;font-weight:600">${escapeEmail(title)}</h1>
        </td></tr>
        <tr><td align="left" style="padding:20px;font-size:16px;line-height:24px;overflow-wrap:anywhere;word-break:break-word">
          ${details ?? `<p style="margin:0">${escapeEmail(body).replace(/\r\n?|\n/g, "<br>")}</p>`}
          <a href="${settings}" style="display:inline-block;margin:24px 0 0;padding:12px 24px;border-radius:12px;background:#5341c6;color:white;text-decoration:none;font-size:16px;line-height:22px;font-weight:600">${receipt ? "Manage alert delivery" : "View alerts"}</a>
          ${lines.length && main ? '<a href="' + site() + '/portfolio" style="margin-left:16px;color:#5483bb">Open portfolio →</a>' : ""}
        </td></tr>
      </table>
      <p class="muted" style="font-size:14px;line-height:21px;margin:18px 12px;color:#505a73">Manage your alerts or turn off email updates in
        <a class="settings" href="${settings}" style="color:#5039b6;text-decoration:underline">Alert settings</a>.</p>
    </td></tr>
  </table>
</body></html>`;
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
      html: alertHTML(title, body),
      text: [
        title,
        body,
        "Manage your alerts or turn off email updates at " +
          (site() + "/alerts"),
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
    (target.app !== undefined && target.app !== "staging") ||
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
      "apns-topic":
        target.app === "staging" ? config.topic + ".staging" : config.topic,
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
    if (target.channel === "email" && message.test) {
      const d = message.diagnostics;
      const lines = [
        "This test reached your inbox. It checks email delivery only.",
      ];
      if (d) {
        lines.push(
          d.automatic
            ? "Automatic checks are on."
            : "Automatic checks are off. Enable them to monitor saved rules.",
        );
        lines.push(
          d.close
            ? "Closing email is on for eligible market days."
            : "Closing email is off. Enable the closing briefing for a daily portfolio summary.",
        );
        if (d.phones === 0)
          lines.push(
            "No Apple device is connected. In the app, open Alerts → Alert delivery → Enable on this device.",
          );
        else if (d.phones != null && d.phones > 0)
          lines.push(
            "Apple device registered. Use Test push on this device to verify delivery.",
          );
        else
          lines.push(
            "Device status unavailable. Check Alert delivery in the app.",
          );
      } else
        lines.push(
          "Check automatic alerts and iPhone push separately in Alert delivery.",
        );
      return await mail(
        target,
        "Your email delivery check",
        lines.join("\n"),
        id,
      );
    }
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
