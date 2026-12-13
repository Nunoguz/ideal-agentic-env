# Motion for React and Vue

Facts checked on 2026-12-13; re-check before relying on them.

## Packages

| Framework | Package | Import |
| --- | --- | --- |
| React (18.2 or newer) | `motion` | `import { motion, AnimatePresence, MotionConfig } from "motion/react"` |
| Vue 3 and Nuxt | `motion-v` | `import { motion, AnimatePresence } from "motion-v"`; Nuxt module `motion-v/nuxt` |
| Plain JavaScript | `motion` | `import { animate, scroll, inView } from "motion"` |

- `framer-motion` is the former name of Motion for React. A project that has it keeps working; moving to `motion`
  means swapping the imports to `motion/react` (no breaking changes in v12). Propose the move; do not do it in passing.
- Both packages are MIT licensed.
- `@vueuse/motion` is a different, older Vue library. Do not mix it with `motion-v` in one project.

## When it is the right tool

Animation that belongs to a component's state: enter and exit (`AnimatePresence`), layout changes (`layout`,
`layoutId` shared transitions), gestures (`whileHover`, `whileTap`, `drag`), simple scroll-linked values
(`useScroll`, `useTransform`). For long sequenced timelines and pinned scroll stories, GSAP is the better fit; never
let both drive the same element's transform.

## Tokens

Motion durations are in seconds. Read them, the easings (as cubic-bezier arrays) and the distances from the TypeScript
token file:

```tsx
<motion.section
  initial={{ opacity: 0, y: motion.distance.sm }}
  whileInView={{ opacity: 1, y: 0 }}
  viewport={{ once: true, amount: 0.4 }}
  transition={{ duration: motion.duration.reveal, ease: motion.ease.entranceBezier }}
/>
```

(`motion` here is the token object; name the import so it does not shadow the `motion` component, for example
`import { motionTokens as t } from "@/styles/tokens"`.)

## Reduced motion

- React: wrap the app (or the experience) in `<MotionConfig reducedMotion="user">`. Transform and layout animations
  are then skipped for users who ask for reduced motion; opacity and colour still animate.
- Use `useReducedMotion()` (React) or the matching composable in `motion-v` for what `MotionConfig` cannot decide: an
  autoplaying loop, a parallax value from `useTransform`, a video.
- `initial` hides content only until hydration. With SSR, check the server HTML: content that `initial={{ opacity: 0 }}`
  hides is invisible without JavaScript. For main content prefer `whileInView` reveals that start from a visible
  fallback, or set `initial={false}` on the first render.

## Performance

- Motion animates `transform` and `opacity` off the main thread where the browser allows. Animating `width`, `height`
  or `top` is layout work: use `layout` animations instead.
- Never put per-frame values in React state; use motion values (`useMotionValue`, `useSpring`) that bypass
  re-renders.
- `LazyMotion` with `domAnimation` and the `m` component cuts the bundle when only basic features are used.
