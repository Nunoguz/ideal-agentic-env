# ADR-0026: The creative plugin in React Native, and its boundary with stack-mobile

- **Status:** Accepted (with C6 of [the creative plan](../plans/2026-12-creative.md))
- **Date:** 2026-12-13
- **Related:** [ADR-0025](0025-creative-plugin.md) (decision 5 deferred React Native to C6),
  [ADR-0017](0017-stack-mobile-e2e-and-releases.md), [ADR-0006](0006-stack-contract.md),
  [ADR-0010](0010-stack-contract-v2.md)

## Context

`creative` 0.1 to 0.5 targets the web. Its `creative`, `motion` and `webgl` profiles carry `notDependencies:
["react-native", "expo"]`, so their rules (GSAP, Lenis, Three.js on the DOM, Playwright evidence) never load in a React
Native package. React Native teams still build expressive screens: onboarding, card swipes, celebratory moments,
product viewers. There the tools are different (Reanimated worklets on the UI thread, Gesture Handler, Skia,
`@react-three/fiber/native` on `expo-gl`, Rive's native runtime, Lottie), and so is verification (simulators, not a
browser).

`stack-mobile` already owns React Native and Expo: rendering, accessibility, the theme module, Maestro flows,
`device-verify` screenshots and releases. Its React Native rule has one line on animation ("on the UI thread,
respect reduced motion").

## Decision

1. **One `rn-creative` profile.** It is detected in a package that has `react-native` or `expo` and any of
   `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/react-native-skia`, `@react-three/fiber`,
   `expo-gl`, `rive-react-native`, `@rive-app/react-native` or `lottie-react-native`. The second list is written as
   `dependencyPrefixes` of full package names, because the shared condition format has one `dependencies` list per
   condition; no change to `shared/stack-lib.mjs` was needed. The web profiles keep their `notDependencies`, so a
   package gets either the web rules or the React Native rule, never both. A monorepo with a web and a mobile app gets
   each in its own package. Tests in `plugins/creative/skills/setup/scripts/profiles.test.mjs` prove both directions.
2. **One rule, `rn-creative.md`:** shared values on the UI thread, never React state or JavaScript-thread loops for
   animation; small worklets with `scheduleOnRN` for the way back; gestures that write shared values and compose
   through Gesture Handler; Skia for 2D drawing and shaders; React Three Fiber's native entry on `expo-gl` with one
   canvas per focused screen and disposal; Rive and Lottie paused when unseen; reduced motion with the same end state;
   a low-power tier; time-based motion for 60 and 120 Hz; values from the theme module. Tools and setup details live in
   `references/react-native.md` of the `motion` and `webgl` skills, read on demand.
3. **No new skill.** `creative:motion` and `creative:webgl` take React Native requests: their descriptions name
   React Native, Reanimated, Gesture Handler, Skia and React Three Fiber on `expo-gl`, and their bodies send a React
   Native package to the reference. A Turkish React Native animation eval (`motion-trigger-rn-tr`, run with
   stack-mobile installed) proves the routing. The always-on cost grows by the few words added to three
   descriptions.
4. **The boundary with stack-mobile.** stack-mobile owns the platform: rendering, lists, accessibility basics, the
   theme module, navigation, Maestro, `device-verify`, dependency pins per Expo SDK and releases. creative adds only
   the expressive layer on top: what moves and why, with which library, its reduced-motion version, its tiers and the
   evidence. creative never sets up a React Native project, pins native versions or builds the app. Libraries are
   installed with `npx expo install` so they match the SDK, and stack-mobile's Dependabot policy keeps them there.
   creative does not depend on stack-mobile: a React Native team may install creative alone, and then the device
   checks are named as not done.
5. **Verification in React Native.** The Playwright spec, ui-verify and the built-in browser do not apply.
   `experience-verify` uses `stack-mobile:device-verify` for simulator and emulator screenshots when stack-mobile is
   installed, records each key moment (`simctl io recordVideo`, `adb shell screenrecord`) and extracts frames with
   `ffmpeg` when it is there, captures the same moments with reduce motion on, and measures dropped frames with
   `dumpsys gfxinfo` on Android. iOS frame numbers need Instruments on a real device, so they are named as not
   measured. Everything runs locally; no EAS cloud build and no device cloud.

## Consequences

- Expo's default template includes Reanimated and Gesture Handler, so in practice most Expo apps that install
  creative get the rule. That is intended: creative is never detected by `/core:plugins` and is installed on purpose,
  and the rule is path-scoped, not always-on.
- The web budgets in `creative.budget` (`webglContexts`, `fps`, `longTasksMs`) do not apply to a React Native app;
  the asset budget and provenance (`asset-budget.mjs`) apply unchanged. A React Native frame-rate budget waits for C7's
  real trial, because no free tool measures iOS frame rate on a simulator.
- Simulator evidence is a floor: it finds JavaScript-thread animation and heavy shaders, not a real phone's frame rate.
  The skill says so in every report.

## Amendment (2026-12-14, creative 1.1.0)

The Expo trial ran the React Native path end to end on an iOS 27.1 simulator (creative plan §8), and the React Native
layer left experimental. A React Native frame-rate budget is still not set: no free tool measures iOS frame rate on a
simulator, so reports keep saying "not measured" for it. The layer builds on stack-mobile, which stays experimental
under its own label.

## Considered and not done

- **A separate `creative-native` plugin.** It would duplicate art direction, kickoff, assets and the critic, which
  apply unchanged.
- **Putting the rule in stack-mobile.** Every React Native project would load the expressive rule, and stack-mobile
  would need DESIGN.md's Creative direction, which belongs to creative.
- **A new condition key such as `allDependencies` in `shared/stack-lib.mjs`.** `dependencyPrefixes` expresses the
  condition today; a shared change would patch every contract plugin for no behaviour change.
- **Maestro or Detox performance flows for frame rate.** Neither gives reliable frame numbers on a simulator; C7 can
  revisit with a real device.
