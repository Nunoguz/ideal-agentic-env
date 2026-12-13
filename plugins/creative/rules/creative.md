# Creative experience rules (creative)

These files belong to an expressive surface: a landing, campaign, portfolio, story or immersive page. `design`'s UI
rules still apply. Read the "Creative direction" section of `DESIGN.md` and the experience plan in `docs/experience/`
before changing them. If the Creative direction is missing, suggest `/creative:art-direction` first.

- **Every effect has a job.** Motion, 3D, sound and texture explain, guide, reveal or express the concept written in
  the Creative direction. An effect that does none of these is removed, not tuned. A visual effect is not quality.
- **Content first.** The page's message, headings and calls to action are in the HTML and readable before any
  animation, script or canvas has loaded. Never leave main content at `opacity: 0` or `visibility: hidden` waiting for
  a script.
- **Never only in motion or on hover.** Essential information and actions do not exist only inside an animation, a
  canvas, a hover state or a cursor effect. Every hover, drag or cursor interaction has a touch and keyboard
  alternative.
- **No scroll hijacking.** The browser owns scrolling: keyboard, wheel, touch and scrollbar keep working, the scroll
  position matches the content, and anchors and back navigation land where they should. Pinned and scrubbed sections
  are allowed; trapping the user is not. Smooth scrolling needs a reason in the Creative direction.
- **Reduced motion.** Under `prefers-reduced-motion: reduce` the same content reaches the same end state without
  movement: no parallax, no scrubbing, no autoplaying loops; short fades at most. Test it, do not assume it.
- **One animation system per property.** Two libraries (or CSS and a library) never drive the same property of the same
  element. Prefer CSS and the Web Animations API; add a library only when timelines, scroll or physics need it.
- **Libraries are proposed, not added.** Say which job needs the library, what it costs in bundle size, and ask the
  user. React-only libraries are never forced onto Vue. Popularity is not a reason.
- **Tokens, including in scenes.** Colours, type, spacing and motion values (duration, easing, stagger) come from the
  tokens. A 3D scene reads colours from a TypeScript token file or from the CSS custom properties at runtime, never from
  literals in the scene. Shaders take colours as uniforms.
- **Performance is part of the design.** Animate `transform` and `opacity`; no layout-triggering properties in a loop.
  Nothing delays input or first content. Heavy parts (3D, video, large Rive or Lottie files) load lazily, pause when
  off screen or in a hidden tab, and have a lighter mobile version and a fallback without WebGL.
- **Clean up.** Every animation, scroll trigger, observer, listener, render loop and GPU resource is disposed when its
  component unmounts or its route changes (React effects or `useGSAP`; Vue `onScopeDispose` or `onUnmounted`).
- **Avoid the defaults.** No counting preloader, split-text reveal on every heading, cursor-following blob or noise
  gradient unless the Creative direction chose it with a reason (the `art-direction` skill's
  `references/creative-cliches.md`).
