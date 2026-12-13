---
name: kickoff
description: Start a new expressive web experience the deliberate way - study the existing project, confirm the art direction, identify the key moments, choose technologies with reasons, and write the experience plan to docs/experience/<name>.md before any code. Use only when the user runs /creative:kickoff or explicitly asks to kick off or plan a new creative experience.
disable-model-invocation: true
argument-hint: "<experience name>"
---

# Kick off an experience

No code in this skill. The output is a plan file that `experience-build` follows and that the user reviews like any other plan.

## 1. Study the project first

Before any architectural decision, inspect and summarize for the user:
- the framework and version (React, Next, Vue, Nuxt…), routing, rendering mode (SSR, SSG, SPA),
- the component architecture, the styling approach and the token file,
- existing dependencies, especially animation, 3D and media libraries already present,
- available assets (fonts, images, video, models) and their sizes,
- the build, dev and verify commands, and the bundle budget if `stack-web` set one.

Respect what is there. Replacing the architecture, the styling approach or an existing animation library needs a reason the user agrees to.

## 2. Confirm the art direction

- Read `DESIGN.md`. If it has no "Creative direction" section for this surface, stop and suggest `/creative:art-direction`. Do not invent a direction inside the plan.
- Restate the concept, the emotion and the signature moment in two or three sentences and ask the user to confirm.

## 3. Discovery questions

Ask only what the project and the direction do not answer: what is being built, the primary interaction, what the visitor should do at the end, the deadline, who provides which assets.

## 4. Write the plan

Write `docs/experience/<name>.md` from `references/experience-plan.template.md`:
- **Key moments:** the scenes or sections in order, each with its purpose, content, motion and interaction, and its mobile and reduced-motion version.
- **Technology choice:** for each job, the lightest tool that does it (CSS and WAAPI first). Name each library the plan proposes, the job it does, its approximate size, and why the lighter option is not enough. One animation system per property. React-only libraries never go into a Vue project. Do not add any dependency now; the user approves them with the plan.
- **Architecture:** where layout, presentation, interaction, animation, 3D and tokens live; which parts load lazily.
- **Mobile strategy:** composition changes, simplified or replaced 3D, touch alternatives, image crops.
- **Performance budget:** JS for the experience route, asset weight, frame rate on a mid-range phone, no layout shift.
- **Accessibility:** semantic structure, keyboard path through every moment, reduced-motion behaviour, contrast over imagery.
- **Stages:** visual foundation → layout → typography → assets → interaction → animation → advanced effects → responsive adaptation → verification. Each stage ends in something the user can look at.
- **Risks and open questions.**

## 5. Hand over

Show the plan and ask for approval. On approval, the `experience-build` skill implements it stage by stage. If the project uses `core`'s planning workflow, the plan can also be turned into a `/core:plan` work plan.
