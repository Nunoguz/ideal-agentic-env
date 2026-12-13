---
name: art-direction
description: Define the art direction of an expressive web or React Native experience (landing, campaign, portfolio, storytelling or immersive page, or an expressive app moment) - concept, emotion, visual research, two proposed directions, then a Creative direction section in DESIGN.md with type system, composition, motion language and interaction language, plus motion tokens. Use only when the user runs /creative:art-direction or explicitly asks to define the art direction or creative direction.
disable-model-invocation: true
argument-hint: "[experience or campaign name]"
---

# Art direction

The goal is an experience with an idea of its own, not a collage of award-site effects. Everything later (kickoff, build, verify, critique) reads the "Creative direction" section this skill writes, so it must be specific enough to say no to an effect.

## 0. Ground it

- Read `DESIGN.md` and its token file. If `DESIGN.md` does not exist, stop and suggest `/design:design-direction`: the product's base language (colour, type, accessibility, tokens) comes first, and the Creative direction extends it.
- If `DESIGN.md` already has a Creative direction, ask whether this is a new direction or a revision, and for which surface.
- **React Native or Expo:** the surface is a screen or a moment in the app (onboarding, a card swipe, a celebration, a product viewer). Read "visitor" as user, "page" as screen, and "pointer and scroll" as touch and gestures; the token file is the TypeScript theme module.

## 1. Interview (ask, do not assume)

In a few short rounds. `DESIGN.md` already answers some of this (audience, feel, references, constraints from design-direction): quote those answers and ask only what is new for this surface, never the same question twice.
1. **The surface and its job:** what it is (launch, campaign, portfolio, story, product reveal), what the visitor should do or feel at the end, and how it is measured.
2. **Audience and context:** who arrives, from where (ad, social, search, press), on which devices, with how much attention.
3. **Emotion:** three to five words for the feeling, and their opposites to avoid.
4. **The signature moment:** the one moment people should remember or share. One, not five.
5. **Material:** brand assets, photography, product renders, video, 3D models, copy. What exists, what must be made, and who makes it.
6. **Constraints:** deadline, the stack (React or Vue, Next or Nuxt, or React Native with Expo), performance targets, languages and scripts, accessibility needs beyond AA.

## 2. Visual research (honest)

- Ask for two to five references and what exactly the user likes about each.
- Open them yourself when you can: the built-in browser (`mcp__Claude_Browser__*` in the desktop app) for live pages and motion, WebFetch for text and structure. Note for each: composition, type, colour, motion, interaction, and what would be wrong to copy.
- **Never pretend.** A reference you could not open, or whose motion you could not see (a still page, a blocked site, a video), is listed as unseen. Ask the user to describe it instead of inventing it.
- Look for the source of the idea outside the web too: print, film, architecture, the product's own material. A direction borrowed from three award sites is a cliché.

## 3. Propose two directions

Read `references/directions.md` and `references/typography-composition.md`. Propose two distinct directions in a short paragraph each:
- the concept in one sentence and the visual language it draws on,
- type pairing and scale, palette idea, texture and shape language,
- composition principle and grid,
- motion language (tempo, easing character, what moves and what never moves) and interaction language (how the page answers the pointer, touch, scroll and keyboard),
- the signature moment and how it degrades on mobile and under reduced motion,
- the risk of this direction and its cost (libraries, assets, performance).

Name the clichés this experience will avoid, starting from `references/creative-cliches.md`. Let the user choose or mix.

## 4. Write

- **`DESIGN.md`:** add a `## Creative direction` section from `references/creative-direction.template.md`. Keep the existing sections; the product's tokens and accessibility rules still hold.
- **Motion tokens:** add duration, easing, stagger and distance tokens to the token file from `references/motion-tokens.template.css`, with its reduced-motion override. In React Native use `references/motion-tokens.template.ts` instead: durations, easings, spring configs and the swipe language (threshold, velocity, exit, tilt) in the TypeScript theme module. If scenes or animation code need numbers (GSAP takes seconds, Three.js cannot read `var(--…)`), mirror them in a TypeScript token file covered by `design.tokenFiles` (for example `src/styles/tokens.ts`). Name tokens by intent, not by value.
- **Interaction language in React Native** names gestures and their thresholds, what follows the finger, what springs back, haptics, and the tappable alternative for each gesture.
- **Contrast:** text over imagery, video or a canvas still meets WCAG 2.2 AA. Say how (a scrim token, a solid band, a text shadow token) and check the worst frame, not the average.

## 5. Hand over

- If a new token file was created and is not covered by `design.tokenFiles` in `.claude/ideal-agentic-env.json`, add it (ask first: it is a protected file).
- Suggest `/creative:kickoff` to turn the direction into an experience plan, then the `experience-build` skill.
- Read `references/quality-bar.md` with the user once: it is what the result is judged against.
