import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
test("archive excludes unchanged saves, enforces retention and owner visibility, cascades deletes", async () => {
  const db = new PGlite();
  try {
    const a = "00000000-0000-4000-8000-000000000001",
      b = "00000000-0000-4000-8000-000000000002";
    await db.exec(
      `create role anon; create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$ select current_setting('app.user')::uuid $$;grant usage on schema auth to authenticated;create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');`,
    );
    await db.exec(
      fs
        .readFileSync(
          "supabase/migrations/202610170003_research_workspace.sql",
          "utf8",
        )
        .split("create table if not exists public.auryn_observations")[0],
    );
    await db.exec(
      fs.readFileSync(
        "supabase/migrations/202612210004_note_history.sql",
        "utf8",
      ),
    );
    await db.exec(
      `set role authenticated;set app.user_id='${a}';set "app.user"='${a}';insert into auryn_documents(user_id,key,kind,body) values ('${a}','APP','note','{}');update auryn_documents set body=body;`,
    );
    const count = async () =>
      (await db.query("select * from auryn_note_history")).rows.length;
    assert.equal(await count(), 0);
    for (let i = 0; i < 22; i++)
      await db.exec(`update auryn_documents set body='{"thesis":"${i}"}'`);
    assert.equal(await count(), 20);
    await db.exec(`set "app.user"='${b}'`);
    assert.equal(await count(), 0);
    await db.exec(`set "app.user"='${a}';delete from auryn_documents`);
    assert.equal(await count(), 0);
  } finally {
    await db.close();
  }
});
