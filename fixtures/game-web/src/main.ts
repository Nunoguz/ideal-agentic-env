import { STEPS_PER_SECOND } from "./game/session.ts";
import { createSave } from "./game/save.ts";
import { app, store } from "./game/app.ts";
import "./style.css";

type Save = { best: Record<string, number> }; // level → steps
const isSave = (d: unknown): d is Save => typeof d === "object" && d !== null && "best" in d && typeof d.best === "object" && d.best !== null && Object.values(d.best).every(Number.isInteger);
// Version 1 had one level and one number.
const save = createSave<Save>(store, "moss-lantern", { best: {} }, [(old: { best: number }) => ({ best: { "first-light": old.best } })], isSave);
const loaded = save.load();
const seconds = (steps: number) => `${(steps / STEPS_PER_SECOND).toFixed(1)} seconds`;

export type Best = { intro(level: string, how: string): string; ended(level: string, steps: number, said: string): string };
const best: Best = {
  intro(level, how) {
    if (loaded.status === "broken" || loaded.status === "newer") return "Your saved times could not be read. They were kept, and this run starts without them.";
    const time = loaded.data.best[level];
    return `${how}${time ? ` Best: ${seconds(time)}.` : ""}`;
  },
  ended(level, steps, said) {
    const now = Math.min(steps, loaded.data.best[level] ?? steps);
    loaded.data = { best: { ...loaded.data.best, [level]: now } };
    return `${said} after ${seconds(steps)}. Best: ${seconds(now)}.${save.store(loaded.data) ? "" : " It could not be saved."}`;
  },
};

// Each game brings its own engine, so only the chosen one is loaded.
const view = new URLSearchParams(location.search).get("view");
document.querySelector(`nav a[href="./${view === "iso" || view === "3d" || view === "ruin" ? `?view=${view}` : ""}"]`)?.setAttribute("aria-current", "page");
if (view === "iso" || view === "3d") (await import("./games/courtyard.ts")).start(best, view);
else if (view === "ruin") await (await import("./games/ruin.ts")).start(best);
else (await import("./games/hill.ts")).start(best);
app?.say({ type: "ready" }); // now, and not when the menu appears: a 3D game still prepares its first picture
