import test from "node:test";
import assert from "node:assert/strict";
import { pricePace } from "../lib/price-pace.ts";
const bars = (...days) => days.map((time) => ({ time, close: 1 }));
test("Pace strip does not paint a closing signal over earlier prices or bridge a missing month", () => {
  const data = pricePace(
    bars("2026-01-22", "2026-01-30", "2026-02-04", "2026-03-02"),
    [{ date: "2026-01-30", multiplier: 0 }],
    3,
    false,
    false,
  );
  assert.deepEqual(
    data.map((d) => d.level),
    [null, 0, 0, null],
  );
});
test("weekly windows retain prior context while changing range and drop stale weeks", () => {
  const data = pricePace(
    bars("2026-02-27", "2026-03-02", "2026-03-16", "2026-03-31"),
    [{ date: "2026-02-27", multiplier: 4 }],
    1,
    true,
    false,
  );
  assert.deepEqual(
    data.map((d) => d.level),
    [4, null, null],
  );
  assert.deepEqual(pricePace([], [], 1, false, false), []);
});

test("forming Pace appears only on the latest matching bar and preserves P0", async () => {
  const { formingAtClose } = await import("../lib/price-pace.ts");
  const latest = "2026-10-16",
    prior = "2026-10-15";
  const reading = { date: latest, multiplier: 0 };
  assert.equal(formingAtClose(reading, latest, latest), 0);
  assert.equal(formingAtClose(reading, prior, latest), null);
  assert.equal(
    formingAtClose({ ...reading, date: prior }, latest, latest),
    null,
  );
  assert.equal(formingAtClose(null, latest, latest), null);
  assert.equal(
    formingAtClose({ ...reading, multiplier: 5 }, latest, latest),
    null,
  );
});
