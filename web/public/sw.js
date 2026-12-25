const CACHE = "counter-v1";
/** How long a page waits for a weak network before the saved copy is shown. */
const WAIT_MS = 3000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const urls = (event.data?.cache ?? []).filter((u) => new URL(u, self.location.origin).origin === self.location.origin && !u.includes("_rsc="));
  event.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(urls.map((u) => c.add(u)))));
});

// Pages: network first, the saved copy when offline or slow. Built files never change under the same
// name, so the saved copy is used at once. Router data and API requests are left alone: offline they
// fail, and Next.js falls back to a full page load, which is served from here.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  const saved = () => caches.match(request, { ignoreVary: true });
  const download = () =>
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
      }
      return response;
    });

  if (url.pathname.startsWith("/_next/static/")) {
    // Only files the server marks as never changing. A development server reuses names, so ask it first.
    event.respondWith(
      saved().then((hit) => {
        if (hit?.headers.get("Cache-Control")?.includes("immutable")) return hit;
        return hit ? download().catch(() => hit) : download();
      }),
    );
    return;
  }

  const network = download();
  // Let a slow answer still arrive and refresh the saved copy.
  event.waitUntil(network.catch(() => {}));
  const late = new Promise((resolve) => setTimeout(resolve, WAIT_MS)).then(saved);
  event.respondWith(
    Promise.race([network, late])
      .then((response) => response ?? network)
      .catch(async () => (await saved()) ?? Response.error()),
  );
});
