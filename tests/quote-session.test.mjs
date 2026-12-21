import test from "node:test";
import assert from "node:assert/strict";
import { quoteTime, previousSessionLabel } from "../lib/format.ts";
test("calendar keys remain trading days and time stamps respect the New York market clock", () => {
  const now = new Date("2026-12-21T13:50:00Z"),
    fri = "2026-12-18T21:00:00Z";
  assert.equal(quoteTime("2026-12-18", true, now), "Dec 18, 2026");
  assert.equal(
    previousSessionLabel("APP", fri, now),
    "At close · Dec 18, 2026",
  );
  assert.equal(
    previousSessionLabel("IREN", fri, new Date("2026-12-21T14:30:00Z")),
    null,
  );
  assert.equal(previousSessionLabel("BTC/USD", fri, now), null);
  assert.equal(previousSessionLabel("ASTS", "2026-12-18T19:31:00Z", now), null);
  assert.equal(previousSessionLabel("SAP", "2026-12-17T21:00:00Z", now), null);
  assert.equal(
    previousSessionLabel(
      "NBIS",
      "2026-07-10T20:00:00Z",
      new Date("2026-07-13T12:30:00Z"),
    ),
    "At close · Jul 10, 2026",
  );
});
