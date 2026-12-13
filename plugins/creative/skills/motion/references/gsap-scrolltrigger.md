# GSAP and ScrollTrigger

Facts checked on 2026-12-13; re-check before relying on them.

## Package and licence

- One package: `gsap`. Since GSAP 3.13 (2025, after Webflow acquired GreenSock) every plugin, including the formerly
  paid SplitText, MorphSVG, ScrollSmoother, DrawSVG and Inertia, ships in the public `gsap` package and is free.
- The licence is GSAP's own "Standard No Charge" licence, not MIT. It allows commercial sites and apps. It excludes
  products that compete with Webflow, such as a visual, no-code animation builder: for that case read the licence and
  ask the user.
- **The governance licence gate blocks it.** `npm view gsap license` reports "Standard 'no charge' license" and
  `@gsap/react` "SEE LICENSE AT …": neither is an SPDX id, so governance's dependency gate (installed in every project
  by `/core:init`) fails CI on them. That is right: accepting a custom licence is the project owner's decision, made
  once per project (ADR-0025, C7 amendment). Before proposing GSAP, say so. When the owner accepts it, add one entry
  per package to `osv-scanner.toml`, reviewed in a pull request:

  ```toml
  [[PackageOverrides]]
  name = "gsap"
  ecosystem = "npm"
  license.ignore = true
  effectiveUntil = 2027-12-31
  reason = "GSAP Standard No Charge licence, accepted by <owner> on <date>: a website, not a Webflow-competing builder"
  ```

  The same entry with `name = "@gsap/react"` covers the React helper. Re-read the licence when the entry expires.
  Without the owner's yes, use CSS, the Web Animations API or Motion (MIT) instead.
- React helper: `@gsap/react` (`useGSAP`). Register plugins once, at module level of the client code:
  `gsap.registerPlugin(ScrollTrigger, useGSAP)`.

## When it is the right tool

Sequenced timelines, scroll-linked and pinned sections, scrubbed progress, SVG and text choreography, and anything that
needs precise control over many elements. For a single hover or enter animation it is too much: use CSS or the Web
Animations API.

## Timelines

- One timeline per moment, built in its own function that returns the timeline (testable, revertible).
- Positions in the timeline (`"<"`, `"-=0.2"`, labels) instead of chained delays.
- Defaults from tokens: `gsap.timeline({ defaults: { duration: motion.duration.reveal, ease: motion.ease.entrance } })`.
  GSAP accepts a CSS `cubic-bezier` only through `CustomEase`; otherwise map each easing token to a GSAP ease name in
  the token file (`entrance: "expo.out"`) and keep the two in step.
- Distances from the token file as numbers (pixels), or `xPercent`/`yPercent` for relative moves. Strings such as
  `"-24px"` fail design's token-lint, and a bare `-24` is a magic number.

## ScrollTrigger

- `scrub` ties progress to the scrollbar (a number such as `0.5` smooths it); `toggleActions` plays once at a point.
  Choose by meaning: scrub for "the user drives the story", toggle for "this reveals when reached".
- `pin` holds a section while its timeline plays. Keep pinned distances short (one or two viewport heights); long pins
  feel like hijacking. Never pin on small screens unless the experience plan says so; give mobile its own version in
  `gsap.matchMedia`.
- `start` and `end` in words (`"top 80%"`, `"bottom top"`), never pixel offsets that break on resize.
- Call `ScrollTrigger.refresh()` after anything changes layout below a trigger: images or fonts loading
  (`document.fonts.ready`), lazy sections mounting, route changes. Create triggers top to bottom, or set
  `refreshPriority`.
- `markers: true` only while developing; never committed.
- Scroll position belongs to the browser: no `preventDefault` on wheel or touch, and anchors and the back button land
  where they should.

## Reduced motion with matchMedia

```ts
const mm = gsap.matchMedia();
mm.add(
  { full: "(prefers-reduced-motion: no-preference)", reduce: "(prefers-reduced-motion: reduce)" },
  (ctx) => {
    const { full } = ctx.conditions!;
    if (full) {
      gsap.from(".story-line", { y: motion.distance.lg, opacity: 0, stagger: motion.stagger,
        scrollTrigger: { trigger: ".story", start: "top 75%" } });
    } else {
      gsap.from(".story-line", { opacity: 0, duration: motion.duration.micro,
        scrollTrigger: { trigger: ".story", start: "top 75%" } });
    }
  },
);
// cleanup: mm.revert() (inside useGSAP or a Vue scope this happens for you, see framework-lifecycle.md)
```

Both branches end in the same state: every line visible, in place.

## SplitText

- Free since 3.13 and rewritten; it keeps the text accessible (`aria-label` on the parent, `aria-hidden` on the
  pieces) — check that the split element still reads as one sentence.
- Split after fonts load (`document.fonts.ready`) and revert the split on cleanup; re-split on resize only with
  `autoSplit`.
- Not on every heading: see `kinetic-type.md`.

## ScrollSmoother

ScrollSmoother needs a wrapper and content element and moves the page with transforms. Use it only when the Creative
direction asks for smooth scrolling and the project has no Lenis; never both.
