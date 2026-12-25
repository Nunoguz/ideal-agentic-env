# Changelog

## 0.5.1

- `game-check` waits 20 seconds instead of 5 for the buttons of the key settings, as it does for the start button. On a slow CI machine a sound game could
  fail `access`. Run `/game:setup --refresh` to get it.

## 0.5.0

Checks for what a player notices late ([ADR-0041](../../docs/adr/0041-what-game-check-can-see.md)).

- **`game-check` has four new checks:** `frame time` and `memory` (`game.check.limits`), `picture` (`game.check.pictures`: chosen moments of recordings,
  compared in every browser with one kept picture) and `access` (`game.check.access`: start by keyboard, a key that the player chose, reduced motion).
  Games without the settings and without `show()` in the hook are checked as before.
- **`--pictures`** makes missing pictures, **`--look <folder>`** writes them large and without colour.
- **`game-build`:** `bots.md` (an explorer that looks for a way through a level with every seed, a monkey that presses anything) and `accessibility.md`
  with a panel in which players choose their keys.
- **Changed example code:** `createShell` returns `show`, `installVerifyHook` takes it, `createInput` reads keys that may change.
- The rule asks for bots and for keys that can be chosen. Run `/game:setup --refresh`.

## 0.4.0

The game in a mobile app ([ADR-0040](../../docs/adr/0040-games-in-a-mobile-app.md)).

- **`game-build`:** an Expo app that shows the web game as one file inside the app, without a network: saves in the app's own database, vibration, the back button,
  the safe area, a message when the game does not start. All code from the example, whose four pages ran as release builds on iOS simulators and an Android emulator.
  Not tried on a phone: experimental.
- **A run goes on after it was interrupted,** on the website as well: it is stored at every pause and offered again (`run-save.ts`).
- **Changed example code:** saves go through `store()` (`app.ts`), models are imported instead of fetched from `public/`, the safe area is a CSS variable.
- The rule has a section on mobile apps. Run `/game:setup --refresh`.

## 0.3.0

3D games on the web ([ADR-0039](../../docs/adr/0039-3d-games-on-the-web.md)).

- **`game-build`:** a third-person game with Three.js and Rapier: a character that walks, jumps, climbs stairs, pushes crates and rides platforms;
  a camera that stays out of walls; stick, keys and gamepad; a tool that makes the level's rules and its small drawn model from one `.glb`;
  instances, far versions, compressed textures, a shadow map that is drawn once, and fewer pixels on a device that cannot keep up. All code from the example game, whose recording ends the same in
  Node, Chromium, WebKit and Firefox.
- **`game-check`** has budgets for draw calls, triangles and texture memory (`game.check.budget`), measured along the recordings through `cost()`
  in the hook. `game.check.downloadKb` may have a number for each path.
- **`game-check`** opens its windows one by one when a single one already keeps the machine busy, as 3D does on a CI runner without a graphics card.
- **`game-check` no longer blames a game** for being late at 120 pictures a second on a machine that shows fewer than 60. It says that a faster screen was
  not tried. The speed at 30 pictures still has to be right.
- **`play()` in the hook may be async,** so that a page loads another page's physics only when it is asked to. Hooks from 0.2.0 go on working.
- **Changed example code:** a game may have `free(world)`, called when a run is replaced; the hook looks levels up with a function.
- The rule has a section on 3D. Run `/game:setup --refresh`.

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
