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
