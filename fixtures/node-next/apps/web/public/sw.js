// The service worker: an offline page, and files whose name changes with their content. Nothing else is ever kept: no page,
// no answer of the API, nothing about a person.
const SHELL = "shell-1"; // raise the number when offline.html changes
const FILES = "files";
const OFFLINE = "/offline.html";
const HASHED = "/assets/"; // Vite. Next.js: "/_next/static/", Nuxt: "/_nuxt/"
const MAX_FILES = 200;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))));
  // No skipWaiting here: the new version waits until the person agrees or closes every tab.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== SHELL && name !== FILES) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(openPage(request));
  else if (url.pathname.startsWith(HASHED)) event.respondWith(file(event));
});

async function openPage(request) {
  try {
    // No navigation preload: with it, Firefox shows its own error page instead of ours when there is no connection.
    return await fetch(request);
  } catch {
    return (await caches.match(OFFLINE)) ?? Response.error();
  }
}

async function file(event) {
  const cache = await caches.open(FILES);
  const known = await cache.match(event.request);
  if (known) return known;
  const response = await fetch(event.request);
  // Many servers answer a missing file with the start page and 200. Kept as a script, that breaks the app for good.
  if (response.status === 200 && !(response.headers.get("content-type") ?? "").includes("text/html")) {
    const copy = response.clone();
    event.waitUntil(
      (async () => {
        await cache.put(event.request, copy);
        const keys = await cache.keys(); // oldest first
        for (const key of keys.slice(0, Math.max(0, keys.length - MAX_FILES))) await cache.delete(key);
      })().catch(() => {}), // the disk is full: the page works without the copy
    );
  }
  return response;
}
