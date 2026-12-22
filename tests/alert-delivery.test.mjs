// No external calls. Every provider boundary is replaced, even in prod CI.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import webpush from "web-push";
import { generateKeyPairSync, randomBytes, verify } from "node:crypto";
import http2 from "node:http2";
import {
  deliveryCapabilities,
  validAppleToken,
  validWebSubscription,
  deliverAlert,
} from "../lib/alert-delivery.ts";

function pair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const { x, y, d } = privateKey.export({ format: "jwk" });
  const raw = Buffer.concat([
    Buffer.of(4),
    Buffer.from(x, "base64url"),
    Buffer.from(y, "base64url"),
  ]);
  return { publicKey, privateKey, key: raw.toString("base64url"), d };
}
const device = pair(),
  vapid = pair(),
  signer = pair();
const endpoint = "https://web.push.apple.com/XxYz";
const subscription = {
  endpoint,
  keys: { p256dh: device.key, auth: randomBytes(16).toString("base64url") },
};
const mail = {
  channel: "email",
  email: "fake@example.invalid",
  verified: true,
};
const browser = { channel: "web", subscription };
const ios = { channel: "ios", token: "ab".repeat(32), environment: "sandbox" };
const message = {
  id: "event-xxxxxxxx",
  title: "EXAMPLE dropped 10%",
  body: "Example movement",
};
const disabled = { ios: false, web: false, vapid: "", email: false };

test("validate device data and block arbitrary destinations before delivery", () => {
  assert.ok(validAppleToken(ios.token));
  assert.ok(validAppleToken("ab".repeat(40)));
  for (const token of ["", "x".repeat(64), "ab/..", "ab".repeat(600)])
    assert.equal(validAppleToken(token), false);
  for (const accepted of [
    endpoint,
    "https://fcm.googleapis.com/fcm/send/abcde",
    "https://updates.push.services.mozilla.com/wpush/v2/foobar",
    "https://wns2-bn2p.notify.windows.com/w/?token=sample",
  ]) {
    assert.ok(validWebSubscription({ ...subscription, endpoint: accepted }));
  }
  for (const rejected of [
    "http://web.push.apple.com/xxx",
    "https://localhost/x",
    "https://10.0.0.1/x",
    "https://web.push.apple.com@example.invalid/x",
    "https://example.invalid@web.push.apple.com/x",
    "https://web.push.apple.com:7000/x",
    "https://web.push.apple.com.evil.invalid/x",
    "https://web.push.apple.com/x#fragment",
    "https://fcm.googleapis.com/other/x",
    "https://example-notify.windows.com/abc",
    "https://web.push.apple.com/../x",
  ]) {
    assert.equal(
      validWebSubscription({ ...subscription, endpoint: rejected }),
      false,
    );
  }
  for (const bad of [
    null,
    undefined,
    {},
    { endpoint, keys: { p256dh: "", auth: "" } },
    {
      endpoint,
      keys: {
        ...subscription.keys,
        p256dh: Buffer.alloc(65).toString("base64url"),
      },
    },
  ])
    assert.equal(validWebSubscription(bad), false);
});

