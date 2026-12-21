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
test("Legacy settings remain valid without enrolling in portfolio notifications", () => {
  const legacy = {
    automatic: true,
    email: true,
    digest: true,
    portfolioDrop: 5,
    quiet: true,
    start: "23:00",
    end: "06:30",
    zone: "America/New_York",
    preview: true,
  };
  const expected = { ...legacy, holdingMoves: false, portfolioBrief: false };
  assert.deepEqual(parseSettings(legacy), expected);
  assert.deepEqual(parseSettings({ ...legacy, holdingMoves: true }), {
    ...expected,
    holdingMoves: true,
  });
  assert.deepEqual(parseSettings({ ...legacy, portfolioBrief: true }), {
    ...expected,
    portfolioBrief: true,
  });
  assert.equal(defaults.holdingMoves, false);
  assert.equal(defaults.portfolioBrief, false);
  for (const field of Object.keys(legacy)) {
    const missing = { ...expected };
    delete missing[field];
    assert.equal(parseSettings(missing), null, field);
  }
});
test("Portfolio opt-ins require explicit booleans and the correct delivery settings", () => {
  for (const value of [[], null, false, "true", Object.create(defaults)]) {
    assert.equal(parseSettings(value), null);
  }
  for (const field of ["holdingMoves", "portfolioBrief"]) {
    for (const value of [undefined, null, 1, 0, "false", "true", [], {}]) {
      assert.equal(
        parseSettings({
          ...defaults,
          automatic: true,
          email: true,
          [field]: value,
        }),
        null,
      );
    }
  }
  for (const automatic of [false, true]) {
    for (const email of [false, true]) {
      for (const holdingMoves of [false, true]) {
        for (const portfolioBrief of [false, true]) {
          const input = {
            ...defaults,
            automatic,
            email,
            holdingMoves,
            portfolioBrief,
          };
          const allowed =
            (!holdingMoves || automatic) &&
            (!portfolioBrief || (automatic && email));
          assert.deepEqual(parseSettings(input), allowed ? input : null);
        }
      }
    }
  }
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
test("Portfolio delivery upgrades preserve the inbox, bind consent to the recipient and isolate channels", async () => {
  const db = new PGlite();
  const a = "00000000-0000-4000-8000-000000000001";
  const b = "00000000-0000-4000-8000-000000000002";
  const move = "internal:holding-move";
  const brief = "internal:portfolio-brief";
  const enabled = {
    ...defaults,
    automatic: true,
    email: true,
    holdingMoves: true,
    portfolioBrief: true,
  };
  const migrate = async (name) => {
    const url = new URL(
      "../supabase/migrations/" + name + ".sql",
      import.meta.url,
    );
    await db.exec(await readFile(url, "utf8"));
  };
  const save = (settings, mailbox = "first", user = a) =>
    db.query(
      `insert into public.auryn_notify_settings(user_id,settings,mailbox)
      values($1,$2,$3) on conflict(user_id) do update set settings=excluded.settings, mailbox=excluded.mailbox`,
      [user, JSON.stringify(settings), mailbox],
    );
  const observe = (key, rule, user = a) =>
    db.query(
      `insert into public.auryn_alert_events(user_id,rule_key,event_key,symbol,title,detail,snapshot_id)
      values($1,$2,$3,'APP','Synthetic','Test','fixture') on conflict do nothing`,
      [user, rule, key],
    );
  const waiting = async (user = a) =>
    (
      await db.query(
        `
    select coalesce(e.event_key,'test') as kind,q.channel from public.auryn_notify_queue q
    left join public.auryn_alert_events e on e.id=q.event_id
    where q.user_id=$1 and q.status='waiting' order by kind,q.channel`,
        [user],
      )
    ).rows.map(({ kind, channel }) => kind + "/" + channel);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      insert into auth.users values ('${a}'), ('${b}');
      create function auth.uid() returns uuid language sql stable as $$ select '${a}'::uuid $$;
      grant usage on schema auth to authenticated;`);
    await migrate("202610170000_workspace_base");
    await migrate("202610170003_research_workspace");
    await migrate("202612200001_alerts_delivery");
    await db.exec("set role service_role");
    await save(enabled);
    await save(enabled, "second", b);
    await db.query(
      "select public.auryn_attach_device($1,$2,'ios','fixture','{}')",
      [a, b],
    );
    await observe("closing", brief);
    await observe("ordinary", "manual");
    await observe("other", brief, b);
    assert.deepEqual(await waiting(), [
      "closing/email",
      "closing/ios",
      "ordinary/email",
      "ordinary/ios",
    ]);
    await db.exec("reset role");
    await migrate("202612210001_alert_privacy");
    await migrate("202612210001_alert_privacy");
    await db.exec("set role authenticated");
    for (const key of ["rule_key", "detail", "title", "event_key"]) {
      await assert.rejects(
        db.query(
          "update public.auryn_alert_events set " + key + "='different'",
        ),
        /permission denied/,
      );
    }
    const read = await db.query(
      "update public.auryn_alert_events set read_at=now() returning user_id",
    );
    assert.deepEqual(
      read.rows.map((r) => r.user_id),
      [a, a],
    );
    await observe("untrusted", move);
    await db.exec("set role service_role");
    await db.query(
      "select symbol,shares,asset_type,currency from public.portfolio_positions where user_id=$1",
      [a],
    );
    assert.deepEqual(await waiting(), [
      "closing/email",
      "ordinary/email",
      "ordinary/ios",
    ]);
    await observe("daily", brief);
    await observe("move", move);
    await observe("move", move);
    await db.query(
      "insert into public.auryn_notify_queue(user_id,channel,title,detail) values($1,'email','Test','Test')",
      [a],
    );
    const expected = [
      "closing/email",
      "daily/email",
      "move/email",
      "move/ios",
      "ordinary/email",
      "ordinary/ios",
      "test/email",
    ];
    assert.deepEqual(await waiting(), expected);
    await db.query("select * from public.auryn_scan_accounts()");
    await save({ ...enabled, quiet: true });
    assert.deepEqual(await waiting(), expected);
    // Opting out and back in before dispatch cannot revive deferred work.
    await save({ ...enabled, portfolioBrief: false });
    await observe("no-brief", brief);
    assert.deepEqual(await waiting(), expected.slice(2));
    await save(enabled);
    await save({ ...enabled, holdingMoves: false });
    await observe("no-move", move);
    assert.deepEqual(await waiting(), expected.slice(4));
    await save(enabled);
    await observe("fresh", brief);
    await observe("holding", move);
    await save({ ...enabled, automatic: false });
    assert.deepEqual(await waiting(), expected.slice(4));
    await save(enabled);
    await observe("latest", brief);
    await observe("stock", move);
    await db.query(
      "update public.auryn_notify_queue set status='sent' where user_id=$1 and event_id is null",
      [a],
    );
    await db.query(
      "insert into public.auryn_notify_queue(user_id,channel,title,detail) values($1,'email','Test','Test')",
      [a],
    );
    await db.query("select * from public.auryn_claim_alerts(12)");
    await save(enabled, "changed");
    assert.deepEqual(await waiting(), ["ordinary/ios", "stock/ios"]);
    assert.deepEqual(await waiting(b), ["other/email"]);
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.auryn_notify_queue where status='sent'",
        )
      ).rows[0].n,
      1,
    );
    await observe("rebound", brief);
    assert.deepEqual(await waiting(), [
      "ordinary/ios",
      "rebound/email",
      "stock/ios",
    ]);
    await db.query(
      "delete from public.auryn_notify_settings where user_id=$1",
      [a],
    );
    assert.deepEqual(await waiting(), ["ordinary/ios"]);
    assert.deepEqual(await waiting(b), ["other/email"]);

    // Upgrade an account with queued work, including a claimed email. Its
    // existing inbox records and pushes must survive the narrower consent.
    const dailyOnly = { ...enabled, dailyEmailOnly: true };
    const testMail = () =>
      db.query(
        "insert into public.auryn_notify_queue(user_id,channel,title,detail) values($1,'email','Test','Test')",
        [a],
      );
    await save(dailyOnly);
    await observe("pre", move);
    await observe("report", brief);
    await observe("untouched", "manual", b);
    await testMail();
    await db.query("select * from public.auryn_claim_alerts(12)");
    assert.ok((await waiting()).includes("pre/email"));
    await db.exec("reset role");
    await migrate("202612210002_daily_email_only");
    await migrate("202612210002_daily_email_only");
    await db.exec("set role service_role");
    assert.deepEqual(await waiting(), [
      "ordinary/ios",
      "pre/ios",
      "report/email",
      "test/email",
    ]);
    await observe("move2", move);
    await observe("morning", "internal:morning");
    await observe("rule", "manual");
    await observe("report2", brief);
    await testMail();
    const restricted = [
      "morning/ios",
      "move2/ios",
      "ordinary/ios",
      "pre/ios",
      "report/email",
      "report2/email",
      "rule/ios",
      "test/email",
      "test/email",
    ];
    assert.deepEqual(await waiting(), restricted);
    // Omission and explicit false both support legacy full-mail subscribers.
    await save(enabled);
    await observe("saved", "manual");
    await save({ ...enabled, dailyEmailOnly: false });
    await observe("stock2", move);
    const expanded = [...restricted, "saved/ios", "stock2/ios"].sort();
    assert.deepEqual(
      await waiting(),
      [...expanded, "saved/email", "stock2/email"].sort(),
    );
    await db.query("select * from public.auryn_claim_alerts(12)");
    await save(dailyOnly);
    assert.deepEqual(await waiting(), expanded);
    await save(enabled);
    assert.deepEqual(await waiting(), expanded);
    assert.deepEqual(await waiting(b), ["other/email", "untouched/email"]);
    await save(dailyOnly, "new-address");
    assert.deepEqual(
      await waiting(),
      expanded.filter((k) => k.endsWith("/ios")),
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.auryn_notify_queue where status='sent'",
        )
      ).rows[0].n,
      1,
    );
    // Two phones and a browser receive the first trigger independently.
    // The inbox always has every trigger, regardless of push frequency.
    for (const [device, platform] of [
      ["3", "ios"],
      ["4", "web"],
    ]) {
      await db.query("select public.auryn_attach_device($1,$2,$3,$4,'{}')", [
        a,
        b.slice(0, -1) + device,
        platform,
        "fixture-" + device,
      ]);
    }
    await save({ ...dailyOnly, dailyMovePush: true }, "new-address");
    const first = "holding-move:2026-12-21:APP:up";
    const reversal = "holding-move:2026-12-21:APP:down";
    const other = "holding-move:2026-12-21:IREN:up";
    const tomorrow = "holding-move:2026-12-22:IREN:up";
    for (const key of [first, reversal, other, tomorrow])
      await observe(key, move);
    const pushed = (key) => [key + "/ios", key + "/ios", key + "/web"];
    assert.deepEqual(
      (await waiting()).filter((k) => k.startsWith("holding-move:")),
      [...pushed(first), ...pushed(tomorrow)],
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.auryn_alert_events where user_id=$1 and event_key like 'holding-move:%'",
          [a],
        )
      ).rows[0].n,
      4,
    );
    await observe("separate-rule", "manual");
    assert.deepEqual(
      (await waiting()).filter((k) => k.startsWith("separate-rule/")),
      pushed("separate-rule"),
    );
    // A push-only cap never changes full-email consent. Missing/false flags
    // retain the regular one-per-move delivery for each device.
    const later = "holding-move:2026-12-22:APP:down";
    await save({ ...enabled, dailyMovePush: true }, "new-address");
    await observe(later, move);
    assert.deepEqual(
      (await waiting()).filter((k) => k.startsWith(later + "/")),
      [later + "/email"],
    );
    for (const [key, prefs] of [
      ["holding-move:2026-12-22:NVDA:up", enabled],
      [
        "holding-move:2026-12-22:MSFT:down",
        { ...enabled, dailyMovePush: false },
      ],
    ]) {
      await save(prefs, "new-address");
      await observe(key, move);
      assert.deepEqual(
        (await waiting()).filter((k) => k.startsWith(key + "/")),
        [key + "/email", ...pushed(key)],
      );
    }
  } finally {
    await db.close();
  }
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
