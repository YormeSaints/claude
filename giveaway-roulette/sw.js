/* Service worker: keeps the app loadable when the venue wifi drops.
 *
 * Network-first, cache-fallback. Network-first matters — a cache-first worker
 * would happily serve a stale build after you deploy a fix, which is the last
 * thing you want on event day. The cache is only ever a safety net.
 *
 * Google Sheets requests are deliberately not touched: participant data should
 * never be served from a stale cache, and a failed sync must surface as an error.
 */
const CACHE = "giveaway-roulette-v1";
const SHELL = ["./", "./index.html"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;   // let sheet fetches go straight through

  e.respondWith(
    fetch(request)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match("./index.html")))
  );
});
