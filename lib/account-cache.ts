import { clearResources, type ResourceCache } from "./resource-cache.ts";

// Browser memory only. Never retain data across accounts or sign-out.
let active: { owner: string; cache: ResourceCache } | null = null;
/** Object identity distinguishes separate sign-ins by the same customer. */
export function currentAccount() {
  return active;
}
/** A policy refresh keeps the same mounted StoreProvider and cache map. */
export function invalidateAccountResources() {
  if (active) clearResources(active.cache);
}
export function clearAccountCache() {
  invalidateAccountResources();
  active = null;
}
export function accountCache(owner: string): ResourceCache {
  if (active?.owner !== owner) {
    clearAccountCache();
    active = { owner, cache: new Map() };
  }
  return active!.cache;
}

// Older unscoped records do not identify their creator, so never assume
// they belong to the next person who opens the app on this device.
export function accountStorageKey(
  owner: string,
  kind: "research-visit" | "exposure-workspace",
  symbol?: string,
) {
  return "auryn:v2:" + JSON.stringify([owner, kind, symbol ?? null]);
}
