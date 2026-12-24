# Installable and offline: manifest and service worker

The code is `fixtures/node-next/apps/web` in the marketplace repository. The built app ran in Chromium, WebKit and Firefox: first
visit, no connection, a new version with two open tabs, a deleted worker file, and the end. It was not tried on a phone's home screen.

## Decide first: is a service worker needed?

A service worker is a program that stays on people's devices after the deploy that brought it. Most sites do not need one.

| The wish | What it takes |
| --- | --- |
| "Install" on the home screen, an own window | A manifest with icons. Chrome and Safari need no service worker for that |
| A friendly page instead of the browser's error | The worker below |
| Faster second visits | Usually nothing: `Cache-Control: immutable` on files with a hash in their name does it |
| Push messages | A worker with a `push` handler, and on iOS an installed app. Ask only after an action that shows the reason; no personal data in the message |
| Working offline with own data | A feature of its own: a local database, a queue of changes, conflicts. Agree on it first; the worker is the smallest part |

For a complete list of build files to keep in advance, use the bundler's plugin (Workbox, Serwist). The rules below stay the same.

## Pitfalls that give no error

- **Deleting `sw.js` removes nothing.** The old worker stays in charge, for months. Ship the retiring one below instead, and keep it.
- **Answers of the API in a cache** survive sign-out; the next person on the device reads them. Keep pages and answers out.
- **The start page kept as a script.** Many hosts answer a missing file with `index.html` and 200. Kept under the script's name, the app
  is broken until somebody clears the site's data. Check the type before keeping a file.
- **`skipWaiting` on install** swaps the version under an open page, which then asks for files that are gone. Let the person choose,
  and reload only the tab they chose in.
- **`sw.js` with a long cache time or on another path.** Serve it from the root with `Cache-Control: no-cache`. A worker in `/assets/` rules
  only `/assets/`.
- **Navigation preload** saves some milliseconds, and in Firefox its failure showed the browser's own error page instead of ours.
- **Development:** a worker from yesterday serves old files. Register it in production builds only.

## The code

```js file=node-next/apps/web/public/sw.js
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
```

```ts file=node-next/apps/web/src/service-worker.ts
/** Registers `/sw.js`. `onUpdate` gets a function that switches to the new version and loads the page again. */
export async function startServiceWorker(
  onUpdate: (apply: () => void) => void,
  { workers = navigator.serviceWorker as ServiceWorkerContainer | undefined, page = document as Document, reload = () => location.reload() } = {},
) {
  if (!workers) return; // an old browser, a private window or http
  const registration = await workers.register("/sw.js", { updateViaCache: "none" }).catch(() => null);
  if (!registration) return;

  let applied = false;
  const offer = (worker: ServiceWorker) =>
    onUpdate(() => {
      applied = true;
      worker.postMessage("skip-waiting");
    });
  // Without a controller this is the first visit: there is no old version to replace.
  if (registration.waiting && workers.controller) offer(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed" && workers.controller) offer(worker);
    });
  });
  // Also fires on the first visit and in the other tabs, which may hold unsaved input. Only the tab that asked reloads.
  workers.addEventListener("controllerchange", () => {
    if (applied) reload();
  });
  // A tab that stays open for days asks for a new version when somebody comes back to it.
  page.addEventListener("visibilitychange", () => {
    if (page.visibilityState === "visible") void registration.update().catch(() => {});
  });
}
```

```tsx file=node-next/apps/web/src/update-notice.tsx
import { useEffect, useState } from "react";

/** Offers the new version instead of loading it by itself: a reload would throw away what the person is typing. */
export function UpdateNotice({ start }: { start: ((onUpdate: (apply: () => void) => void) => Promise<void>) | undefined }) {
  const [apply, setApply] = useState<(() => void) | null>(null);
  useEffect(() => void start?.((fn) => setApply(() => fn)), [start]);
  return <p role="status">{apply && <>A new version is ready. <button onClick={apply}>Load it now</button></>}</p>;
}
```

- `HASHED` is the folder of files with a hash in their name: `/assets/` in Vite, `/_next/static/` in Next.js, `/_nuxt/` in Nuxt.
- `offline.html` stands alone: its styles are inline, because nothing else is there without a connection. One per language, or both
  languages on it.
- In Next.js and Nuxt `sw.js` lies in `public/`, and a Client Component or client plugin calls `startServiceWorker`.
- **CSP:** `worker-src 'self'; manifest-src 'self'`.

## The manifest

`<link rel="manifest" href="/manifest.webmanifest">` (Next.js: `app/manifest.ts`) with `id`, `name`, `short_name`, `start_url`, `display`,
`background_color`, `theme_color` and icons: PNG in 192 and 512 pixels, one with `"purpose": "maskable"` whose content stays in the
inner 80 percent, and `<link rel="apple-touch-icon">` in 180 pixels for iOS. Never change `id`: another one is another app. Do not
interrupt people with an own "install" banner on the first visit.

## The end

To take the worker away, replace `sw.js` by this and leave it there for at least a year:

```js retire
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name);
      await self.registration.unregister();
    })(),
  );
});
```

## Tests the project keeps

- [ ] In a real browser on the built app: the caches hold the offline page and hashed files, nothing else.
- [ ] Without a connection a page of the site opens the offline page; its link works when the connection is back.
- [ ] A new version is offered in every tab; only the tab that agreed reloads, and typed input in the others stays.
- [ ] A missing script answered with HTML is not kept.
