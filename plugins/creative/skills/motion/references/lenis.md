# Lenis

Facts checked on 2026-12-13; re-check before relying on them.

## Package

- `lenis` (MIT, by darkroom.engineering). The old `@studio-freight/lenis` and `@studio-freight/react-lenis` are
  deprecated: propose moving to `lenis`.
- Framework entry points ship in the same package: `lenis/react` (`ReactLenis`, `useLenis`), `lenis/vue` (with a Nuxt
  module), and `lenis/snap`. Import the stylesheet `lenis/dist/lenis.css` (it handles `html.lenis` and nested
  scrollers).

## When to use it

Only when the Creative direction gives smooth scrolling a reason (a cinematic, continuous story where native scroll
steps visibly). It is a cliché otherwise (`art-direction`'s `references/creative-cliches.md`). Lenis keeps native
scrolling: the scrollbar, keyboard, find-in-page and anchors still work. Check each of them after adding it.

## With GSAP ScrollTrigger

Drive Lenis from GSAP's ticker so there is one animation loop, and tell ScrollTrigger when Lenis scrolls:

```ts
const lenis = new Lenis({ autoRaf: false });
lenis.on("scroll", ScrollTrigger.update);
const tick = (time: number) => lenis.raf(time * 1000); // GSAP's ticker is in seconds
gsap.ticker.add(tick);
gsap.ticker.lagSmoothing(0);

// cleanup
gsap.ticker.remove(tick);
lenis.destroy();
```

- Leave `autoRaf` off when GSAP's ticker drives it; two loops double the work.
- In React, `<ReactLenis root options={{ autoRaf: false }} ref={lenisRef} />` and wire the ticker in an effect that
  reads `lenisRef.current?.lenis`; remove the ticker callback in the cleanup.
- Without GSAP, `autoRaf: true` is enough.

## Rules

- Never with ScrollSmoother or another smooth-scroll library.
- Off under reduced motion: do not create Lenis when `(prefers-reduced-motion: reduce)` matches (or destroy it when the
  preference changes). Native scrolling is the reduced version.
- Off on touch devices unless the plan says otherwise; Lenis leaves touch scrolling native by default (`syncTouch`
  false). Keep it so.
- Nested scroll areas (modals, menus, code blocks) get `data-lenis-prevent` so they scroll on their own.
- `lenis.scrollTo` for in-page links only; it must still update the URL hash and move focus to the target.
