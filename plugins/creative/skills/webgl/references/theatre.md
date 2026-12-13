# Theatre.js (optional)

Facts checked on 2026-12-13: `@theatre/core`, `@theatre/studio` and `@theatre/r3f` are all at 0.7.2, published in May
2024. The public repository's last commit (April 2024) adds a notice that 1.0 is coming and that development moved to
a private repository; nothing has been released since. `@theatre/r3f` 0.7.2 requires `@react-three/fiber ^8`, so it
does **not** work with R3F 9 and React 19. Licences: core Apache-2.0, studio AGPL-3.0-only. Re-check before relying on
them.

**Status in this plugin: optional, not a default.** Propose it only when its visual timeline editor is the point and
the user accepts the maintenance risk.

## When

A choreographed sequence (camera path, object keyframes, light changes) that someone wants to edit visually, scrubbed
by scroll or played as an intro. For most scroll-driven scenes a GSAP timeline that tweens scene values (the
`creative:motion` skill) does the same with a maintained library the project may already have.

## If chosen

- Use `@theatre/core` with plain Three.js objects (`sheet.object(...)` and `onValuesChange`), not `@theatre/r3f`, on
  R3F 9 or in Vue.
- The studio is a development tool only: initialize it behind a development check (`import.meta.env.DEV`) and a
  dynamic import, so the AGPL-licensed studio never ships in the production bundle. Verify the production chunk does
  not contain it.
- Export the project state as JSON, commit it, and load it with `getProject(name, { state })` in production.
- Drive `sheet.sequence.position` from scroll (ScrollTrigger's progress) or play it once; under reduced motion jump to
  the final position.
- Unsubscribe every `onValuesChange` on unmount and dispose the Three objects as usual (`three-lifecycle.md`).

## Alternatives

- A GSAP timeline over scene values, scrubbed by ScrollTrigger.
- Keyframes authored in Blender and exported as glTF animations, played with an `AnimationMixer`.
