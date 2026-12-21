import assert from "node:assert/strict";
import test from "node:test";
import { defaults, parseSettings } from "../lib/notification-settings.ts";
import {
  portfolioPreset,
  editPortfolioDelivery,
  confirmedPreset,
} from "../lib/portfolio-preset.ts";

const caps = {
  portfolioPreset: true,
  automatic: true,
  portfolio: true,
  email: true,
};

test("new accounts stay off and a verified activation enables only the daily email", () => {
  const original = Object.freeze({
    ...defaults,
    quiet: true,
    zone: "America/Denver",
  });
  const wanted = portfolioPreset(original, caps);
  assert.deepEqual(wanted, {
    ...original,
    automatic: true,
    holdingMoves: true,
    dailyMovePush: true,
    portfolioBrief: true,
    email: true,
    dailyEmailOnly: true,
  });
  assert.equal(wanted.preview, false);
  assert.equal(wanted.digest, false);
  assert.equal(original.holdingMoves, false);
  assert.equal(original.email, false);
  assert.equal(original.automatic, false);
  const stored = parseSettings(wanted);
  assert.ok(confirmedPreset(wanted, stored));
  assert.equal(
    confirmedPreset(wanted, { ...stored, dailyMovePush: undefined }),
    false,
  );
  assert.equal(parseSettings({ ...wanted, dailyMovePush: "yes" }), null);
  assert.equal(portfolioPreset(stored, caps), null);
  assert.equal(
    confirmedPreset(wanted, { ...stored, dailyEmailOnly: undefined }),
    false,
  );
  assert.equal(
    confirmedPreset(wanted, { ...stored, holdingMoves: false }),
    false,
  );
});

test("unsupported servers and ineligible accounts do not get an enrollment shortcut", () => {
  for (const key of ["portfolioPreset", "automatic", "portfolio"]) {
    for (const value of [false, undefined, null, "true"]) {
      assert.equal(portfolioPreset(defaults, { ...caps, [key]: value }), null);
    }
  }
  assert.equal(
    portfolioPreset({ ...defaults, holdingMoves: undefined }, caps),
    null,
  );
  assert.equal(
    portfolioPreset({ ...defaults, portfolioBrief: undefined }, caps),
    null,
  );
  const unavailable = { ...caps, email: false };
  const inbox = portfolioPreset(defaults, unavailable);
  assert.deepEqual(inbox, {
    ...defaults,
    automatic: true,
    holdingMoves: true,
    dailyMovePush: true,
  });
  assert.equal(
    portfolioPreset({ ...defaults, email: true }, unavailable),
    null,
  );
});

test("existing alert email subscribers retain their channels, threshold, quiet hours and previews", () => {
  const original = Object.freeze({
    ...defaults,
    email: true,
    automatic: true,
    digest: true,
    portfolioDrop: 3.5,
    quiet: true,
    start: "21:35",
    end: "08:00",
    preview: true,
    zone: "Asia/Kolkata",
  });
  const next = portfolioPreset(original, caps);
  assert.deepEqual(next, {
    ...original,
    holdingMoves: true,
    dailyMovePush: true,
    portfolioBrief: true,
  });
  assert.ok(confirmedPreset(next, parseSettings(next)));
});

test("daily-only survives edits and opt-outs cannot broaden email consent", () => {
  const initial = portfolioPreset(defaults, caps);
  const quiet = editPortfolioDelivery(initial, { quiet: true }, true);
  assert.equal(parseSettings(quiet).dailyEmailOnly, true);
  for (const key of ["email", "portfolioBrief", "automatic"]) {
    const next = editPortfolioDelivery(initial, { [key]: false }, true);
    assert.equal(next.email, false);
    assert.equal(next.portfolioBrief, false);
    assert.equal(next.dailyEmailOnly, false);
    assert.ok(parseSettings(next));
  }
  const disabled = editPortfolioDelivery(
    initial,
    { holdingMoves: false },
    true,
  );
  assert.equal(disabled.dailyEmailOnly, true);
  assert.equal(disabled.dailyMovePush, false);
  const allMail = editPortfolioDelivery(
    initial,
    { dailyEmailOnly: false },
    true,
  );
  assert.equal(allMail.dailyEmailOnly, false);
  assert.equal(allMail.email, true);
  assert.equal(parseSettings(allMail).dailyEmailOnly, undefined);
});
