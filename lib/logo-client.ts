"use client";
import { api } from "./client";
import { inlineLogo } from "./logo-policy";

type Listener = (url: string | null) => void;
const resolved = new Map<string, { url: string | null; expires: number }>();
const pending = new Map<string, Listener[]>();
const queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let active = 0;

function schedule() {
  if (queued.size && active < 2 && !timer) timer = setTimeout(flush, 80);
}
async function flush() {
  timer = null;
  const symbols = [...queued].slice(0, 20);
  symbols.forEach((s) => queued.delete(s));
  active++;
  schedule();
  let result: Record<string, string | null> | null = null;
  try {
    result = await api<Record<string, string | null>>(
      "logos?format=inline&symbols=" + encodeURIComponent(symbols.join(",")),
    );
  } catch {
    // A sign-in race or lost connection can retry on the next mount.
  } finally {
    for (const symbol of symbols) {
      const url = inlineLogo(result?.[symbol]);
      if (result)
        resolved.set(symbol, {
          url,
          expires: Date.now() + (url ? 86400000 : 60000),
        });
      const listeners = pending.get(symbol);
      pending.delete(symbol);
      listeners?.forEach((fn) => fn(url));
    }
    while (resolved.size > 128) resolved.delete(resolved.keys().next().value!);
    active--;
    schedule();
  }
}
export function requestLogo(symbol: string): Promise<string | null> {
  const old = resolved.get(symbol);
  if (old && old.expires > Date.now()) return Promise.resolve(old.url);
  return new Promise((resolve) => {
    const listeners = pending.get(symbol);
    if (listeners) {
      listeners.push(resolve);
      return;
    }
    pending.set(symbol, [resolve]);
    queued.add(symbol);
    schedule();
  });
}
