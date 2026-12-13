# Verify a React Native experience

> **Experimental.** The React Native layer of creative is outside the 1.x versioning promise: it may change in a
> minor release until its simulator evidence has been proven end to end (creative README).

The web checks (design's ui-verify, `experience-verify.spec.ts`, the built-in browser) do not run in a React Native
app. The device side belongs to stack-mobile; this file adds what an expressive screen needs on top. Everything here
runs locally on a simulator or emulator. Never start an EAS cloud build or a device cloud for it.

| Web check | React Native replacement |
| --- | --- |
| ui-verify screenshots, light and dark, axe | stack-mobile's `device-verify`: screenshots per screen, light and dark, large text, labels |
| Frame strip and video | a simulator or emulator screen recording of each key moment, and frames taken from it |
| Reduced motion keeps the content | the same screens with the system's reduce-motion setting on |
| Frame rate and long tasks | dropped frames from the platform's own tools, where one is available |
| WebGL contexts, blank canvas | the 3D or Skia screen renders, and leaving and returning does not add a second canvas |
| Keyboard scrolling | the gesture alternative: buttons or accessibility actions do what the gesture does |

## 1. Device screenshots

**When stack-mobile is installed** (its `device-verify` skill is available): run it for the screens of the
experience. It boots the simulator or emulator (asking first), captures each route in light and dark mode and checks
large text and labels against DESIGN.md. Its PNGs in `artifacts/device/` are the static evidence.

**When it is not:** say that device screenshots were not taken, and that `stack-mobile` (`/core:plugins`) gives the
device checks. If the session has a simulator tool (for example Claude Code's iOS Simulator tool), you may still use
it for screenshots and taps; otherwise list what the user should check by hand. Never describe a screen you did not
see.

## 2. Recordings and frames

Record each key moment while you (or a simulator tool) perform it. Ask before starting a simulator.

- iOS simulator: `xcrun simctl io booted recordVideo --codec=h264 artifacts/experience/<moment>-ios.mp4`, stopped
  with Ctrl+C (run it in the background and stop it by its process id).
- Android emulator: `adb shell screenrecord --time-limit 30 /sdcard/<moment>.mp4`, then
  `adb pull /sdcard/<moment>.mp4 artifacts/experience/<moment>-android.mp4`.
- Frames for the critic, when `ffmpeg` is installed:
  `ffmpeg -i artifacts/experience/<moment>-ios.mp4 -vf fps=4 artifacts/experience/<moment>-ios-%03d.png`. Without
  `ffmpeg`, take simulator screenshots at the start, middle and end of the moment instead and say so. One contact
  sheet is easier for the critic to read than many files:
  `ffmpeg -i artifacts/experience/<moment>-ios.mp4 -vf "fps=4,scale=180:-1,tile=12x6" -frames:v 1 artifacts/experience/<moment>-ios-sheet.png`.
- **Before capturing in Expo Go, cold-start the app.** After an in-app JavaScript reload, Skia canvases may stay blank
  until the app is started again (C7 trial); a blank canvas after a reload is not yet a code bug.
- **When touch cannot be injected** (a simulator tool whose input fails), a dev-only rehearsal can play the key moment:
  an `EXPO_PUBLIC_*` flag that, in development only, calls the same worklet the gesture's release calls. It proves the
  motion, not Gesture Handler: report the gesture itself as not tested. Never ship the flag on.

You cannot watch a video; judge motion from the frames and say that timing and feel were judged from stills.

## 3. Reduced motion

Turn the system setting on, relaunch the app and capture the same moments again:
- iOS simulator: Settings > Accessibility > Motion > Reduce Motion (by hand, or with a simulator tool). A command
  that may do it, not yet verified (C7): `xcrun simctl spawn booted defaults write com.apple.Accessibility
  ReduceMotionEnabled -bool true`, then relaunch the app; check that `useReducedMotion()` really reports it before you
  trust the capture.
- Android emulator: `adb shell settings put global transition_animation_scale 0` (Reanimated's `useReducedMotion`
  reads this setting); set it back to `1` afterwards.

The check fails when content that is visible with full motion is missing, hidden or left mid-animation, when a loop,
parallax or camera flight still runs, or when the end state differs. Turn the setting off again afterwards.

## 4. Dropped frames, when a tool is available

- **Android:** `adb shell dumpsys gfxinfo <applicationId> reset`, perform the moment, then
  `adb shell dumpsys gfxinfo <applicationId>`: report "Janky frames" and the 90th and 99th percentile frame times.
  Use a release-like build (`npx expo run:android --variant release`, local); a development build with the debugger
  is slower than users ever see.
- **React Native's Perf Monitor** (the developer menu) shows the UI and JavaScript thread frame rates live; a JS
  thread that drops while an animation runs means the animation is not on the UI thread.
- **iOS:** reliable frame and hitch numbers need Instruments on a real device; the simulator renders on the Mac's
  GPU. Say that iOS frame rate was not measured unless the user ran it.

Simulator and emulator numbers are a floor for finding JavaScript-thread animation and heavy shaders, not a real
phone's frame rate. Report them as such, and never claim 60 or 120 Hz on a device you did not measure.

## 5. Gestures and alternatives

Xcode 27 has no `Simulator.app` (`open -a Simulator` fails); boot devices with `xcrun simctl boot` and use the
session's simulator tool or stack-mobile's `device-verify` for screenshots.

For every gesture in the experience: the gesture works on the simulator (a simulator tool or by hand), it stops
cleanly when released mid-way, and its alternative (a button, or an accessibility action the screen reader offers)
reaches the same outcome. Screen reader checks (VoiceOver, TalkBack) are by hand unless a tool can drive them; say
which were done.

## 6. Then

Hand the device screenshots, the frames, the reduced-motion captures and your notes to the `creative-critic` agent
(section 6 of the skill), fix, and capture again. The report names each platform checked and what was not: no
stack-mobile, no simulator, no Android emulator, no frame measurement, no real device.
