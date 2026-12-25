// Start, pause and end around a run: a menu in HTML, so that it can be read aloud, translated and used with the keyboard.
import type { Game } from "../sim/recording.ts";
import { createSession, type Session } from "./session.ts";

type Input = { read(): number; release(): void };

/** `ended` gets the run and returns what the menu says. */
export function createShell<W>(game: Game<W>, input: Input, intro: string, ended: (session: Session<W>) => string) {
  const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const [menu, text, start] = [at("menu"), at("text"), at<HTMLButtonElement>("start")];
  let session: Session<W> | null = null;

  function show(message: string, button: string): void {
    text.textContent = message;
    start.textContent = button;
    menu.hidden = false;
    start.focus();
  }

  start.addEventListener("click", () => {
    if (session?.paused && !game.over(session.world)) session.pause(false);
    else {
      session?.free();
      session = createSession(game, crypto.getRandomValues(new Int32Array(1))[0]!, input.read, () => show(ended(session!), "Play again"));
    }
    input.release();
    menu.hidden = true;
    start.blur();
  });

  function pause(): void {
    if (!session || session.paused || game.over(session.world)) return;
    session.pause(true);
    show("Paused", "Continue");
  }
  // The player decides when it goes on: nobody comes back to a run that has already started again.
  document.addEventListener("visibilitychange", () => document.hidden && pause());
  addEventListener("blur", pause);
  addEventListener("keydown", (e) => e.code === "Escape" && pause());

  show(intro, "Start");
  return { session: () => session };
}