test("production-only dispatcher, simulated web push, APNs and transactional email", async (t) => {
  const old = { ...process.env };
  t.after(() => {
    process.env = old;
  });
  const builder = t.mock.method(webpush, "generateRequestDetails");
  const lastPush = () => JSON.parse(builder.mock.calls.at(-1).arguments[1]);
  const http = [],
    push = [];
  let status = 200,
    reason = "";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    http.push({ url, options });
    return new Response(null, { status });
  });
  t.mock.method(http2, "connect", (host) => {
    const session = new EventEmitter();
    session.unref = session.setTimeout = () => {};
    session.request = (headers) => {
      const stream = new EventEmitter();
      stream.setEncoding = () => {};
      stream.end = (raw) => {
        push.push({ host, headers, json: JSON.parse(raw) });
        stream.emit("response", { ":status": status });
        if (reason) stream.emit("data", JSON.stringify({ reason }));
        stream.emit("end");
        stream.emit("close");
      };
      return stream;
    };
    return session;
  });
  Object.assign(process.env, {
    VERCEL_ENV: "preview",
    AURYN_VAPID_SUBJECT: "mailto:sender@example.invalid",
    AURYN_VAPID_PUBLIC_KEY: vapid.key,
    AURYN_VAPID_PRIVATE_KEY: vapid.d,
    AURYN_APNS_TEAM_ID: "TEAM000001",
    AURYN_APNS_KEY_ID: "ABCD123456",
    AURYN_APNS_PRIVATE_KEY: signer.privateKey
      .export({ format: "pem", type: "pkcs8" })
      .replaceAll("\n", "\\n"),
    AURYN_APNS_TOPIC: "com.auryninvest.companion",
    RESEND_API_KEY: "simulated",
    AURYN_ALERT_FROM: "sender@example.invalid",
  });
  assert.deepEqual(deliveryCapabilities(), disabled);
  for (const target of [browser, ios, mail])
    assert.equal(await deliverAlert(target, message), "disabled");
  process.env.VERCEL_ENV = "preview";
  process.env.AURYN_ENVIRONMENT = "staging";
  assert.deepEqual(deliveryCapabilities(), disabled);
  for (const target of [browser, ios, mail])
    assert.equal(await deliverAlert(target, message), "disabled");
  process.env.VERCEL_ENV = "production";
  assert.equal(deliveryCapabilities().ios,true);
  process.env.AURYN_ENVIRONMENT = "production";
  process.env.AURYN_APNS_TOPIC = "com.auryninvest.companion.staging";
  assert.equal(deliveryCapabilities().ios, false);
  process.env.AURYN_APNS_TOPIC = "com.auryninvest.companion";
  assert.deepEqual(deliveryCapabilities(), {
    ios: true,
    web: true,
    email: true,
    vapid: vapid.key,
  });
  process.env.AURYN_VAPID_PRIVATE_KEY = signer.d;
  assert.equal(deliveryCapabilities().web, false);
  process.env.AURYN_VAPID_PRIVATE_KEY = vapid.d;
  assert.equal(
    await deliverAlert({ ...mail, verified: false }, message),
    "failed",
  );
  assert.equal(
    await deliverAlert(
      { ...mail, email: "a@example.invalid,b@example.invalid" },
      message,
    ),
    "failed",
  );
  assert.equal(
    await deliverAlert(
      {
        ...browser,
        subscription: {
          ...subscription,
          endpoint: "https://example.invalid/x",
        },
      },
      message,
    ),
    "invalid",
  );
  assert.equal(
    await deliverAlert({ ...ios, token: "bad" }, message),
    "invalid",
  );
  assert.equal(http.length + push.length, 0);
  assert.equal(await deliverAlert(mail, message), "sent");
  const payload = JSON.parse(http[0].options.body);
  assert.deepEqual(payload.to, [mail.email]);
  assert.match(payload.text, /https:\/\/www\.auryninvest\.com\/alerts/);
  assert.equal(http[0].options.redirect, "manual");
  status = 429;
  assert.equal(await deliverAlert(mail, message), "retry");
  assert.equal(
    http[0].options.headers["Idempotency-Key"],
    http[1].options.headers["Idempotency-Key"],
  );
  status = 200;
  assert.equal(await deliverAlert(mail, { ...message, test: true }), "sent");
  assert.ok(!http.at(-1).options.body.includes("EXAMPLE"));
  assert.equal(await deliverAlert(browser, message), "sent");
  assert.ok(!JSON.stringify(lastPush()).includes("EXAMPLE"));
  assert.equal(
    http.at(-1).options.headers.get("Content-Encoding"),
    "aes128gcm",
  );
  assert.match(http.at(-1).options.headers.get("Authorization"), /^vapid /);
  assert.equal(http.at(-1).options.redirect, "manual");
  assert.equal(http.at(-1).url, endpoint);
  assert.ok(!Buffer.from(http.at(-1).options.body).includes(lastPush().body));
  assert.equal(
    await deliverAlert(browser, { ...message, preview: true }),
    "sent",
  );
  assert.equal(lastPush().title, message.title);
  status = 302;
  assert.equal(await deliverAlert(browser, message), "failed");
  status = 410;
  assert.equal(await deliverAlert(browser, message), "invalid");
  status = 200;
  assert.equal(await deliverAlert(ios, message), "sent");
  assert.equal(push[0].host, "https://api.sandbox.push.apple.com");
  assert.equal(push[0].json.auryn, "alerts");
  assert.ok(!JSON.stringify(push[0].json).includes("EXAMPLE"));
  const headers = push[0].headers;
  assert.equal(headers["apns-topic"], "com.auryninvest.companion");
  assert.equal(headers["apns-push-type"], "alert");
  assert.equal(headers["apns-collapse-id"].length, 64);
  const [h, p, s] = headers.authorization.slice(7).split(".");
  assert.equal(JSON.parse(Buffer.from(h, "base64url")).alg, "ES256");
  assert.equal(JSON.parse(Buffer.from(p, "base64url")).iss, "TEAM000001");
  assert.ok(
    verify(
      "sha256",
      Buffer.from(h + "." + p),
      { key: signer.publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(s, "base64url"),
    ),
  );
  assert.equal(
    await deliverAlert(
      { ...ios, environment: "production" },
      { ...message, preview: true },
    ),
    "sent",
  );
  assert.equal(push[1].host, "https://api.push.apple.com");
  assert.equal(push[1].json.aps.alert.body, message.body);
  assert.equal(push[1].headers.authorization, headers.authorization);
  // The iOS foreground delegate accepts this fixed, nonfinancial receipt.
  assert.equal(
    await deliverAlert(ios, { ...message, preview: true, test: true }),
    "sent",
  );
  assert.deepEqual(push[2].json, {
    aps: {
      alert: {
        title: "Test notification",
        body: "AURYN notifications are working.",
      },
      sound: "default",
    },
    auryn: "alerts",
  });
  for (const environment of ["sandbox","production"]) {
    assert.equal(await deliverAlert({...ios, environment, app:"staging"}, message), "sent");
    assert.equal(push.at(-1).headers["apns-topic"], "com.auryninvest.companion.staging");
    assert.equal(push.at(-1).host, environment === "sandbox" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  }
  assert.equal(await deliverAlert({...ios,app:"foreign"},message),"invalid");
  status = 410;
  reason = "Unregistered";
  assert.equal(await deliverAlert(ios, message), "invalid");
  status = 403;
  reason = "ExpiredProviderToken";
  assert.equal(await deliverAlert(ios, message), "retry");
  status = 400;
  reason = "BadDeviceToken";
  assert.equal(await deliverAlert(ios, message), "invalid");
  status = 400;
  reason = "BadTopic";
  assert.equal(await deliverAlert(ios, message), "failed");
  status = 503;
  reason = "ServiceUnavailable";
  assert.equal(await deliverAlert(ios, message), "retry");
  status = 200;
  const original = process.env.AURYN_APNS_PRIVATE_KEY;
  process.env.AURYN_APNS_PRIVATE_KEY = Buffer.from(original.replaceAll("\\n","\n")).toString("base64");
  assert.equal(deliveryCapabilities().ios,true);
  for (const pem of [original.replaceAll("\\n"," "),original.replaceAll("\\n","\\\\n"),original.replace(/-----[^-]+-----/g,"").replaceAll("\\n","")]) {
    process.env.AURYN_APNS_PRIVATE_KEY = pem;
    assert.equal(deliveryCapabilities().ios,true);
  }
  process.env.AURYN_APNS_PRIVATE_KEY = "invalid";
  assert.equal(deliveryCapabilities().ios,false);
  process.env.AURYN_APNS_PRIVATE_KEY = original;
  Object.assign(process.env,{VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"preprod",AURYN_ENVIRONMENT:"staging-live"});
  assert.equal(deliveryCapabilities().ios,false);
  assert.equal(await deliverAlert({...ios,app:"staging"},message),"disabled");
});

