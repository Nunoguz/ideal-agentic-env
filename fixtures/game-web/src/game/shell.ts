// Start, pause and end around a run: a menu in HTML, so that it can be read aloud, translated and used with the keyboard.
import { hash, record, type Game, type Recording } from "../sim/recording.ts";
import { app, store } from "./app.ts";
import { createRunSave } from "./run-save.ts";
import { createSession, type Session } from "./session.ts";

const RUN = "moss-lantern.run";
type Input = { read(): number; release(): void };

/** `ended` gets the run and returns what the menu says. */
export function createShell<W>(game: Game<W>, input: Input, intro: string, ended: (session: Session<W>) => string) {
  const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const [menu, text, start] = [at("menu"), at("text"), at<HTMLButtonElement>("start")];
  let session: Session<W> | null = null;
  const runs = createRunSave(store, `${RUN}.${game.name}`);
  const old = runs.find(game.name, game.rules);

  function show(message: string, button: string): void {
    text.textContent = message;
    start.textContent = button;
    menu.hidden = false;
    start.focus();
  }

  function run(seed: number, from?: Recording["inputs"]): Session<W> {
    session?.free();
    return createSession(game, seed, input.read, () => {
      runs.drop();
      app?.say({ type: "playing", on: false });
      show(ended(session!), "Play again");
    }, from);
  }
  /** The run from before the app was closed, or null when it does not end where it was. */
  function goOn({ seed, inputs, hash: end }: Recording): Session<W> | null {
    const again = run(seed, inputs);
    if (hash(again.world) === end && !game.over(again.world)) return again;
    again.free();
    runs.drop();
    return null;
  }

  start.addEventListener("click", () => {
    if (session?.paused && !game.over(session.world)) session.pause(false);
    else session = (!session && old && goOn(old)) || run(crypto.getRandomValues(new Int32Array(1))[0]!);
    app?.say({ type: "playing", on: true });
    input.release();
    menu.hidden = true;
    start.blur();
  });

  function pause(): void {
    if (!session || session.paused || game.over(session.world)) return;
    session.pause(true);
    runs.keep(session.recording()); // it may be the last moment
    app?.say({ type: "playing", on: false });
    show("Paused", "Continue");
  }
  // The player decides when it goes on: nobody comes back to a run that has already started again.
  document.addEventListener("visibilitychange", () => document.hidden && pause());
  addEventListener("blur", pause);
  addEventListener("keydown", (e) => e.code === "Escape" && pause());

  /** For game-check: a moment of a recording, standing still, or going on with its inputs. False when it is of another game. */
  function showRecording(recording: Recording, step: number, goesOn = false): boolean {
    if (recording.level !== game.name) return false;
    const all = recording.inputs.flatMap(([n, times]) => Array<number>(times).fill(n));
    const until: Recording["inputs"] = [];
    for (const n of all.slice(0, step)) record(until, n);
    let next = step;
    session?.free();
    session = createSession(game, recording.seed, () => all[next++] ?? 0, () => {}, until);
    session.pause(!goesOn);
    menu.hidden = true;
    return true;
  }

  show(old ? `Your last run is waiting. ${intro}` : intro, old ? "Continue" : "Start");
  return { session: () => session, show: showRecording };
}
