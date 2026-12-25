# game

> **Status:** Experimental, 0.2.0. It becomes stable after a real game has been released with it (ADR-0012, ADR-0037).

Real-time 2D and 2.5D games for the browser, with Phaser, or with Three.js and a fixed camera. The rules of the game run without a screen and repeat exactly from a seed and the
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
| `download` | the files before the start are over the budget |

- **The rule `game-2d.md`,** loaded with the files of the simulation, the scenes and the recordings.

CI proves the check with eleven planted mistakes, one at a time, in a small game made for it (`fixtures/game-web`): a platformer, and a
courtyard shown as an isometric picture and as a 3D scene.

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

`path` can be a list; then every page is played. Phaser is larger than `stack-web`'s limit for one file, so `web.budget.largestChunkKb` has to be raised; `/game:setup` asks you.

The game shows its state at `globalThis.__game` when the address has `?verify`; the `game-build` skill has the code.

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/game:setup` | Installs the rule and both checks, add-only, and helps to describe the game to them. |
| `game-design` | `/game:game-design` | One page: core loop, controls, what is left out, the smallest version that shows whether it is fun. |
| `game-build` | when you ask for a 2D or isometric game, a mechanic, a level, controls or saves | Builds it as a rule without a screen first, then draws it. Code from a tested game. |
| `game-verify` | before a release, when a check fails, or for a bug that is hard to repeat | Runs the checks, plays the game, turns the bug into a recording. |

## Installation

Run `/core:init` or `/core:plugins` and tick `game` together with `stack-web`, or install it by hand:

```bash
claude plugin install game@ideal-agentic-env --scope project
```

Then run `/game:setup` in Claude Code. The reasons behind the decisions: [ADR-0037](../../docs/adr/0037-game-plugin.md),
[ADR-0038](../../docs/adr/0038-2-5d-games.md).

## What it does not cover

- **3D games with free movement and physics, and games in a mobile app.** Planned ([plans/2026-12-expansion.md](../../docs/plans/2026-12-expansion.md) §3.3).
- **Whether the picture is drawn in the right order.** Unit tests of the example prove the method; in your game somebody has to look.
- **A camera that turns, and maps larger than the screen.** The isometric example is still and fits on it.
- **Frame rate, memory, heat and battery.** `game-check` measures the speed of the game in a small window, not how smoothly it is drawn. Look at a real phone.
- **Real-time multiplayer.** Turn-based games have server rules in `stack-node`.
- **Whether it is fun,** too hard or too easy. People have to play it.
- **Cheating.** A score from a browser can be faked. A ranking has to replay the recording on a server; no code for that is shipped.
- **Sound.** The skills say when it may start. The example has none, and no check listens.
- **A gamepad in the hand.** Its mapping has a unit test, `game-check` presses keys only.
- **Other engines.** The checks work with any engine that shows the hook. The code and the traps are Phaser's.
- **Making art and music.** `creative`'s `assets` skill keeps the licence records.
- **Shops, loot boxes, age ratings and children's data.** Lawyers and the stores' rules decide; `growth` and `stack-mobile` have the lists.
