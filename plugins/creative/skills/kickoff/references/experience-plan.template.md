# Experience plan: <name>

- **Status:** Draft | Approved <date> | Built | Verified
- **Surface:** <route or page; launch, campaign, portfolio, story, immersive scene>
- **Creative direction:** `DESIGN.md#creative-direction` (concept: <one sentence>)
- **Owner:** <who approves>

## Goal

<What the visitor should understand, feel and do at the end. How success is measured.>

## Project as it is

<Framework, rendering mode, routing, styling approach, token file, existing animation, 3D and media dependencies,
assets, commands, bundle budget.>

## Key moments

| # | Moment | Purpose | Content | Motion and interaction | Mobile | Reduced motion |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | <hero> | <why it exists> | <copy, media> | <what moves, how, what the user can do> | <how it changes> | <same content, end state> |

Signature moment: <which one, and what makes it memorable>.

## Technology choice

| Job | Tool | Why not lighter | Size (approx.) | New dependency? |
| --- | --- | --- | --- | --- |
| <reveal on scroll> | <CSS scroll-driven animation / IntersectionObserver + WAAPI / GSAP ScrollTrigger> | <reason> | <kB> | <yes / no> |

One animation system per property. New dependencies wait for the user's approval and the 14-day cooldown.

## Architecture

- **Layout and presentation:** <components and where they live>
- **Interaction logic:** <hooks or composables>
- **Animation:** <where timelines live, how they are cleaned up>
- **3D:** <scene components, lazy chunk, fallback without WebGL>
- **Tokens:** <CSS file, TypeScript mirror for scenes and animation code>

## Mobile strategy

<Composition, touch alternatives, simplified scenes, crops, navigation.>

## Performance budget

- JS for this route: <kB gzip>; 3D and media load lazily: <yes, how>
- Assets: <textures, models, video, fonts>
- Frame rate on a mid-range phone: <target>; no layout shift (CLS < 0.1)
- React Native instead of the rows above: JavaScript-thread work per frame during each moment (none: motion runs on
  the UI thread), canvases (Skia, 3D) on screen at once, what the low-power tier drops, app size added by new libraries

## Accessibility

<Semantic structure, keyboard path through every moment, focus, reduced motion, contrast over imagery, captions.>

## Stages

1. Visual foundation (tokens, fonts, base layout)
2. Layout and typography
3. Assets
4. Interaction
5. Animation
6. Advanced effects (3D, shaders)
7. Responsive adaptation
8. Verification and refinement

## Risks and open questions

- <risk> → <mitigation>
