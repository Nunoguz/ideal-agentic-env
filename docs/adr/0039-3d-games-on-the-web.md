# ADR-0039: 3D games on the web: physics in the simulation, the level from one model, budgets in the check

- **Status:** Accepted (package G3 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-25
- **Related:** [ADR-0034](0034-3d-and-2-5d-defaults.md), [ADR-0037](0037-game-plugin.md), [ADR-0038](0038-2-5d-games.md)

## Context

ADR-0034 chose Three.js and Rapier for 3D games on the web. ADR-0037 asks for a simulation that repeats exactly and imports nothing. A physics engine is a
large import with memory of its own, a 3D level is made in another program, and a 3D picture can become too expensive without anybody noticing on a fast computer.

## Decision

1. **Rapier is part of the simulation,** the only package that is named in `simImports`. The state stays plain data; the physics stands beside it and is read
   back after each step. One recording of 2 153 steps ends with the same hash in Node, Chromium, WebKit and Firefox.
2. **Tests use `@dimforge/rapier3d-compat`, the browser gets `@dimforge/rapier3d`** by an alias. Measured for 0.21.0 (gzip): 1 617 KB against 1 239 KB.
   Version 0.19.3 is about half as large, but we take the version that is maintained.
3. **The character controller is used around its weak points,** all measured: with gravity in the wish it stands still in 1 to 5 % of the steps on the ground;
   on a kinematic platform it keeps 0.2 of 1.5 m/s; a speed read back from its movement is lost at every stair and crate. So nothing pulls down on the
   ground, a platform has a second, fixed body for the character, and only what really stopped the player takes speed away.
4. **The input of a step is a direction on the map.** The camera is no part of the rules, and a recording does not depend on it.
5. **One `.glb` is the source of a level.** A tool in the project makes numbers for the rules and a small file for drawing. Names say what is solid,
   because names survive every export and custom properties do not. A test fails when the numbers are older than the model.
6. **`game-check` compares draw calls, triangles and texture memory with a budget** along the recordings, in four directions once a second. These
   numbers are the same on every machine; a frame rate is not, and a CI runner has no graphics card. They do not see the cost of pixels.
7. **The game draws fewer pixels when a device cannot keep up,** and takes that back when it does not help. Without a graphics card the first version of the level
   showed 2 to 3 pictures a second with four windows open, and CI failed. With software drawing on slow cores the change brings a phone-sized window from 16 to 46
   pictures a second. `game-check` opens its windows one by one on such a machine.
8. **The figure is simple.** Skinned characters are described, not tested.

## Alternatives

- **React Three Fiber** for the game: its physics starts before the scene is ready, and every run differed (ADR-0034). It stays with `creative`.
- **Our own collisions:** enough for boxes, not for slopes, platforms and pushed crates. The references say that small games may not need an engine.
- **Reading the `.glb` in the simulation:** a loader in every test, and a level that changes with the drawing.
- **A visual level editor** in the project: Blender and others do it better.

## Consequences

- An update of Rapier can change every recording. It is a change of the rules.
- The page of a 3D game downloads about 1.6 MB before the start, most of it Rapier. Other pages do not load it.
- Not tried: a real phone, a level from a real Blender file (the example's model is written by a script), a large level, a game other than the example.
- Mobile apps follow in G4.
