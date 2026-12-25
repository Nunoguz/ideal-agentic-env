# ADR-0037: A game plugin for real-time games

- **Status:** Accepted (package G1 of [the expansion plan](../plans/2026-12-expansion.md); decision E2)
- **Date:** 2026-12-25
- **Supersedes:** decision 8 of [ADR-0018](0018-turn-based-games.md) ("no separate game plugin"), for games with a clock
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0032](0032-appsec-plugin.md), [ADR-0034](0034-3d-and-2-5d-defaults.md)

## Context

ADR-0018 covers turn-based games as rules in stack-mobile and stack-node. A game with a clock has other problems: it runs at another speed
on another screen, keys stay held, a tab in the background goes on, a save is lost after an update, and a bug that a player reports cannot be
repeated. None of the plugins said anything about them. ADR-0034 chose Phaser for 2D by measurement.

## Decision

1. **A new plugin, `game`,** a contract plugin like `appsec`. Version 0.1.0 covers 2D in the browser. 2.5D, 3D, mobile and the rest of the
   checks follow (G2 to G5). It depends on `core` only; its checks expect the build step of `stack-web`.
2. **The simulation is separate from the engine and repeats exactly.** Fixed steps of 1/60 second, plain data, seeded randomness, inputs as bits.
   Then tests need no screen, a bug is a recording, and mobile can later show the same game (ADR-0034, decision 1).
3. **That is law, not advice.** `game-sim-check` in `verify.fast` refuses clocks, chance, inexact mathematics, the page and the engine in
   the folder of the simulation. It reads the code as text, which finds the usual ways and not a determined one.
4. **`game-check` in `verify.full` plays the built game** in the project's own Playwright. It checks what a player would notice and a unit test
   does not see. It imitates screens with 30 and 120 pictures a second, because test machines show 60.
5. **The game shows its state to the check through a small hook, only with `?verify`.** Guessing from pictures would be slow and unsure. The hook
   can read and replay, not change a run. It protects nothing: scores from a browser are never trusted.
6. **No physics engine by default.** Phaser 4.3 changed the behaviour of both of its physics systems. Rules that hang on them end every
   recording with the next update. The reference has the collisions of a platformer in about 60 lines.
7. **The code in the skill is a real game,** `fixtures/game-web`: made for this repository, drawn with shapes, without foreign art. CI builds
   it, plays it in Chromium and WebKit, and plants nine mistakes one at a time; each has to fail in its own check.
8. **Detected from `phaser` only.** PixiJS and Three.js draw much that is no game. Anybody can pick the plugin.
9. **`game-design` is user-only.** What a game should be is the user's, and the skill would otherwise start with every small request.
10. **Experimental** (0.x) until a real game has been released with it.

## What building it showed

- The hash of the end is not enough: with changed gravity the ball landed on the same platform and the recording passed. The state now
  carries a checksum of the way.
- The canvas made the page scroll on a phone in two ways: as an inline element, and with the margins of Phaser's `autoCenter`. CSS centres it now.
- Looking at screenshots found what no check did: touch buttons over the player, and instructions for a keyboard on a phone.

## Consequences

- Every Phaser project meets stack-web's limit of 200 KB for one file, because the engine alone is about 400 KB. `/game:setup` explains it and asks for the higher limit.
- `verify --full` takes about 10 seconds more per browser.
- An existing game whose rules live in scenes gets a note, not an error, until somebody separates them.

## Considered and not done

- **More rules in `stack-web`.** Every website would pay for them.
- **Godot, or an engine with an editor.** Another language and binary scene files. The makers' plugins cover Unity and Unreal (ADR-0035).
- **Vendoring Phaser's own guides.** They are in its npm package, in the version the project uses. The skill points there.
- **Frame rate limits in CI.** Runners draw without a graphics card. Limits for drawing come with G5.
