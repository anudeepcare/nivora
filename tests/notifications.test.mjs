import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  defaults,
  parseSettings,
  inQuietHours,
  validId,
} from "../lib/notification-settings.ts";
import { verifiedMailbox } from "../lib/notification-account.ts";

test("Explicit opt-in and strict settings prevent accidental enrollments", () => {
  assert.equal(defaults.email, false);
  assert.equal(defaults.automatic, false);
  assert.equal(defaults.preview, false);
  assert.equal(parseSettings({}), null);
  for (const override of [
    { zone: "USA/Nowhere" },
    { quiet: true, start: "07:00" },
    { start: "24:11" },
    { portfolioDrop: 999 },
    { portfolioDrop: NaN },
    { email: "true" },
  ]) {
    assert.equal(parseSettings({ ...defaults, ...override }), null);
  }
  assert.deepEqual(parseSettings({ ...defaults, user_id: "other" }), defaults);
  assert(!validId("x"));
  const u = {
    email: "test@example.invalid",
    id: "sample",
    email_confirmed_at: "2026-01-01",
  };
  assert.equal(verifiedMailbox({ ...u, email_confirmed_at: null }), null);
  assert.notEqual(
    verifiedMailbox(u),
    verifiedMailbox({ ...u, email: "changed@example.invalid" }),
  );
});
test("Quiet windows honor local dates, midnight, DST and boundaries", () => {
  const s = { ...defaults, quiet: true };
  assert.equal(inQuietHours(s, new Date("2026-06-05T03:00Z")), true);
  assert.equal(inQuietHours(s, new Date("2026-06-05T12:00Z")), false);
  assert.equal(inQuietHours(s, new Date("2026-12-05T12:00Z")), true);
  assert.equal(inQuietHours(s, new Date("2026-12-05T13:00Z")), false);
  assert.equal(
    inQuietHours(
      { ...s, start: "12:00", end: "13:00" },
      new Date("2026-06-05T17:25Z"),
    ),
    true,
  );
});
test("Postgres restricts recipients, enforces leases, deduplicates, caps mail and expires one-use tickets", async () => {
  const db = new PGlite();
  try {
    const sql = await readFile(
      new URL(
        "../supabase/migrations/202612200001_alerts_delivery.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const run = (s) => db.exec(s);
    const one = async (q) => Object.values((await db.query(q)).rows[0])[0];
    await run(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create table public.auryn_alert_events(id uuid primary key default gen_random_uuid(),user_id uuid,title text,detail text,event_key text unique);
 grant select,insert on public.auryn_alert_events to authenticated, service_role;
 insert into auth.users values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');`);
    await run(sql);
    await run(sql);
    const a = "'00000000-0000-4000-8000-000000000001'",
      b = "'00000000-0000-4000-8000-000000000002'";
    const attach = (u) =>
      "select public.auryn_attach_device(" +
      u +
      "," +
      a +
      ",'web','token','{}')";
    const alert = (s, u = a) =>
      "insert into public.auryn_alert_events(user_id,title,detail,event_key) values(" +
      u +
      ",'A','B','" +
      s +
      "') on conflict do nothing";
    const count = "select count(*)::int from public.auryn_notify_queue";
    await run("set role service_role");
    await run(alert("no-consent"));
    assert.equal(await one(count), 0);
    await run(
      "insert into public.auryn_notify_settings(user_id,settings,mailbox) values (" +
        a +
        ",'{\"automatic\":true,\"email\":true}','confirmed')",
    );
    await run(attach(a));
    await run("set role authenticated");
    await assert.rejects(
      db.query("select * from public.auryn_notify_devices"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.auryn_reserve_mail()"),
      /permission denied/,
    );
    await run(alert("direct"));
    await run("set role service_role");
    assert.equal(await one(count), 0);
    await run(alert("actual"));
    await run(alert("actual"));
    await run(alert("other-account", b));
    assert.equal(await one(count), 2);
    assert.equal(
      await one("select count(*)::int from public.auryn_claim_alerts(12)"),
      2,
    );
    assert.equal(
      await one("select count(*)::int from public.auryn_claim_alerts(12)"),
      0,
    );
    await run(
      "insert into public.auryn_notify_settings(user_id,settings) values (" +
        b +
        ",'{\"automatic\":true}')",
    );
    assert.equal(
      await one("select user_id from public.auryn_scan_accounts()"),
      a.slice(1, -1),
    );
    assert.equal(
      await one("select user_id from public.auryn_scan_accounts()"),
      b.slice(1, -1),
    );
    assert.equal(
      await one("select count(*)::int from public.auryn_scan_accounts()"),
      0,
    );
    await run(attach(b));
    assert.equal(await one(count), 1);
    assert.equal(
      await one("select channel from public.auryn_notify_queue"),
      "email",
    );
    assert.equal(
      await one(
        "select count(*)::int from generate_series(1,105) where public.auryn_reserve_mail()",
      ),
      100,
    );
    assert.equal(await one("select public.auryn_reserve_mail()"), false);
    await run(
      "insert into public.auryn_notify_ticks values(" +
        a +
        ",now()+interval '1 minute'),(" +
        b +
        ",now()-interval '1 minute')",
    );
    assert.equal(
      await one("select public.auryn_consume_tick(" + b + ")"),
      false,
    );
    assert.equal(
      await one("select public.auryn_consume_tick(" + a + ")"),
      true,
    );
    assert.equal(
      await one("select public.auryn_consume_tick(" + a + ")"),
      false,
    );
    await run(
      "reset role; alter table public.auryn_alert_events drop constraint auryn_alert_events_event_key_key; set role service_role;",
    );
    await run(alert("news:matching"));
    await run(alert("news:matching"));
    assert.equal(
      await one(
        "select count(*)::int from public.auryn_notify_queue where story_key='news:matching'",
      ),
      1,
    );
    // Exercise the actual scheduler SQL with offline stand-ins for managed extensions.
    const schedule = (
      await readFile(
        new URL(
          "../supabase/migrations/202612200002_alerts_schedule.sql",
          import.meta.url,
        ),
        "utf8",
      )
    ).replace(/^create extension .*;$/gm, "");
    await run("reset role;create schema cron; create schema net;");
    await run(`create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
     create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as $$
     select case when url='https://www.auryninvest.com/api/jobs/notifications' and headers->>'Authorization' like 'Bearer %' then 1::bigint else 0::bigint end $$;`);
    await run(schedule);
    await run("set role authenticated");
    await assert.rejects(
      db.query("select public.auryn_notification_tick(true)"),
      /permission denied/,
    );
    await run("reset role");
    assert.equal(await one("select public.auryn_notification_tick()::int"), 1);
    await run(
      "delete from public.auryn_notify_settings;delete from public.auryn_notify_queue",
    );
    assert.equal(
      await one("select public.auryn_notification_tick()::int"),
      null,
    );
  } finally {
    await db.close();
  }
});
