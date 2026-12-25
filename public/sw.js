/* AURYN R87.1: network-first navigation, no account/API/market-response caching. */
const OFFLINE_CACHE = "auryn-offline-v15";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll(["/offline.html", "/icon.svg"])),
  );
});
self.addEventListener("message", event => {
  if(event.data?.type === "ACTIVATE_UPDATE") self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("auryn-offline-") && key !== OFFLINE_CACHE)
        await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || event.request.mode !== "navigate")
    return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/"))
    return;
  event.respondWith(
    fetch(event.request).catch(
      async () =>
        (await caches.match("/offline.html")) ||
        new Response("You are offline. Reconnect to load AURYN.", {
          headers: { "Content-Type": "text/plain" },
        }),
    ),
  );
});

// The server applies the subscriber's preview setting. Never follow payload URLs.
self.addEventListener("push", event => {
  let item;
  try { item = event.data?.json(); } catch { /* show a private fallback */ }
  const plain = (s, n) => typeof s === "string" ? s.trim().slice(0,n) : "";
  event.waitUntil(self.registration.showNotification(plain(item?.title,90) || "AURYN", {
    body: plain(item?.body,200) || "Open your alerts for an update.",
    icon: "/icon-192-v2.png",
    tag: plain(item?.tag,120) || undefined,
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("/alerts", self.location.origin).href;
  event.waitUntil(self.clients.openWindow(url));
});