test("live iOS registrations store only the server-selected app variant", async () => {
  const {readFileSync} = await import("node:fs");
  const {default:ts} = await import("typescript");
  const {createRequire} = await import("node:module");
  const native = createRequire(import.meta.url);
  const js = ts.transpileModule(readFileSync(new URL("../app/api/notifications/route.ts",import.meta.url),"utf8"),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const registrations = [];
  const db = {
    rpc: async (op,body) => {assert.equal(op,"auryn_attach_device");registrations.push(body.p_target);return {data:true}},
    from() {return this}, select(){return this}, eq(){return this}, order(){return {data:[]}}, maybeSingle(){return {data:null}}
  };
  const modules = {
    "@/lib/server":{account:async()=>({user:{id:"owner"}}),privateJson:v=>v,limit:async()=>{},failure:e=>{throw e},HttpError:Error},
    "@/lib/access-server":{accessDb:()=>db,requestAccess:async()=>({admitted:true,features:{advanced:true}})},
    "@/lib/alert-delivery":{deliveryCapabilities:()=>({ios:true}),validAppleToken},
    "@/lib/notification-account":{alertDb:db=>db,online:()=>true,verifiedMailbox:()=>null},
    "@/lib/notification-settings":{defaults:{},parseSettings:()=>null,validId:()=>true}
  };
  const api = {};
  new Function("exports","require",js)(api,k=>modules[k]??native(k));
  for(const op of ["register","register-staging-ios"]) {
    await api.POST({json:async()=>({...ios,op,id:"device",platform:"ios",app:"untrusted",topic:"foreign"})});
  }
  assert.deepEqual(registrations,[ios,{...ios,app:"staging"}]);
});

test("live preview forwards authenticated requests only to shared service",async t=>{
 const old={...process.env},fetch0=globalThis.fetch;
 t.after(()=>{process.env=old;globalThis.fetch=fetch0});
 Object.assign(process.env,{VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"preprod",AURYN_ENVIRONMENT:"staging-live"});
 const {readFileSync}=await import("node:fs");
 const {default:ts}=await import("typescript");
 const js=ts.transpileModule(readFileSync(new URL("../app/api/notifications/route.ts",import.meta.url),"utf8"),
   {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const api={};
 new Function("exports","require",js)(api,k=>k==="@/lib/server"?{HttpError:Error,failure:e=>{throw e}}:{});
 let calls=0;
 globalThis.fetch=async(url,init)=>{
   calls++;
   assert.equal(url,"https://www.auryninvest.com/api/notifications");
   assert.equal(init.headers.authorization,"Bearer test.token");
   assert.equal(init.headers.cookie,undefined);
   assert.equal(init.redirect,"error");
   if(init.method==="POST")assert.equal(JSON.parse(init.body).op,"register-staging-ios");
   return Response.json({ok:true});
 };
 const url="https://staging.auryninvest.com/api/notifications";
 await assert.rejects(api.GET(new Request(url)),/Sign in/);
 for(const method of ["GET","POST"]){
   const res=await api[method](new Request(url,{method,headers:{authorization:"Bearer test.token",cookie:"never=forward"},body:method==="POST"?'{"op":"register-staging-ios"}':undefined}));
   assert.equal(res.headers.get("cache-control"),"private, no-store");
   assert.equal((await res.json()).ok,true);
 }
 assert.equal(calls,2);
});
