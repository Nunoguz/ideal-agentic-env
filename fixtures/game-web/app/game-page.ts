// The game as a page for the web view. Without React and without a phone, so that it can be tested.
import type { FromApp, ToApp } from "../src/game/app.ts";

/** Nobody owns names that end in .invalid, so nothing can ever be loaded from there. The page needs an address of its own for its links. */
const HOME = "https://game.invalid/";

export const addressOf = (search: string) => HOME + search;
/** The search part ("?view=ruin") of an address of the game, or null for every other address. */
export const searchOf = (url: string): string | null => (url === HOME || url.startsWith(`${HOME}?`) ? url.slice(HOME.length) : null);

/** Writes what the app gives into the page. As a part of the page it is there before the game runs, on every system. */
export function pageFor(html: string, given: FromApp): string {
  const parts = html.split("<!--app-->");
  if (parts.length !== 2) throw new Error("game.html has no single <!--app-->: build it with npm run game");
  return parts.join(`<script>globalThis.__app=${JSON.stringify(given).replaceAll("<", "\\u003c")}</script>`); // or a save could end the script
}

/** The safe area after the phone was turned: the same variables that the game sets at its start (src/game/app.ts). */
export const insetsScript = (insets: FromApp["insets"]) =>
  `for (const [side, size] of Object.entries(${JSON.stringify(insets)})) document.documentElement.style.setProperty("--safe-" + side, size + "px"); true;`;

/** Null for everything that is not a message of the game. */
export function readMessage(text: string): ToApp | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  const ok =
    m?.type === "ready" ||
    (m?.type === "store" && typeof m.key === "string" && (typeof m.value === "string" || m.value === null)) ||
    (m?.type === "playing" && typeof m.on === "boolean") ||
    (m?.type === "buzz" && (m.kind === "light" || m.kind === "heavy")) ||
    (m?.type === "report" && Array.isArray(m.lines));
  return ok ? (m as ToApp) : null;
}
