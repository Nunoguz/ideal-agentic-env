# Changelog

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
