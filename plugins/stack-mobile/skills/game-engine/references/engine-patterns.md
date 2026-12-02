# Engine patterns for turn-based games

## The API

```ts
export type PlayerId = string;

export interface Config { players: PlayerId[]; variant?: Record<string, boolean | number>; }

export type Rejection = { ok: false; reason: "not-your-turn" | "illegal-move" | "game-over" | "bad-move" };
export type Result = { ok: true; state: State } | Rejection;

export function initialState(config: Config, seed: Rng): State; // calls rngFromSeed(seed)
export function applyMove(state: State, move: Move): Result;
export function legalMoves(state: State): Move[];
export function isTerminal(state: State): boolean;
export function score(state: State): Record<PlayerId, number>;
export function viewFor(state: State, player: PlayerId | "spectator"): View; // games with hidden information
```

- `Move` is a discriminated union and always names its player: `{ type: "play"; player: PlayerId; card: CardId } | { type: "draw"; player: PlayerId } | { type: "timeout"; player: PlayerId }`. The server fills `player` from the authenticated connection, never from the client's payload.
- Rejection reasons are a small fixed set, so a reason never leaks hidden state ("illegal-move", not "that card is not in your hand, you hold ...").
- When `legalMoves` is expensive (chess), keep a separate `isLegal(state, move)` for `applyMove`, and a property test that both agree.

## State shape

```ts
interface State {
  version: 1;               // bump on shape changes; stored games keep the version they were played with
  config: Config;
  rng: Rng;                 // the generator state, advanced by every random step
  turn: number;             // index into config.players
  direction: 1 | -1;        // turn order
  seq: number;              // moves applied so far; the server's sequence number
  phase: "playing" | "finished";
  // game data: board, hands, draw pile, discard pile, direction, pending effects ...
}
```

- Plain JSON only: arrays and objects, ids as strings or numbers. No classes, `Map`, `Set`, `Date` or `undefined` values (they do not survive `JSON.stringify`).
- Cards and pieces have stable ids (`"r7a"`, `"r7b"` for two red sevens). The UI keys its memoized components by these ids.
- Derived values (whose turn, legal targets) are computed, not stored, unless they are expensive.
- Pending effects are state, not control flow: "the next player draws two" is `pendingDraw: 2`, resolved by the next move.

## Seeded randomness

The generator state lives in the game state, so `applyMove` stays pure and a replay reproduces every shuffle. This is sfc32 with a 128-bit state: a 32-bit seed could be brute-forced from the first cards a player sees.

```ts
export type Rng = [number, number, number, number];

/** One step of sfc32: a value in [0, 1) and the next generator state. Pure. */
export function nextRandom(rng: Rng): [number, Rng] {
  let [a, b, c, d] = rng;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return [(t >>> 0) / 4294967296, [a, b, c, d]];
}

/** A generator from four 32-bit words. Warms up so similar seeds diverge. */
export function rngFromSeed(seed: Rng): Rng {
  let rng: Rng = [seed[0] | 0, seed[1] | 0, seed[2] | 0, seed[3] | 0];
  for (let i = 0; i < 15; i++) rng = nextRandom(rng)[1];
  return rng;
}

/** An integer in [0, n). */
export function randomInt(rng: Rng, n: number): [number, Rng] {
  const [r, next] = nextRandom(rng);
  return [Math.floor(r * n), next];
}

/** Fisher-Yates shuffle. Returns a new array and the next generator state. */
export function shuffle<T>(items: readonly T[], rng: Rng): [T[], Rng] {
  const out = items.slice();
  let state = rng;
  for (let i = out.length - 1; i > 0; i--) {
    let j: number;
    [j, state] = randomInt(state, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return [out, state];
}
```

- The server draws the seed with `crypto.randomInt(0, 2 ** 32)` four times and keeps it secret until the game ends. Tests use fixed seeds.
- sfc32 is for fair shuffles, not secrets: never derive tokens or keys from it.
- Reshuffling the discard pile into the draw pile uses the same `rng` from the state, so it replays too.

## Move validation

1. `phase` is `"playing"`, otherwise `game-over`.
2. `move.player` is the player whose turn it is (or a player allowed to act out of turn by the rules, such as a challenge), otherwise `not-your-turn`.
3. The move is in `legalMoves(state)` (or passes `isLegal`), otherwise `illegal-move`.
4. Apply it to a copy: resolve its effects, advance `turn` and `seq`, check for the end and set `phase`.

The server checks the message shape (zod), the sequence number and the seat before step 1; the engine assumes a well-formed `Move`.

## Turn order for 2–N players

```ts
const next = (state: State, steps = 1) => {
  const n = state.config.players.length;
  return (((state.turn + steps * state.direction) % n) + n) % n; // direction: 1 or -1
};
```

- Skips advance two steps; a reverse flips `direction` (with two players a reverse acts as a skip in Uno, a variant to confirm with the user).
- Players who leave or are eliminated stay in `config.players` and are marked `out`; `next` skips them, so ids and indexes in stored moves stay valid.
- Simultaneous phases (everyone passes three cards) collect one move per player into a pending map and resolve when all have arrived; the order they arrive in never changes the result.

## Hidden information

```ts
export function viewFor(state: State, player: PlayerId | "spectator"): View {
  return {
    ...publicPart(state),
    myHand: player === "spectator" ? [] : state.hands[player],
    handSizes: Object.fromEntries(Object.entries(state.hands).map(([p, h]) => [p, h.length])),
    drawPileSize: state.drawPile.length,
    // never: other hands, the draw pile order, rng
  };
}
```

A property test checks, for random games, that no card id from another player's hand or the draw pile appears anywhere in `JSON.stringify(viewFor(state, p))`.

## Undo

- Local and practice games: undo is replaying the move list without its last move from the initial state (`moves.slice(0, -1).reduce(...)`). Keep the move list; never keep mutable snapshots.
- Online games: undo is a move (`{ type: "undo-request" }` and an opponent's accept), decided by the server like any other move. A client never rewinds on its own.

## Replay fixtures

```json
{ "config": { "players": ["a", "b"] }, "seed": [1, 2, 3, 4], "moves": [{ "type": "draw", "player": "a" }], "final": { "...": "the expected State" } }
```

The replay test folds `applyMove` over `moves` from `initialState(config, seed)`, asserts every move was accepted, and compares the result with `final`. When a shape change makes old fixtures fail, bump `version` and migrate them deliberately; never regenerate `final` to make a test pass without reading the difference.
