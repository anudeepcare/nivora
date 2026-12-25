import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import ts from "typescript";
import {
  accessTime,
  cleanAccessConfig,
  defaultAccessConfig,
  resolveAccess,
} from "../lib/access-policy.ts";

const now = "2026-12-24T17:00:00Z",
  valid = "2027-01-01T00:00:00.123456+00:00";
const input = { enabled: true, owner: false, licensed: true, now };
const config = { rules: { advanced: "off", value: "beta", technicalS: "pro" } };
test("R85 settings reject malformed rules without coercion or broadening", () => {
  for (const value of [
    ["free"],
    ["pro"],
    true,
    {},
    new String("free"),
    null,
    "Free",
    42,
  ]) {
    assert.throws(
      () => cleanAccessConfig({ rules: { options: value } }),
      /Invalid feature rule/,
    );
  }
  for (const rules of [
    null,
    [],
    Object.create({ options: "free" }),
    new Date(),
    JSON.parse('{"__proto__":"pro"}'),
    config.rules,
  ]) {
    assert.throws(() => cleanAccessConfig({ rules }));
  }
  for (const k of ["enabled", "licensed", "owner"])
    assert.throws(() => resolveAccess({ ...input, [k]: "false" }));
  const clean = cleanAccessConfig({
    rules: { value: "free", analysts: "off", ai: "beta", options: "pro" },
  });
  assert.deepEqual(clean.rules, {
    ...defaultAccessConfig.rules,
    value: "free",
    analysts: "off",
    ai: "beta",
    options: "pro",
  });
});
test("R85 malformed, expired and revoked grants and paid periods cannot create Pro", () => {
  for (const end of [
    "2027-02-29",
    "2027-02-31T05:00Z",
    "2027-04-31T00:00:00Z",
    "2027-01-01T12:00:00",
    "2027-01-01T24:00:00Z",
    ["2027-01-01"],
    now,
  ]) {
    assert.equal(
      resolveAccess({ ...input, grant: { expiresAt: end } }).plan,
      "free",
    );
    assert.equal(
      resolveAccess({
        ...input,
        subscription: { paidUntil: end, status: "active" },
      }).plan,
      "free",
    );
  }
  assert.equal(
    resolveAccess({ ...input, grant: { revoked: true, expiresAt: valid } })
      .plan,
    "free",
  );
  assert.equal(
    resolveAccess({ ...input, grant: { expiresAt: valid } }).plan,
    "pro",
  );
  assert.equal(accessTime(valid), Date.parse(valid));
  assert.equal(accessTime("2028-02-29"), Date.parse("2028-02-29"));
  assert(Number.isNaN(accessTime("2028-02-29", false)));
});
test("R85 previews isolate account grants and avoid disabled or complimentary-only upsells", () => {
  const model = {
    ...input,
    grant: { expiresAt: valid },
    subscription: { status: "active", paidUntil: valid },
    config: {
      proAi: 0,
      rules: { advanced: "off", value: "beta", technicals: "pro" },
    },
  };
  const legacy = resolveAccess({ ...input, config: { rules: { ai: "free" } } });
  assert.equal(legacy.features.ai, false);
  assert.equal(legacy.limits.ai, 0);
  assert(legacy.proFeatures.includes("ai"));
  const member = resolveAccess({ ...model, preview: "free" });
  assert.equal(member.preview, null);
  assert.equal(member.plan, "pro");
  assert.equal(member.features.value, true);
  assert.equal(member.features.ai, false);
  for (const preview of ["free", "pro"]) {
    const a = resolveAccess({ ...model, owner: true, preview });
    assert.equal(a.plan, preview);
    assert.equal(a.grantUntil, null);
    assert.equal(a.paidUntil, null);
    assert.equal(a.features.value, false);
    assert.equal(a.features.advanced, false);
    assert.equal(a.features.technicals, preview === "pro");
    for (const f of ["ai", "advanced", "value", "overview"])
      assert(!a.proFeatures.includes(f));
    assert(a.proFeatures.includes("technicals"));
  }
  assert.equal(
    resolveAccess({ ...model, owner: true }).features.advanced,
    true,
  );
});

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function functions(file, names, bindings) {
  const tree = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const body = tree.statements
    .filter((x) => ts.isFunctionDeclaration(x) && names.includes(x.name?.text))
    .map((x) => x.getText(tree).replace(/^export /, ""))
    .join("\n");
  const js = ts.transpileModule(body, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(bindings), js + ";return " + names.at(-1))(
    ...Object.values(bindings),
  );
}
test("R85 deployment data license covers market requests outside the legacy route list", async () => {
  assert.match(
    fs.readFileSync("lib/server.ts", "utf8"),
    /guardAccess\(request, data.user.id, options.market\)/,
  );
  let current = resolveAccess({ ...input, licensed: false });
  const guard = functions(
    "lib/access-server.ts",
    ["requireFeature", "guardAccess"],
    {
      accessEnabled: () => true,
      requestAccess: async () => current,
      HttpError,
    },
  );
  const check = (route, vendor = true) =>
    guard(new Request("http://local.test/api/" + route), "example", vendor);
  for (const route of [
    "intelligence/TST",
    "future-data/TST",
    "pace-scan",
    "valuation/TST",
    "market-cap/TST",
  ])
    await assert.rejects(check(route), { status: 403 });
  await check("access", false);
  current = resolveAccess({ ...input, config: { rules: { home: "off" } } });
  await check("intelligence/TST");
  await assert.rejects(check("valuation/TST"), { status: 403 });
  await assert.rejects(check("home-feed"), { status: 403 });
  current = resolveAccess({ ...input, grant: { expiresAt: valid } });
  await check("valuation/TST");
});
test("R85 owner-only writes reject invalid settings and invalid group actions before database mutation", async () => {
  let id = "member",
    writes = 0;
  const POST = functions("app/api/owner/access/route.ts", ["owner", "POST"], {
    account: async () => ({ user: { id } }),
    exactOwner: (subject) => subject === "owner",
    accessEnabled: () => true,
    accessTime,
    cleanAccessConfig,
    limit: async () => {},
    HttpError,
    failure: (err) => ({ status: err.status }),
    privateJson: (r) => ({ status: 200, body: r }),
    accessDb: () => ({
      rpc: async (name) => {
        if (name === "auryn_access_find_user")
          return {
            data: [
              {
                id: "8a5c33e4-13be-48a0-8f7c-bc2ecec6657d",
                email: "other@example.invalid",
              },
            ],
          };
        writes++;
        return { data: true };
      },
    }),
  });
  const send = (body) =>
    POST(
      new Request("http://local.test/api/owner/access", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  const settings = { action: "settings", config: defaultAccessConfig };
  assert.equal((await send(settings)).status, 403);
  id = "owner";
  for (const body of [
    null,
    [],
    { action: "settings", config: {} },
    {
      action: "settings",
      config: { ...defaultAccessConfig, rules: { options: ["free"] } },
    },
    { action: "revoke-cohort", cohort: "   " },
    { action: "revoke", userId: "xxxxxxxx-1111-1111-1111-111111111111" },
    {
      action: "grant",
      email: "test@example.invalid",
      expiresAt: "2027-02-31T00:00:00Z",
    },
  ]) {
    assert.equal((await send(body)).status, 400);
  }
  const wrongAccount = await send({
    action: "grant",
    email: "test@example.invalid",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.equal(wrongAccount.status, 503);
  assert.equal(writes, 0);
  assert.equal((await send(settings)).status, 200);
  assert.equal(writes, 1);
});
