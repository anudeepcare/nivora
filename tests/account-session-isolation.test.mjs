import assert from "node:assert/strict";
import test from "node:test";
import {
  accountCache,
  currentAccount,
  invalidateAccountResources,
  clearAccountCache,
  accountStorageKey,
} from "../lib/account-cache.ts";
import { readResource } from "../lib/resource-cache.ts";
import {
  cachedQuotes,
  publishQuotes,
  subscribeQuotes,
} from "../lib/shared-quotes.ts";
import { completeSignOut } from "../lib/auth-actions.ts";

const customers = ["alice", "bob", "carla", "dora"];
const quotes = (price) => ({
  SAMPLE: { quote: { price, asOf: "2026-10-16T20:00:00Z", currency: "USD" } },
});

test("four customers on one device share no selections, quote updates, late reads or access entries", async (t) => {
  t.after(clearAccountCache);
  const departed = [];
  const events = [];
  for (const [index, owner] of customers.entries()) {
    const cache = accountCache(owner);
    assert.equal(cache.size, 0);
    assert.deepEqual(cachedQuotes(cache, ["SAMPLE"]), {});
    subscribeQuotes(cache, () => events.push(owner));
    cache.set("view:watchlist:type", { at: 1, value: owner });
    cache.set("access", { at: 1, value: { owner } });
    publishQuotes(cache, quotes(10 + index));
    assert.equal(
      cachedQuotes(cache, ["SAMPLE"]).SAMPLE.quote.price,
      10 + index,
    );
    assert.equal(accountCache(owner), cache);
    const deferred = Promise.withResolvers();
    const request = readResource(
      cache,
      "workspace",
      60000,
      () => deferred.promise,
    );
    await Promise.resolve();
    departed.push({ cache, request, deferred, owner });
    assert.deepEqual(events, customers.slice(0, index + 1));
  }
  const destinations = [];
  await completeSignOut(
    async () => ({ error: null }),
    clearAccountCache,
    (path) => destinations.push(path),
  );
  assert.deepEqual(destinations, ["/login"]);
  assert.equal(currentAccount(), null);
  const returning = accountCache(customers[0]);
  for (const { cache, request, deferred, owner } of departed.reverse()) {
    deferred.resolve({ owner });
    await request;
    assert.equal(cache.size, 0);
    assert.notEqual(returning, cache);
  }
  assert.equal(returning.size, 0);
});

test("repeated entitlement refreshes clear the mounted cache without detaching it from sign-out", () => {
  const cache = accountCache("alice");
  for (const phase of ["initial", "second", "third"]) {
    cache.set("view:portfolio:filter", { at: 1, value: phase });
    publishQuotes(cache, quotes(20));
    invalidateAccountResources();
    assert.equal(cache.size, 0);
    assert.equal(accountCache("alice"), cache);
  }
  cache.set("workspace", { at: 1, value: "last" });
  clearAccountCache();
  assert.equal(cache.size, 0);
});

test("device snapshots use both account and purpose, with no adoption of unowned legacy entries", () => {
  const records = new Map([
    ["auryn-exposure-workspace-v1", "unknown"],
    ["auryn:research-visit:v1:SAMPLE", "unknown"],
  ]);
  for (const owner of [...customers, "preview"]) {
    for (const key of [
      accountStorageKey(owner, "exposure-workspace"),
      accountStorageKey(owner, "research-visit", "SAMPLE"),
      accountStorageKey(owner, "research-visit", "OTHER"),
    ]) {
      assert.equal(records.has(key), false);
      records.set(key, owner);
    }
  }
  for (const owner of customers)
    assert.equal(
      records.get(accountStorageKey(owner, "research-visit", "SAMPLE")),
      owner,
    );
});
