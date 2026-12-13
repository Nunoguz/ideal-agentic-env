# Motion rules (creative)

These files are in a package that uses an animation library (GSAP, Motion, Lenis or Rive). `creative.md` and design's
UI rules still apply. For choosing a tool, timing and reduced motion, use the `creative:motion` skill.

- **Clean up on unmount.** Every tween, timeline, ScrollTrigger, SplitText, `matchMedia`, Lenis instance, Rive
  instance, observer and listener is reverted when its component unmounts or its route changes. React: `useGSAP` (or
  `gsap.context()` in an effect, returning `ctx.revert()`). Vue: create in `onMounted`, revert in `onScopeDispose` or
  `onUnmounted`. A duplicated animation after navigation or in React strict mode means cleanup is missing.
- **Client only.** No `window`, `document`, `matchMedia` or layout measurement at module level or during render. In
  Next and Nuxt, animation code runs in client components or client-only plugins, and the first client render matches
  the server HTML.
- **ScrollTrigger stays in sync.** Call `ScrollTrigger.refresh()` after layout changes below a trigger (fonts, images,
  lazy sections, route changes). With Lenis, GSAP's ticker drives `lenis.raf` and Lenis's `scroll` event calls
  `ScrollTrigger.update`; one loop, not two. No `markers: true` in committed code.
- **Transform and opacity.** Animate `transform` (`x`, `y`, `scale`, `rotate`, `xPercent`) and `opacity`. No `top`,
  `left`, `width`, `height`, `margin` or `font-size` animation; use transforms or layout animations instead.
- **One library per property.** Two libraries, or a library and a CSS transition, never animate the same property of
  the same element. One smooth-scroll library at most (Lenis or ScrollSmoother).
- **Values from tokens.** Durations, easings, staggers and distances come from the motion tokens: CSS custom
  properties in CSS, numbers from the TypeScript token file (`tokens.ts`) in JavaScript. Never a length string such
  as `y: "-24px"` (token-lint flags it) and never a bare magic number such as `y: -24`; use `y: motion.distance.sm` or
  `yPercent`.
- **Reduced motion reaches the same end state.** Under `prefers-reduced-motion: reduce` the same content ends in the
  same place without movement (`gsap.matchMedia`, `MotionConfig reducedMotion="user"`, the token file's media query).
  No parallax, scrubbing, smooth scrolling or autoplaying loop there.
- **Content visible without JavaScript.** Initial hidden states are set from JavaScript after mount, never in the
  server HTML or the base CSS.
- **No motion while people read.** Body text does not move, loop or scrub once revealed. Nothing essential exists only
  inside an animation.
- **Input is never delayed.** Clicks, keys and scroll respond at once, even mid-animation. No intro, preloader or
  transition blocks interaction; route transitions stay short and can be interrupted.
- **Pause what is not seen.** Loops, Rive files and scroll-linked work pause off screen and in a hidden tab.
