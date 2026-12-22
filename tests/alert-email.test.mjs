import assert from "node:assert/strict";
import test from "node:test";
import { deliverAlert } from "../lib/alert-delivery.ts";

const address = {
  channel: "email",
  verified: true,
  email: "reader@example.invalid",
};
const brief = {
  id: "private-mail-123",
  title: "Daily portfolio insights",
  preview: false,
};
const stamp = "2026-03-09 near close · USD stocks vs. previous close.";
const note =
  "Quotes may be delayed. Excludes cash, borrowing and other assets.";
const movement = "Weighted stock move -10.00% on current quantities.";
const breadth = "1 up, 1 down, 0 flat.";
const leaders = "Top gainer IREN +20.00%. Top loser APP -20.00%.";
const body = [stamp, movement, breadth, leaders, note].join(" ");

async function render(t, message) {
  // Intercept delivery before selecting the simulated production path.
  const posts = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    posts.push({ url, payload: JSON.parse(options.body) });
    return new Response(null, { status: 200 });
  });
  const old = process.env;
  process.env = {
    VERCEL_ENV: "production",
    AURYN_ENVIRONMENT: "production",
    RESEND_API_KEY: "fake-local-only",
    AURYN_ALERT_FROM: "sender@example.invalid",
  };
  t.after(() => {
    process.env = old;
  });
  assert.equal(await deliverAlert(address, message), "sent");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "https://api.resend.com/emails");
  return posts[0].payload;
}

test("one verified email carries readable daily insights in text and HTML with no remote assets", async (t) => {
  const { subject, text, html, to } = await render(t, { ...brief, body });
  assert.deepEqual(to, [address.email]);
  assert.equal(subject, "AURYN · Daily portfolio insights");
  assert.ok(text.includes(body));
  assert.match(html, /<html lang="en"/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<h1[^>]*>Daily portfolio insights<\/h1>/);
  assert.match(
    html,
    /Weighted stock move[\s\S]*?-10\.00%[\s\S]*?on current quantities/,
  );
  assert.match(html, /Top gainer[\s\S]*?IREN[\s\S]*?\+20\.00%/);
  assert.match(html, /Top loser[\s\S]*?APP[\s\S]*?-20\.00%/);
  assert.ok(html.includes(stamp));
  assert.ok(html.includes(note));
  assert.doesNotMatch(
    html,
    /<img|<script|url\(|src=|example\.invalid|private-mail|fake-local-only/i,
  );
  const settings = "https://www.auryninvest.com/alerts";
  const links = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(links.length && links.every((link) => link === settings));
  assert.ok(text.includes(settings));
});

test("partial daily briefing preserves exclusions, omits unavailable weighted move and absent loser", async (t) => {
  const partial =
    "Partial coverage of your holdings. 2 of 9 eligible USD stocks observed. Overall move unavailable.";
  const summary = [
    stamp,
    partial,
    "1 up, 0 down, 1 flat.",
    "Top gainer BRK.B +5.30%.",
    note,
  ].join(" ");
  const { html, text } = await render(t, { ...brief, body: summary });
  for (const part of [text, html]) {
    assert.ok(part.includes(partial));
    assert.ok(part.includes("BRK.B"));
    assert.ok(part.includes(note));
    assert.doesNotMatch(part, /Weighted stock move|Top loser/);
  }
});

test("unexpected detail formats fall back to escaped copy and cannot add images, links or headers", async (t) => {
  const title = '<b>"A" & B</b>\r\nNext line';
  const detail =
    'O\'Brien <img src=x> & <a href="https://bad.invalid/">link</a>';
  const { html, subject, text } = await render(t, {
    ...brief,
    title,
    body: detail,
  });
  assert.doesNotMatch(subject, /[\r\n]/);
  assert.ok(html.includes("&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;"));
  assert.ok(html.includes("O&#39;Brien &lt;img src=x&gt; &amp;"));
  assert.doesNotMatch(html, /<img|<a href="https:\/\/bad/);
  assert.ok(text.includes(detail));
});

test("test notifications never copy the queued portfolio into either email alternative", async (t) => {
  const payload = await render(t, { ...brief, body, test: true, diagnostics:{automatic:true,close:false,phones:0} });
  assert.doesNotMatch(JSON.stringify(payload), /IREN|APP|private-mail-123/);
  for (const part of [payload.text, payload.html])
    {
      assert.match(part,/email delivery only/);
      assert.match(part,/Closing email is off/);
      assert.match(part,/No Apple device is connected/);
      assert.doesNotMatch(part,/notifications are working/);
    }
});
