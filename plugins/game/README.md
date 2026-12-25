# game

> **Status:** Experimental, 0.5.0. It becomes stable after a real game has been released with it (ADR-0012, ADR-0037).

Real-time 2D, 2.5D and 3D games for the browser, and the same game in a mobile app (Expo), with Phaser, or with Three.js and Rapier for physics. The rules of the game run without a screen and repeat exactly from a seed and the
inputs, so a bug is a recording and not a story.

For turn-based games (chess, cards) use `stack-mobile`'s `game-engine` and `stack-node`'s server rules. For a scene on a product page use
`creative`. For large 3D games `/core:plugins` offers the makers' plugins for Unity and Unreal.

## What it does

- **`game-sim-check`** runs in `verify --fast`. It fails when the folder of the simulation uses a clock, `Math.random`, `Math.sin`,
  `**` and other mathematics that browsers round differently, the page, the engine, or code from outside.
- **`game-check`** runs in `verify --full` after the build and plays the game in real browsers:

| Check | Fails when |
| --- | --- |
| `start` | the console has an error, a file is missing, or the picture is empty |
| `speed` | the game is faster or slower with 30 or 120 pictures a second |
| `input` | a key does nothing, or stays held after the window lost the focus |
| `pause` | time passes in a hidden tab, or is made up for afterwards |
| `replay`, `recordings` | the run on the screen, or a stored recording, ends differently when it is played again |
| `save` | a damaged save stops the game |
| `phone` | the picture is cut off, or the page scrolls, upright or on its side |
| `tap` | a tap on the picture reaches another tile than the one that is seen there (when the game names what can be tapped) |
| `budget` | a picture along a recording needs more draw calls, triangles or texture memory than allowed (3D) |
| `frame time` | the game's own work for one picture takes longer than the limit |
| `memory` | every run leaves something behind: memory, WebAssembly, textures, listeners (Chromium) |
| `picture` | a chosen moment of a recording does not look as it did |
| `access` | the menu needs a mouse, a chosen key is not kept, or nothing asks for reduced motion |
| `download` | the files before the start are over the budget |

- **The rule `game-2d.md`,** loaded with the files of the simulation, the scenes and the recordings.

CI proves the check with 22 planted mistakes, one at a time, in a small game made for it (`fixtures/game-web`): a platformer, a
courtyard shown as an isometric picture and as a 3D scene, and a ruin in 3D with physics.

### Settings

```json
"game": {
  "sim": ["src/sim"],
  "check": {
    "start": "npm run preview",
    "url": "http://127.0.0.1:4173",
    "path": "/",
    "begin": "#start",
    "keys": ["ArrowRight", "Space"],
    "replays": "test/replays",
    "saveKey": "my-game",
    "browsers": ["chromium", "webkit"],
    "downloadKb": 700
  }
}
```

`path` can be a list; then every page is played, and `downloadKb` can have a number for each. A 3D game adds
`"budget": { "drawCalls": 100, "triangles": 200000, "textureMb": 64 }`, and `"simImports": ["@dimforge/rapier3d-compat"]` beside `sim` when it uses Rapier. Phaser is larger than `stack-web`'s limit for one file, so `web.budget.largestChunkKb` has to be raised; `/game:setup` asks you.

The last three are optional and need `show()` in the hook, or a panel for the keys:

```json
"limits": { "frameMs": 6, "memoryMb": 100 },
"pictures": { "folder": "test/pictures", "at": ["first-level@300"] },
"access": { "remap": ["#keys summary", "#keys button"], "motion": true }
```

`game-check.mjs --pictures` makes missing pictures, `--look <folder>` writes them large and without colour.

The game shows its state at `globalThis.__game` when the address has `?verify`; the `game-build` skill has the code.

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/game:setup` | Installs the rule and both checks, add-only, and helps to describe the game to them. |
| `game-design` | `/game:game-design` | One page: core loop, controls, what is left out, the smallest version that shows whether it is fun. |
| `game-build` | when you ask for a 2D, isometric or 3D game, a mechanic, a level, controls or saves, or for the game in an app | Builds it as a rule without a screen first, then draws it. Code from a tested game. |
| `game-verify` | before a release, when a check fails, or for a bug that is hard to repeat | Runs the checks, plays the game, turns the bug into a recording. |

## Installation

Run `/core:init` or `/core:plugins` and tick `game` together with `stack-web`, or install it by hand:

```bash
claude plugin install game@ideal-agentic-env --scope project
```

Then run `/game:setup` in Claude Code. The reasons behind the decisions: [ADR-0037](../../docs/adr/0037-game-plugin.md),
[ADR-0038](../../docs/adr/0038-2-5d-games.md), [ADR-0039](../../docs/adr/0039-3d-games-on-the-web.md), [ADR-0040](../../docs/adr/0040-games-in-a-mobile-app.md).

## What it does not cover

- **Games in a mobile app on a real phone.** The example ran as a release build on an iOS simulator and an Android emulator. Frame rate, heat, battery and
  the stores' review are not tried. `game-check` plays the website, not the app.
- **Games drawn by React Native itself** (Skia, WebGPU). Rapier does not run there (ADR-0034).
- **Whether the picture is right at every moment.** `picture` compares the moments you chose. Somebody has to look at them once, and at the rest.
- **Isometric maps that turn or are larger than the screen.** The example is still and fits on it.
- **Characters with a skeleton and their animations.** The 3D example has a simple figure. The skill says where animations belong, no code is tested.
- **Large worlds** that load while playing, vehicles, ragdolls, water, and enemies that find their way in 3D.
- **Whether the 3D camera is pleasant.** Tests cover walls, stairs and direction. Only a person can say whether it makes sick.
- **The graphics card, a real phone's frame rate, heat and battery.** `frame time` is the game's own work on the machine that runs the check. Leaks are looked for in Chromium only, and small ones (under about 1 KB for each picture) are not found.
- **Most of accessibility.** Scripts see keys, focus and whether reduced motion is asked for. Flashing, subtitles, colours and how hard it is are for people to check.
- **Real-time multiplayer.** Turn-based games have server rules in `stack-node`.
- **Whether it is fun,** too hard or too easy. People have to play it.
- **Cheating.** A score from a browser can be faked. A ranking has to replay the recording on a server; no code for that is shipped.
- **Sound.** The skills say when it may start. The example has none, and no check listens.
- **A gamepad in the hand.** Its mapping has a unit test, `game-check` presses keys only.
- **Other engines.** The checks work with any engine that shows the hook. The code and the traps are Phaser's.
- **Bots for games with physics.** Their state cannot be copied, so somebody writes the way down once.
- **Making art and music.** `creative`'s `assets` skill keeps the licence records.
- **Shops, loot boxes, age ratings and children's data.** Lawyers and the stores' rules decide; `growth` and `stack-mobile` have the lists.
