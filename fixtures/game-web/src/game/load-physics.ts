import RAPIER from "@dimforge/rapier3d-compat";

/** Once, before the first run: a step of the simulation cannot wait. */
export async function loadPhysics(): Promise<void> {
  await (RAPIER as Partial<typeof RAPIER>).init?.(); // the package for the browser has none: importing it loads everything (vite.config.ts)
}
