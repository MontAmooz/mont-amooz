// مُنت‌آموز — PWA service worker (PL-14).
//
// Deliberately minimal and version-aware: every request goes to the network
// first. Only a failed *navigation* falls back to the last cached app shell,
// and the app itself labels cached content (reader cache with its version).
// Nothing here ever pretends an old page is the current one.
const SHELL_CACHE = "ma-shell-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  // Assets keep the browser's HTTP cache; only navigations are handled here.
  if (request.mode !== "navigate") return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          // One shell entry: hash routes all map to "/", so the cache cannot grow.
          caches.open(SHELL_CACHE).then((cache) => cache.put("/", copy));
        }
        return response;
      })
      .catch(() => caches.match("/").then((cached) => cached || Response.error()))
  );
});
