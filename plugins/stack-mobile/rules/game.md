# Turn-based game rules (stack-mobile)

Multiplayer is server-authoritative: the server decides, the client renders. `/stack-mobile:game-engine` scaffolds and tests the engine.

## Engine
- Game logic lives in one pure TypeScript module or workspace package (`packages/game-engine`, or `src/game/engine/`), shared by the app and the server: `initialState(config, seed)`, `applyMove(state, move)` (the next state, or a rejection with a reason), `legalMoves(state)`, `isTerminal(state)`, `score(state)`, and `viewFor(state, player)` when the game hides information.
- No React, no network, no storage, no clocks (`Date.now`, timers) and no `Math.random` in the engine. Time limits are inputs (a `timeout` move the server sends), not reads.
- State is plain serializable JSON: no classes, `Map`, `Set` or functions. `applyMove` never mutates its input.
- Every rule of the game is in the engine. A rule written in a component or a server handler is a bug waiting to drift.

## Randomness
- Shuffling and dealing use a seeded PRNG whose state lives in the game state, never a global generator. The same seed and moves always reproduce the same game.
- Store the seed and the move list with every finished game. That record is the replay, the dispute evidence and the bug report.
- In online play the server picks the seed and keeps it secret until the game ends; a client that knows the seed knows the deck.

## UI
- The UI renders state and sends moves. It never decides legality: it highlights `legalMoves(state)` and lets the server confirm.
- An optimistic move shows at once and rolls back, with a short explanation, if the server rejects it.
- The UI renders the player's view (`viewFor`), never the full state, even in a local build.

## Performance
- Gestures and animations run on the UI thread (`react-native-gesture-handler`, `react-native-reanimated`). No `setState` per animation frame.
- Memoize per cell or card (`React.memo` keyed by a stable id, selectors per piece) so a move re-renders only what changed.
- Use `@shopify/react-native-skia` when a board has many animated pieces.
- Budget: 60 fps on a mid-range Android device during a move animation. Measure in a release build, not in development mode.

## Feel
- Every touch gets visible feedback within 100 ms (a pressed state, a lifted piece), before any network round trip.
- Haptics (`expo-haptics`) and sound (`expo-audio`) each have a setting to turn them off, and are never the only signal.
- Honour reduced motion (`useReducedMotion`, `AccessibilityInfo.isReduceMotionEnabled`): shorten or remove move animations, keep the result visible.

## Accessibility
- Every cell and card has an accessibility label that states what it is ("e4, white knight", "red 7") and its state (selected, legal target).
- Every move works without drag and drop: tap the source, then tap the target. Drag is an extra, never the only way.
- Colour is never the only signal: card colours also carry a symbol or letter, and highlights also change shape or border.
- Colours and contrast come from the design tokens and meet WCAG AA, including the highlight on a selected piece.

## Store and law
- No loot boxes or paid randomness without checking the app store rules and local gambling law for every target country first.
- Set the age rating for what the game contains (chat, purchases, simulated gambling).
- Digital purchases go through the store's in-app purchase system.
- Chat needs moderation, blocking and reporting before it ships. Children's data goes through the governance plugin (consent, retention).

## Licences
- Check the licence of every engine, library and asset (pieces, card art, sounds, fonts) before adding it.
- GPL code (for example Stockfish) cannot ship inside a closed-source store app. Run such an engine on the server, or use a permissively licensed alternative.
