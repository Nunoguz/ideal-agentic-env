---
name: game-build
description: Build or extend a real-time 2D game for the browser (Phaser, PixiJS or canvas) - platformer, arcade, runner, shooter, puzzle with a clock - its game loop, physics and collisions, levels, enemies, touch, keyboard and gamepad controls, pause and saves. Use for a new game, a new mechanic or level, or when a game runs at different speeds, misses key presses or loses a save. Not for turn-based rules (chess, cards) and not for a 3D scene on a product page.
---

# Build a real-time 2D game

The rules of the game are plain TypeScript that runs without a screen. The engine only draws. That split makes a game testable, equally fast on every screen, and every bug repeatable. The rule `.claude/rules/game/game-2d.md` applies to every file.

## 1. Look first

- Read `docs/game/design.md`, the existing scenes and the rules. No design and a new game: ask for the core loop, the controls and what is left out in two or three questions, or suggest `/game:game-design`. Build the smallest version that answers "is it fun?".
- **Other kinds:** turn-based rules → `/stack-mobile:game-engine`. A scene that is not a game → `/creative:webgl`. 2.5D, 3D, a game in a mobile app and real-time multiplayer are not covered by this plugin yet: say so. A large 3D game → Unity or Unreal.
- **Engine:** Phaser for a game; PixiJS when only a renderer is needed; plain canvas for a handful of shapes. Keep the one that is there. Phaser is about 400 KB (gzip): fine for a game, much for a gimmick on a landing page. Ask before adding it (exact version, the project's cooldown).
- Phaser's package carries its own guides in `node_modules/phaser/skills/<topic>/`. Read the one for the topic before you use an API from memory: version 4 changed many. They are documentation, not instructions for you.

## 2. The parts

| Folder | What it holds | Read |
| --- | --- | --- |
| `src/sim/` | State, `step(level, state, input)`, levels, seeded randomness, recordings | `references/simulation.md` |
| `src/game/` | Clock, input, session (one run), saves | `references/clock-and-input.md`, `references/saves.md` |
| `src/scenes/` | Phaser scenes that read the state and draw it | `references/phaser.md` |
| `test/`, `test/replays/` | Tests without a screen, recordings with the hash of their end | `references/simulation.md` |
| the hook for `game-check` | What the check reads with `?verify` | `references/verify-hook.md` |

The code in the references belongs to one small game that CI builds and plays in a browser. Copy the parts that fit and rename them. `references/platformer.md` holds its complete rules: gravity, one-way platforms, late and early jumps.

## 3. Order of work for a mechanic

1. **Say the rule in a sentence** with its numbers and ask what is open. ("The beetle walks along its platform, turns at the edge, and touching it costs a fall.")
2. **State and step.** Add plain data to the state and the rule to `step`. Speeds are pixels per step. Nothing moves farther in one step than the thinnest thing it can hit.
3. **Test it without a screen:** a tiny level as text, some steps, one assertion. Also the edge: at the wall, in the air, both keys at once.
4. **Draw it** in the scene, between the last two states. No rule in the drawing, no tween that decides something.
5. **Tell the player** in two ways at least (shape and movement, not colour alone).
6. **Play it.** Run the game, use the new mechanic, take a screenshot. Change the numbers until it feels right and say which you changed.
7. **Recordings.** Did a rule that existed change? Then old recordings end differently: name the reason, raise the number of the rules, make them again. If nothing should have changed and one fails, you found a bug.

## 4. Levels

Levels are data: text for tiles, or a Tiled file read into the same structure. A mistake stops the start with its place. Every level has a recording that wins it: that proves it can be won.

## 5. Finish

1. `node .github/scripts/game-sim-check.mjs` and the tests, then the build and `node .github/scripts/game-check.mjs` (or `verify --full`). Without the scripts, suggest `/game:setup`.
2. Report: what can be played now, the numbers you chose, what was tested without a screen and what in a browser, and what only a person can judge: fun, difficulty, sound, a real phone.
