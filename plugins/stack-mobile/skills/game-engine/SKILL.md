---
name: game-engine
description: Write the rules engine of a turn-based game (chess, Uno, other card or board games) as a pure, seeded TypeScript module shared by app and server, with property and replay tests. Use when asked to implement a game's rules or logic.
---

# Write a turn-based game engine

This skill is experimental: its patterns have not been tried in a game on a device yet.

The engine is the single place the game's rules live. The app renders it, the server enforces it (server-authoritative multiplayer), and tests prove it. Follow the `game.md` rule; read `references/engine-patterns.md` before writing code.

## 1. Find or create the engine

- Look for an existing engine (`packages/game-engine`, `src/game/engine/`, imports of `chess.js` or `boardgame.io`). Extend it rather than starting a second one.
- In a monorepo with a server, create a workspace package `packages/game-engine` that both the app and the server import. In a single app, use `src/game/engine/`. Ask before adding a workspace package.
- Write down the rules first, in a short `RULES.md` next to the engine: players, setup, turn order, legal moves, special cases, end and scoring. Ask the user about every variant the rules leave open (house rules, stacking draw cards in Uno, draw by repetition in chess). Never guess a rule.

## 2. Write the pure API

Implement the API from `references/engine-patterns.md`: `initialState(config, seed)`, `applyMove(state, move)`, `legalMoves(state)`, `isTerminal(state)`, `score(state)`, and `viewFor(state, player)` when the game hides information.

- Types first: `State`, `Move` (a discriminated union), `PlayerId`, `Rejection`. State is plain JSON.
- Randomness only through the seeded PRNG kept in the state (the reference has one). No `Math.random`, `Date.now`, timers, network, storage or React anywhere in the engine.
- `applyMove` validates against the same logic as `legalMoves`, returns a new state and never mutates its input. An illegal move returns a rejection with a reason that reveals no hidden information.
- A licensed engine such as chess.js can sit behind this API. Check its licence first; GPL code stays on the server.

## 3. Write the tests

Use the project's test runner (jest-expo in the app, or the runner the workspace already has).

- **Property tests** with `fast-check`. If it is missing, ask before adding it as a dev dependency (`npm-dependencies.md`: cooldown, lockfile, exact version). Generate random seeds and random sequences of moves picked from `legalMoves`, and check invariants: cards or pieces are conserved; every move from `legalMoves` is accepted and every other move is rejected; the state survives a JSON round trip; the same seed and moves give the same state; the game always terminates within a bound; `viewFor` never contains another player's hidden cards.
- **Replay tests**: recorded games as JSON (`{ config, seed, moves, final }`) under `__fixtures__/replays/`. Each must reproduce `final` exactly. Add one for every bug fixed, and cover each special rule.
- **Example tests** for the rules a player would argue about (castling, en passant, a reverse with two players).

Run the tests twice. They must pass both times with the same results.

## 4. Connect it

- The app renders `viewFor(state, me)` and sends moves; it shows `legalMoves` as hints and never decides legality itself.
- The server (stack-node's `game-server.md`) validates every move with this package. If the project has no server yet, say that online play needs one and that the server must import this package, not copy it.

## 5. Report

List the files, the rules you implemented and the variants the user chose, the invariants covered by property tests, the replay fixtures, the test results, and anything not covered (for example: no server yet, UI not wired).
