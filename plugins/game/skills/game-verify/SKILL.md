---
name: game-verify
description: Check a real-time browser game before a release or after a change, and find why it misbehaves - plays the built game in real browsers, replays recordings, and checks speed, frame time, memory leaks, pictures, input, accessibility, pause, saves and phone screens. Use when asked to test, check or play-test the game, when game-check fails, when a recording ends differently, or when players report a bug that is hard to repeat.
---

# Check a game

## 1. Run the checks

1. `node .github/scripts/game-sim-check.mjs`, the tests, the production build, `node .github/scripts/game-check.mjs`. Without the scripts, suggest `/game:setup` and go on by hand with section 3.
2. "NOTHING CHECKED" is not a pass. Propose the settings (`/game:setup`, step 3).

3. Missing settings: propose `limits`, `pictures` and `access` (`/game:setup`, step 3). A picture that is missing is made with `--pictures`. **Look at it** before it is committed: it is what every later run is compared with.
4. No bot in the tests? Suggest one for every level (`game-build`, `references/bots.md`).

## 2. Read a failure

| Check | Usual reason |
| --- | --- |
| `speed` | A step per picture, or the engine's smoothed time. Count real time in whole steps. "Takes too long": drawing is slow, or the machine is busy or has no graphics card; run it alone before you change the game |
| `replay` | Something changes the state outside `step`: a scene, a tween, a physics body, a callback |
| `recordings` | A rule or a number changed. On purpose: raise the rules' number and record again. Otherwise it is a bug |
| `input` | A key the game does not read by `event.code`; nothing lets go on `blur` |
| `pause` | The clock goes on in a hidden tab, or makes up for the time |
| `save` | The save is read without a guard |
| `phone` | The engine centres the canvas with margins, or the canvas is inline: the page gets higher than the screen |
| `tap` | The canvas is shown at another size than it has pixels, or the heights of the tiles are not counted (`game-build`, `references/isometric.md`) |
| `budget` | Copies are not instanced, the far version is not used, a texture is not compressed or too large, a shadow map got sharper (`game-build`, `references/3d-drawing.md`) |
| `frame time` | The scene builds things again in every picture, loops over the whole level, or copies a large state. Profile the place it names. The time of the graphics card is not in it |
| `memory` | A listener, texture, object or physics world of the last run is still held by something. The message says which kind. Look at what a run creates, and who lets go of it |
| `picture` | Look at the picture it saved beside the one that is kept. Changed on purpose: delete the old one, run `--pictures`, look again. Otherwise a thing is missing, moved, or drawn in the wrong order |
| `access` | The menu needs a mouse, the panel for the keys does not store the choice, or nothing asks for reduced motion (`game-build`, `references/accessibility.md`) |
| `start` | A file is missing in the build, or the picture stays empty |

Find the cause before you change anything. Never make a recording or a picture again, widen a budget or limit or remove a key from the settings to get a green run.

## 3. Play it

The scripts cannot see everything. Open the built game in the browser, take screenshots and look at them:
- upright and on its side at phone size: do the buttons cover the player? Can the texts be read?
- start, win, lose, pause, go on, play again. Reload in the middle.
- the menu with the keyboard only, and the first instructions: do they fit the device?
- with reduced motion: does anything still sway, shake or flash? Without sound: is anything missed?
- `node .github/scripts/game-check.mjs --look <folder>` writes the kept moments large and without colour. Can friend, enemy and goal still be told apart? Is the text readable?
- 2.5D: walk behind and in front of everything that is high, along edges and up and down. Is anything painted over? `picture` sees it only in the moments you chose: add one where the player is behind something high.
- in the app: go to the home screen in the middle of a run, end the app, come back. Is the run offered again, and is it the same? Press back on Android while playing and in the menu. `game-check` does not see the app: use its release build (`game-build`, `references/mobile-app.md`, section 6).
- 3D: turn the camera all the way round in corners and under roofs. Does it look into a wall? Walk up and down every slope, stair and platform, push things into corners, jump at every edge. Can the player get stuck?

## 4. A bug that is hard to repeat

1. Get a recording: with `?verify` in the address, `copy(JSON.stringify(__game.recording()))` in the console right after it happened.
2. Play it without a screen and stop at the step where the state goes wrong. The same recording shows the same bug every time.
3. Write the smallest test for the rule, fix the rule, and keep the recording in `test/replays` with its new hash.

If the recording does not show the bug, the bug is in drawing, input or the engine, not in the rules.

## 5. Report

What passed in which browsers, what failed and why, the bugs you found by playing, and what nobody has checked: a real phone (heat, frame rate, sound), a gamepad in the hand, and whether it is fun.
