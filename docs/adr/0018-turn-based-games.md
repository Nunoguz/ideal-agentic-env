# ADR-0018: Turn-based game support in stack-mobile and stack-node

- **Status:** Accepted. Still an experimental part of stack-mobile 1.x ([ADR-0017](0017-stack-mobile-e2e-and-releases.md), amendment)
- **Date:** 2026-12-02
- **Superseded in part by:** [ADR-0037](0037-game-plugin.md) (decision 8, for games with a clock)
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0010](0010-stack-contract-v2.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0015](0015-plugin-evals.md), [ADR-0017](0017-stack-mobile-e2e-and-releases.md)

## Context

Teams using this marketplace build turn-based 2D games inside React Native apps (chess, card games such as Uno), and expect bigger games later. Nothing in the marketplace told Claude how such a game should be built, and the usual failures are expensive to find late:

- **Correctness and fairness.** Game rules spread across React components and server handlers drift apart. A client that decides legality can be cheated; a global `Math.random` makes a reported bug impossible to reproduce.
- **Hidden information.** A server that sends the whole state lets any player read the opponent's hand or the deck order from the network.
- **Feel and access.** A board that re-renders on every move drops frames on mid-range Android devices; drag-only moves exclude screen reader and switch users; colour-only cards exclude colour-blind players.
- **Store and law.** Paid randomness (loot boxes), chat and children's data each carry store and legal duties. GPL engines (Stockfish is GPL-3.0) cannot ship inside a closed-source store app.

The owner decided that **online multiplayer is server-authoritative from day one** (plan §11, question 3). Local and hot-seat play remain possible, but the rules are written for online play first.

## Decision

1. **A pure, deterministic engine shared by client and server.** Game logic lives in one TypeScript module or workspace package (`packages/game-engine`, or `src/game/engine/` in a single app) with a small API: `initialState(config, seed)`, `applyMove(state, move)` returning the next state or a rejection, `legalMoves(state)`, `isTerminal(state)`, `score(state)`, and `viewFor(state, player)` for games with hidden information. No React, no network, no clocks and no global randomness; state is serializable JSON.
2. **Seeded randomness.** Shuffling and dealing use a seeded PRNG carried in the state, never `Math.random`. The same seed and moves always reproduce the same game, so a stored game is a replay and a bug report is a test.
3. **Server-authoritative multiplayer.** The server validates every move with the same engine package the client uses and is the only source of truth. The client renders state and sends moves; optimistic moves roll back when the server rejects them. The server sends each player a view filtered for them, so hidden information never leaves it. Moves carry the game id, a sequence number, and the player id from the auth token (never from the payload); duplicates are ignored and out-of-order moves are rejected. Timers, disconnects and reconnects are handled on the server.
4. **Rules as profiles, not a new plugin.**
   - `stack-mobile` gains `rules/game.md` as profile `game` (engine, randomness, UI, performance, feel, accessibility, store and law, licences). It is a **repo-scoped** profile: its rules load for every TypeScript file in the repository, because the engine package, which most needs the purity rules, usually has no React Native dependency of its own. It is detected from game libraries (`chess.js`, `boardgame.io`, `react-native-game-engine`), or from engine files (`**/game-engine/**/*.ts`, `**/game/engine/**/*.ts`, `**/game/**/engine*.ts`) in a repository that also has `react-native`.
   - `stack-node` gains `rules/game-server.md` as profile `game-server`, detected per package from a WebSocket library (`ws`, `socket.io`, `@fastify/websocket`, `@nestjs/websockets`) together with the same engine files.
   - Both can be opted into with setup's existing `--profiles` flag (`/stack-mobile:setup --profiles game`, `/stack-node:setup --profiles game-server`). Setup is add-only, so this adds the rule without removing the others.
5. **New skill `game-engine` (model-invocable, stack-mobile).** It scaffolds the engine with the API above and a seeded PRNG, then writes property tests with `fast-check` (invariants such as "cards are conserved", "an illegal move is never accepted", "the game always terminates") and replay tests (recorded seed and moves reproduce the same final state). Patterns for state shape, validation, undo and turn order for 2–N players live in `references/engine-patterns.md`. `fast-check` is added as a dev dependency under the stack's npm dependency rules (cooldown, lockfile).
6. **Deterministic E2E.** `e2e-flow` documents how to play a whole game in a Maestro flow: a debug-only deep link or launch argument sets the seed. It must never be reachable in a production build; in online play the seed belongs to the local test server, not the client.
7. **Motion and touch feedback for every app.** `design`'s `ui.md` gains a short section (reduced motion, feedback within 100 ms, haptics and sound as options). It is not game-specific.
8. **No separate game plugin and no game engine stack.** A turn-based 2D game in React Native is an app with a pure module and a WebSocket server; it needs rules, not a new plugin. When a project adopts a game engine (Unity, Godot), Unity's official Claude Code plugin is the recommendation then, optional and not vendored (admission policy). That will get its own ADR.

## Detection choices

- `@shopify/react-native-skia` is **not** a game signal. Many apps use Skia for charts and graphics, and a repo-scoped profile on a false positive would put game rules into every TypeScript file of a non-game app. The rule recommends Skia for boards with many animated pieces; a Skia game is detected from its engine files or opted in with `--profiles`.
- A bare `**/engine/**/*.ts` is too generic (rules engines, search engines). The file globs require `game` in the path.

## Consequences

- Projects that match the detection get one more path-scoped rule file on the next `/stack-mobile:setup` or `/stack-node:setup`. Always-on context grows only by the `game-engine` skill description.
- The engine API is a recommendation in rules and a skill, not enforced in CI. A project that wants it enforced can add a lint rule (for example `no-restricted-globals` for `Math.random` and `Date.now` in the engine package).
- Nothing here was verified on a real device or against a real game server in this repository: the 60 fps budget, haptics and the reconnect flow need a trial in a real app.

## Considered and not done

- **Local and hot-seat first.** The owner chose online from day one. The engine is still pure, so hot-seat play needs no change to it.
- **`boardgame.io` as the required framework.** It is a good fit for some games, but requiring it would tie every project to one library's server and state model. The rules describe the shape; a project may use it.
- **A `game` plugin.** See decision 8.
