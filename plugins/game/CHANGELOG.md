# Changelog

## 0.2.0

2.5D games ([ADR-0038](../../docs/adr/0038-2-5d-games.md)).

- **`game-build`:** isometric maps with heights (projection, the tile under a finger, what is drawn first), the same picture as a Three.js scene with
  an orthographic camera and flat figures, and layered depth. All code from the example game, tested against an independent calculation.
- **`game-check`** taps the picture at two phone sizes and fails when another tile is reached. The game names what can be tapped with
  `targets()` and `tapped()` in its hook; without them nothing changes.
- **`game.check.path`** may be a list of pages.
- **`game-check`** says when a game is too slow because it cannot keep up, and no longer blames the clock for it.
  It measures the speed in a small window and up to three times, so that a busy test machine does not fail a good game.
- **Changed example code:** session, recordings and hook work for any game (`Game<World>`), not only for the platformer. A game that copied the
  0.1.0 code goes on working. The start, pause and end menu is a file of its own (`shell.ts`).
- The rule has a section on 2.5D. Run `/game:setup --refresh`.

## 0.1.0

First release, experimental ([ADR-0037](../../docs/adr/0037-game-plugin.md)): real-time 2D games in the browser.

- **`game-sim-check`** in `verify.fast`: the simulation may not use clocks, chance, `Math.sin` and the like, the page, the engine
  or code from outside, so that the same seed and inputs give the same run everywhere.
- **`game-check`** in `verify.full`: plays the built game in Chromium, WebKit or Firefox. It fails on errors, an empty picture, another
  speed at 30 or 120 pictures a second, keys that do nothing or stay held, time that passes in a hidden tab, a run or a recording that
  does not repeat, a damaged save that stops the game, a page that scrolls on a phone, and a download over budget.
- **Skill `game-build`:** the simulation, clock, input, saves and Phaser scene of a small game that CI builds and plays.
- **Skill `game-verify`:** the checks, what a failure means, playing by hand, and a bug report as a recording.
- **Skill `game-design`** (`/game:game-design`): one page with the core loop, the controls, what is left out, and the smallest proof.
