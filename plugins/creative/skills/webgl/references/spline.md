# Spline

Facts checked on 2026-12-13: `@splinetool/runtime` 2.0.248, `@splinetool/react-spline` 4.2.0 (with a
`@splinetool/react-spline/next` entry for Next.js). Re-check before relying on them. The runtime's `package.json` has
no licence field: read Spline's terms before shipping.

## When it is the right tool

A designer authors and iterates on the scene in the Spline editor, the scene is mostly presentational (a hero object,
a product turntable, a playful interactive piece), and the time saved outweighs the runtime cost. When the scene needs
custom shaders, tight token control, or a small bundle, build it with Three.js instead.

## The cost

- **Size:** the full runtime is about 640 KB gzip (`build/runtime.cjs`, 2.4 MB raw), several times Three.js's core
  (about 195 KB gzip). The ESM entry (`build/runtime.js`, 37 KB gzip) loads the rest as chunks; physics
  (`physics.js` and a 1.5 MB `physics.wasm`) loads separately when the scene uses it. The `.splinecode` scene file is
  fetched on top.
- It always needs a lazy chunk and a separate `web.budget.lazyChunks` budget (stack-web 1.1.0); it never fits the main
  chunk budget. Propose the budget to the user with these numbers.
- Self-host the exported `.splinecode` file instead of loading it from Spline's servers at runtime: availability,
  privacy and caching stay in your hands.

## Use

- React and Next: `@splinetool/react-spline` (`/next` in the App Router), loaded lazily, with the poster in the same
  box. Vue and Nuxt have no official component: create `new Application(canvas)` from `@splinetool/runtime` in a
  composable (`vue-three.md`'s shape) and call `app.dispose()` in `onScopeDispose`.
- Pause with `app.stop()` when off screen or hidden, resume with `app.play()`.
- **Colours and tokens:** colours are authored in the editor, outside the token file. Agree the scene's palette with the
  tokens in DESIGN.md, expose the variable parts as Spline variables and set them from the token file
  (`app.setVariable(name, value)`), and check light and dark themes by eye. Record this exception in the experience
  plan.
- Accessibility and the fallback are the same as for any canvas: `aria-hidden` or a text equivalent, real buttons for
  actions, reduced motion stops autoplay, a poster without WebGL.
- No Spline MCP server is added (ADR-0025).
