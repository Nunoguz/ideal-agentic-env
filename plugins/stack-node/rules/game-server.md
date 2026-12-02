# Game server rules (stack-node)

The server is the only source of truth for every game. Clients send moves; the server decides.

## Authority
- Validate every move with the same engine package the client uses (a workspace package such as `packages/game-engine`). Never re-implement a rule in a handler.
- The server creates games, picks the seed (from a cryptographic source, `crypto.randomInt`) and stores the seed and every accepted move. A finished game can be replayed from that record.
- Game results, rankings and anything of value are computed on the server from the engine's final state, never accepted from a client.

## Hidden information
- Send each player only `viewFor(state, player)`: the filtered view. Opponents' hands, the deck order and the seed never leave the server while the game runs.
- Filter every message, including errors, logs sent to clients, spectator feeds and reconnect snapshots. A rejection reason must not reveal hidden cards.

## Moves
- Every move carries the game id and a sequence number. The player id comes from the authenticated connection (the token checked at connect), never from the payload.
- Check that the player is seated in that game and that it is their turn before calling the engine.
- A move with a sequence number already applied is ignored and answered with the current view (replays are idempotent). A move with a later number than expected is rejected; the client resyncs.
- Apply a move and persist it in one step per game (a transaction or a per-game queue), so two moves for the same game never race.
- Validate the payload shape (zod) before the engine sees it; the engine assumes well-formed input.

## Time and connections
- Turn timers run on the server. When a timer expires the server applies the game's timeout move; a client clock is never trusted.
- A disconnect starts a grace period; after it the server applies the game's rule (forfeit, skip or bot move).
- A reconnect sends the full filtered view and the current sequence number, never a diff the client might have missed.
- Authenticate the WebSocket at connect and re-check on token expiry. Close connections that send malformed frames.

## Abuse and audit
- Rate-limit moves and chat per player and per connection. Cap message size.
- Chat goes through moderation and reporting, and its retention follows the governance data inventory.
- If anything of value depends on results (rankings, prizes, purchases), keep an append-only audit log of game creation, moves, results and admin actions.
