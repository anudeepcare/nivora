import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { createHash, createHmac } from "node:crypto";
import { supportInput } from "../lib/support-input.ts";
class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function fixture() {
  const ast = ts.createSourceFile(
    "route.ts",
    fs.readFileSync("app/api/account-deletion/route.ts", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const source = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getText(ast).replace(/^export /, ""))
    .join("\n");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const state = {
    user: {
      id: "a",
      email: "one@example.test",
      email_confirmed_at: "confirmed",
    },
    env: {
      SUPABASE_SERVICE_ROLE_KEY: "fixture only",
      AURYN_DELETION_DAYS: "12",
    },
    rows: new Map(),
  };
  const db = {
    from(name) {
      assert.equal(name, "auryn_support_requests");
      return {
        select() {
          return this;
        },
        eq(field, value) {
          assert.equal(field, "sender_hash");
          this.sender = value;
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
        async maybeSingle() {
          return { data: state.rows.get(this.sender), error: state.readError };
        },
      };
    },
    async rpc(name, { p_body, p_sender }) {
      assert.equal(name, "auryn_submit_support");
      if (state.error) return { error: { message: state.error } };
      state.rows.set(p_sender, { ...p_body, status: "new" });
      return { data: p_body.id };
    },
  };
  const bindings = {
    createHash,
    createHmac,
    HttpError,
    accessDb: () => db,
    account: async () => {
      if (!state.user) throw new HttpError("Sign in", 401);
      return { user: state.user };
    },
    privateJson: (value) => Response.json(value),
    failure: (e) =>
      Response.json({ error: e.message }, { status: e.status ?? 503 }),
    process: { env: state.env },
  };
  const { GET, POST } = new Function(
    ...Object.keys(bindings),
    code + ";return {GET,POST}",
  )(...Object.values(bindings));
  const get = (headers = {}) =>
    GET(new Request("https://example.test/api/account-deletion", { headers }));
  const post = (confirmation, extra = {}, headers = {}) =>
    POST(
      new Request("https://example.test/api/account-deletion", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          action: "request-deletion",
          confirmation,
          ...extra,
        }),
      }),
    );
  return { state, get, post };
}

test("only a verified signed-in account may see a configured time and request", async () => {
  const { state, get, post } = fixture();
  assert.equal((await get({ "x-auryn-preview-plan": "pro" })).status, 403);
  for (const days of ["0", "", "-1", "3.5", "abc"]) {
    state.env.AURYN_DELETION_DAYS = days;
    assert.equal((await get()).status, 503);
  }
  state.user.email_confirmed_at = null;
  assert.equal((await post("x")).status, 403);
  state.user = null;
  assert.equal((await get()).status, 401);
  assert.equal((await post("x")).status, 401);
  assert.equal(state.rows.size, 0);
});
test("confirmation is scoped to identity and disclosed window, never client targets", async () => {
  const { state, get, post } = fixture();
  const { days, confirmation } = await (await get()).json();
  assert.equal(days, 12);
  assert.equal(state.rows.size, 0);
  for (const extra of [
    { email: "b@example.test" },
    { id: "b" },
    { page: "fake" },
    { action: "delete" },
  ])
    assert.equal((await post(confirmation, extra)).status, 400);
  assert.equal(
    (await post(confirmation, {}, { "x-auryn-preview-plan": "free" })).status,
    403,
  );
  assert.equal(
    (await post(confirmation, {}, { "content-type": "text/plain" })).status,
    400,
  );
  state.env.AURYN_DELETION_DAYS = "5";
  assert.equal((await post(confirmation)).status, 400);
  state.env.AURYN_DELETION_DAYS = "12";
  state.user.id = "b";
  assert.equal((await post(confirmation)).status, 400);
  assert.equal(state.rows.size, 0);
});
test("pending requests deduplicate and preserve the original promise, public contact cannot impersonate", async () => {
  const { state, get, post } = fixture();
  const { confirmation } = await (await get()).json();
  const [a, b] = await Promise.all([post(confirmation), post(confirmation)]);
  const pending = await a.json();
  assert.equal(pending.pending, true);
  assert.equal((await b.json()).reference, pending.reference);
  const row = state.rows.get("account-deletion:a");
  assert.equal(row.email, "one@example.test");
  assert.equal(row.id, pending.reference);
  assert.equal(supportInput(row).page, "/contact");
  state.env.AURYN_DELETION_DAYS = "8";
  assert.equal((await (await get()).json()).days, 12);
  assert.equal(
    (await (await post(confirmation)).json()).reference,
    pending.reference,
  );
  row.status = "resolved";
  assert.equal((await post(confirmation)).status, 400);
  const fresh = await (await get()).json();
  assert.equal(fresh.days, 8);
  assert.notEqual(
    (await (await post(fresh.confirmation)).json()).reference,
    pending.reference,
  );
});
test("backing store errors never claim success", async () => {
  const { state, get, post } = fixture();
  const { confirmation } = await (await get()).json();
  state.error = "save failed";
  assert.equal((await post(confirmation)).status, 503);
  state.error = "Support request limit reached";
  assert.equal((await post(confirmation)).status, 429);
  state.readError = true;
  assert.equal((await get()).status, 503);
  assert.equal(state.rows.size, 0);
});
