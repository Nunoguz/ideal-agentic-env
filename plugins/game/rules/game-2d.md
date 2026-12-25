# Real-time games in the browser

For games with a clock. A turn-based game (chess, cards) follows stack-mobile's `game.md`.

## Simulation
- The rules of the game live in `src/sim`: plain TypeScript, no engine, no page. `game-sim-check` in `verify --fast` fails on clocks, `Math.random`, `Math.sin` and the like, and imports from outside.
- One step is a fixed 1/60 second. The state is plain data. Randomness comes from a seeded generator whose state is in the state.
- The same seed and inputs give the same run in every browser and in Node. A bug report is a recording; a fixed bug leaves its recording in `test/replays`.
- A scene reads the state and draws it. It never changes it, and no rule lives in an engine callback, a tween or a physics body.
- Every level is won by a bot in the tests, with several seeds. A level that nobody can finish does not reach a player.
- Never make a recording again to turn a test green. First say which rule changed, then raise the number of the rules.

## Time
- Count the time that passed, never the pictures. Drop what a slow device cannot catch up with.
- Pause in a hidden tab and when the window loses the focus. The player continues by a press, not by coming back.

## Input
- Keyboard (`event.code`, not the letter), touch buttons and gamepad become the same few inputs before they reach the simulation.
- Let go of everything on `blur` and in a hidden tab. A press shorter than a step still counts once.
- Touch targets are at least 48 px, stand beside the action, and never cover the player.

## 2.5D
- The simulation counts in tiles and levels. How they are projected is a matter of the scene.
- One function finds the tile under a pointer. It counts the heights and the shown size of the canvas, and a test takes every tile there and back.
- What is drawn first follows from who hides whom, not from `x + y`, as soon as there are heights or things between two tiles.

## 3D
- Physics belongs to the simulation: Rapier with a fixed step, bodies created in a fixed order, read back into plain data after each step, freed at the end of a run. The drawing asks it questions and changes nothing.
- The input of a step is a direction on the map. The camera belongs to the drawing.
- What is drawn and what is solid come from the same model. Solid things are boxes and simple shapes.
- The camera never stands in a wall, and moves only when the player moves or turns it.
- Keep `game.check.budget` for draw calls, triangles and texture memory. Copies are instances, textures are compressed, shadows of still things are drawn once.

## In a mobile app
- The app shows the web game as one file of its own. It opens no other address, and checks every message of the page.
- Saves are kept by the app, not by the web view. The run is stored at every pause and offered again.
- Leaving the app pauses the game. The first press on "back" pauses, the second one leaves.

## Saves
- A save has a version and a migration from every older one. A damaged save is kept aside, a newer one is not overwritten, blocked storage does not stop the game.
- A score in the browser can be faked. A ranking replays the recording on the server.

## Everyone can play
- Menus, texts and scores are HTML, not canvas text. Colour or sound is never the only signal.
- Players can choose their keys. The menu works with the keyboard alone.
- Honour `prefers-reduced-motion`: no shake, no flashing, no camera swings. Nothing flashes more than three times a second.
- Sound starts after the first press, has a volume of its own, and the game is playable without it.

## Content and law
- Names, characters, levels, art and music are original or licensed. Record source and licence of every file you did not make here.
- No paid randomness before the store rules and the law of each target country were checked.
