# ADR-0041: What game-check can see: work for a picture, what a run leaves behind, and what a picture looks like

- **Status:** Accepted (package G5 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-25
- **Related:** [ADR-0037](0037-game-plugin.md), [ADR-0038](0038-2-5d-games.md), [ADR-0039](0039-3d-games-on-the-web.md)

## Context

`game-check` proved that a game keeps its speed, its inputs and its rules. It did not see a scene that is slow, a game that grows until the browser ends it, a picture
in which something is missing, or a player who cannot use the usual keys. ADR-0038 left the drawing order to people.

## Decision

1. **One new member of the hook, `show(recording, step, goesOn)`,** puts a moment of a recording on the screen. All three new measurements use it, so they look at
   real places of the game and not at its first second.
2. **Frame time is the game's own work in one picture,** measured around its callbacks. The graphics card is not in it: a CI runner has none, and `budget` counts
   draw calls and triangles instead. The median of three places in each recording counts, the best of three tries.
3. **A leak is what grows in every round.** The same part of a recording is started eight times. Counted are the page's memory after a collection, the memory of
   WebAssembly, things on the graphics card, listeners and elements.
4. **A picture is compared by blocks.** It is made 320 pixels wide, and the average colour of blocks of 10 by 10 may differ by 10 of 255. One kept picture serves all browsers.
   It is not a test of pixels: letters and edges may differ.
5. **`access` tries what can be tried:** choose a key, reload, start with the keyboard alone, use the key. Whether the game asks for reduced motion is seen,
   whether it then is calm is not.
6. **Bots belong to the tests of the project, not to `game-check`.** They need the rules, not a browser.

## Measured (M5 Mac, 2026-12-25)

- Chromium and WebKit differ by at most 2 of 255. A wrong drawing order in the isometric court differs by 14 to 16, a missing seed by more.
- A game that keeps nothing still grows by some 25 KB a round, unevenly. 40 KB in each of five rounds is a leak; one of about 1 KB for each picture is found.
- What `Runtime.getHeapUsage` says does not contain WebAssembly. A physics world that is not freed is collected in the end by the engine's own finalizer; one that
  something still holds took 218 KB for each run.
- The explorer finds a way through the platformer in 0.3 seconds for each seed.
- The new checks found a real fault in the example: in Safari a clicked button has no focus, so the chosen key went to the page and was lost.

## Alternatives

- **Playwright's `toHaveScreenshot`:** needs a picture for each browser and system, and changes with every release.
- **A limit for the total memory only:** a leak is found by its growth long before a limit is reached.
- **Slowing the processor down to imitate a phone:** the factor would be a guess that looks like a measurement.

## Consequences

- The proof has 22 planted mistakes and runs in CI in three parts beside the fixture.
- Kept pictures are part of the repository (up to about 110 KB each). Changing how the game looks means making them again, on purpose.
