# ADR-0040: Games in a mobile app: one file inside the app, and a run that can be continued

- **Status:** Accepted (package G4 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-25
- **Related:** [ADR-0034](0034-3d-and-2-5d-defaults.md), [ADR-0037](0037-game-plugin.md), [ADR-0039](0039-3d-games-on-the-web.md)

## Context

ADR-0034 measured that a game with physics runs on phones as the web game in a WebView, because React Native's JavaScript engine has no WebAssembly. Open were
how the files get into the app, where saves live, and what happens when the phone interrupts the game, turns, or ends the page.

## Decision

1. **The app contains the game as one HTML file** (7.6 MB in the example), given to the WebView as text. It loads nothing, so it needs no server, no
   access to files and no network permission, and a content security policy forbids every address. The example's app has no `INTERNET` permission.
2. **Saves belong to the app.** The page gets them before it runs and sends each change back. The WebView keeps nothing.
3. **The app checks every message of the page and refuses every address** but the game's own. The page has an address under `.invalid`, which nobody can own.
4. **A run is stored at every pause** as its seed and inputs, and continued by playing them again. The hash of the state must match, or the run is dropped.
   This works on the website, too.
5. **The app pauses the game with the same `blur`** that a browser sends. Android's back button pauses first and leaves second.
6. **The app is a folder of the game's fixture** (`fixtures/game-web/app`), not of `fixtures/expo-app` as the plan said: it needs the game's build, and no sign-in.
7. **CI builds the page and plays it** in Chromium and WebKit without a network, and runs the app's types, tests and bundles. Native builds are made by hand.

## Measured (release builds, M5 Mac, 2026-12-25)

| | iOS 17.5 simulator | Android 15 emulator, WebView 124 |
| --- | --- | --- |
| The three recordings, on all four pages | same end | same end |
| Platformer, isometric court, court in 3D, ruin with physics | 60 pictures a second each | 58 to 60 |
| Back to the home screen, app ended, page process ended | the run is offered (tried on iOS 27) | the run is offered and goes on |

A simulator uses the computer's processor. These numbers show that nothing is broken, not how a phone behaves.

In the iOS 17.5 simulator compressed textures in the ETC formats are drawn broken. The iOS 27 simulator and WebKit on the Mac draw the same file right. We did not
work around it: other formats would cost eight times the memory on every iPhone, for a fault seen only in one simulator.

## Alternatives

- **A small web server in the app, or files with file access:** another dependency, an open port, or a setting that security reviews reject.
- **The address of the website:** needs a network, and is what Apple's guideline 4.2 is about.
- **Keeping the state instead of the inputs:** shorter to load after a long run, but it has to include the physics engine's memory. It is the way for long games.
- **WebGPU in React Native** for scenes without physics: allowed by ADR-0034, but a scene without physics is rarely a game. It stays open for `creative`.

## Consequences

- One game, one set of recordings, one check. What only the app does is small enough to test by itself.
- The first start after an installation is slower: the iOS 27 simulator needed more than six seconds once. Not measured on a phone.
- **Experimental** until the example ran ten minutes on an iPhone and on a mid-range Android phone. Apple's guidelines 4.2 and 4.7 must be read in full before the first submission.
