---
name: setup
description: Wire game into the current project - the check that keeps the simulation repeatable, the check that plays the built game in a browser, and a path-scoped rule. Add-only. Use only when the user runs /game:setup or explicitly asks to set up the game checks.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b]"
---

# Set up the game checks

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file you own. Run `/core:init` first. The project also needs `stack-web` and its setup: that brings the build step, the typecheck and the browsers in CI.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`, passing on `--refresh` if the user gave it. Show the user every `create`, `merge`, `update` and `skip` line and the notes. Ask them to confirm.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- the rule `.claude/rules/game/game-2d.md`, loaded with files of the simulation, the scenes and the recordings,
- `.github/scripts/game-sim-check.mjs` and a `game simulation` step in `verify.fast`,
- `.github/scripts/game-check.mjs` and a `game check` step in `verify.full`.

## 3. Describe the game

Both checks need the `game` block in `.claude/ideal-agentic-env.json`. The file is protected: propose the block from the code, ask, write it.

- `sim`: the folders of the simulation. Default `src/sim`. An existing game without such a folder: leave it out, say that nothing is checked, and offer the `game-build` skill to separate the rules from the scenes.
- `check`: how the built game is started and played. `start` serves the **production** build on a port of its own, `begin` is the selector of the start button, `keys` are the keys that must work (`KeyboardEvent.code`), `replays` the folder of recordings, `saveKey` the localStorage key, `path` the page or a list of pages, `downloadKb` a budget a little above today's size (one number, or one for each path).
- `budget`: for 3D, `drawCalls`, `triangles` and `textureMb`, a little above what the level needs today. It needs recordings and `cost()` in the hook.
- `limits`: `frameMs`, the game's own work for one picture on the machine that runs the check (measure first and set it a little above; a phone is several times slower, and at 60 pictures a second it has 16 ms for everything), and `memoryMb`. Both need recordings and `show()` in the hook. Leaks are looked for as soon as `show()` is there.
- `pictures`: a folder and two or three moments as `"recording@step"`. Choose those in which much is seen, or something stands behind something else. Then run the check with `--pictures`, look at each file together with the user, and commit them.
- `access`: `remap`, the clicks until the game waits for a new key, and `motion`, when anything sways, shakes, zooms or flashes.
- `simImports`: packages the simulation may use. In 3D that is `@dimforge/rapier3d-compat`. Nothing else without a recording that ends the same in every browser.
- `browsers`: `chromium` alone is quick. Add `webkit` when the game is meant for iPhones: stack-web's CI step installs it too.

**stack-web's bundle budget** allows 200 KB for the largest file, and Phaser alone is about 400 KB (gzip). The first `verify --full` fails for that. When the page is the game, propose `web.budget.largestChunkKb` a little above the build's size in the same file, with this reason, and let the user decide. `totalJsKb` counts the JavaScript of all pages together: a game with several pages, or with Three.js and Rapier beside Phaser, can need more there, too. Wasm files count only in `downloadKb`. When the game is one part of a site, load it only on its page instead, as a lazy chunk.

`game-check` reads `globalThis.__game`, which the game shows only with `?verify` in the address. If it is missing, add it from the `game-build` skill (`references/verify-hook.md`).

`@playwright/test` must be a dev dependency. Ask before adding it.

## 4. Run

`node .github/scripts/game-sim-check.mjs`, then build and `node .github/scripts/game-check.mjs`. Expect findings in an existing game. Fix the game, not the settings.

## 5. Report

Say what is checked now, in which browsers, and what is not: whether the game is fun, how fast it runs on a real phone, how it sounds.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites the rule file and updates both scripts if nobody edited them (ADR-0008). A script that was edited by hand shows as `skip`:
1. Show the difference: `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>`.
2. Ask the user. Only on their yes, re-run with `--adopt <path>`.
