import * as Phaser from "phaser";
import { createInput } from "./game/input.ts";
import { createSave } from "./game/save.ts";
import { createSession, type Session } from "./game/session.ts";
import { installVerifyHook } from "./game/verify-hook.ts";
import { PlayScene } from "./scenes/play.ts";
import { levels } from "./sim/levels.ts";
import { Input, STEPS_PER_SECOND, TILE } from "./sim/world.ts";
import "./style.css";

type Save = { best: Record<string, number> }; // level → steps
const isSave = (d: unknown): d is Save => typeof d === "object" && d !== null && "best" in d && typeof d.best === "object" && d.best !== null && Object.values(d.best).every(Number.isInteger);
// Version 1 had one level and one number.
const save = createSave<Save>(() => localStorage, "moss-lantern", { best: {} }, [(old: { best: number }) => ({ best: { "first-light": old.best } })], isSave);

const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const menu = at("menu");
const text = at("text");
const start = at<HTMLButtonElement>("start");

const input = createInput(
  { ArrowLeft: Input.left, KeyA: Input.left, ArrowRight: Input.right, KeyD: Input.right, ArrowUp: Input.jump, KeyW: Input.jump, Space: Input.jump },
  new Map([[at("left"), Input.left], [at("right"), Input.right], [at("jump"), Input.jump]]),
  Input,
);

const level = levels[0]!;
const loaded = save.load();
let session: Session | null = null;
const seconds = (steps: number) => `${(steps / STEPS_PER_SECOND).toFixed(1)} seconds`;

function show(message: string, button: string): void {
  text.textContent = message;
  start.textContent = button;
  menu.hidden = false;
  start.focus();
}

function won(): void {
  const { step, falls } = session!.world;
  const best = Math.min(step, loaded.data.best[level.name] ?? step);
  const kept = save.store({ best: { ...loaded.data.best, [level.name]: best } });
  loaded.data = { best: { ...loaded.data.best, [level.name]: best } };
  show(`The lantern is lit after ${seconds(step)} and ${falls} falls. Best: ${seconds(best)}.${kept ? "" : " Your browser did not let us save it."}`, "Play again");
}

start.addEventListener("click", () => {
  if (session?.paused && !session.world.won) session.pause(false);
  else session = createSession(level, crypto.getRandomValues(new Int32Array(1))[0]!, input.read, won);
  input.release();
  menu.hidden = true;
  start.blur();
});

function pause(): void {
  if (!session || session.paused || session.world.won) return;
  session.pause(true);
  show("Paused", "Continue");
}
// The player decides when it goes on: nobody comes back to a run that has already started again.
document.addEventListener("visibilitychange", () => document.hidden && pause());
addEventListener("blur", pause);
addEventListener("keydown", (e) => e.code === "Escape" && pause());

const how = matchMedia("(pointer: coarse)").matches ? "Roll and jump with the buttons." : "Arrow keys or A and D to roll, Space to jump.";
const best = loaded.data.best[level.name];
show(
  loaded.status === "broken" || loaded.status === "newer"
    ? "Your saved times could not be read. They were kept, and this run starts without them."
    : `Collect every seed, then light the lantern. ${how}${best ? ` Best: ${seconds(best)}.` : ""}`,
  "Start",
);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: level.width * TILE,
  height: level.height * TILE,
  backgroundColor: "#10201a",
  banner: false,
  scale: { mode: Phaser.Scale.FIT },
  // Input is ours (src/game/input.ts), and this game has no sound.
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  scene: new PlayScene(() => session),
});
installVerifyHook(levels, () => session, input.held);
