---
name: setup
description: Wire the creative plugin into the current project - path-scoped creative experience and motion rules for the packages that use gsap, motion, lenis, three, React Three Fiber, TresJS, Rive, Spline or Theatre.js. Add-only. Use only when the user runs /creative:setup or explicitly asks to set up the creative plugin.
disable-model-invocation: true
argument-hint: "[--refresh] [--profiles creative,motion,webgl]"
---

# Set up the creative plugin

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file you own. Run `/core:init` and `/design:setup` first: creative builds on design's rules, tokens and `DESIGN.md`.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`. Show the user:
- the detected packages and profiles,
- every `create`, `merge`, `update` and `skip` line,
- the notes.

Ask them to confirm.

- **No profile detected:** the project does not use a creative library yet. Do not add one to make setup pass. If the user plans an expressive surface, they can run setup with `--profiles creative` (and `motion`) (and `webgl`) to get the rules now, or start with `/creative:art-direction` and `/creative:kickoff`, which propose the libraries the experience really needs.

## 2. Apply

Run the same command without `--dry-run`. It installs `.claude/rules/creative/creative.md`, loaded only for UI, style and shader files of the detected packages, `.claude/rules/creative/motion.md` for the code of packages that use GSAP, Motion, Lenis or Rive, and `.claude/rules/creative/webgl.md` for the code and shaders of packages that use Three.js, React Three Fiber, TresJS, Spline or Theatre.js.

## 3. Next

- If `DESIGN.md` has no "Creative direction" section, suggest `/creative:art-direction`. If `DESIGN.md` does not exist at all, suggest `/design:design-direction` first.
- Then `/creative:kickoff` for the experience plan, and build with the `experience-build` skill.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites this plugin's rule files where nobody edited them (ADR-0008).
