# ADR-0025: A creative plugin for art-directed digital experiences

- **Status:** Accepted (with C1 of [the creative plan](../plans/2026-12-creative.md))
- **Date:** 2026-12-13
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0010](0010-stack-contract-v2.md),
  [ADR-0012](0012-v1-versioning-promise.md), [ADR-0014](0014-engines-and-dependencies.md),
  [ADR-0015](0015-plugin-evals.md), [ADR-0022](0022-growth-plugin.md)

## Context

`design` gives every project a design language, tokens, UI rules, an accessibility scan and visual verification. It is
built for product UI: forms, tables, settings, dashboards. Teams also build expressive surfaces (launch and campaign
pages, portfolios, scroll stories, immersive 3D scenes), and there the marketplace has nothing to say. Left alone,
Claude reaches for the same award-site defaults every time (a counting preloader, split-text reveals everywhere, a
cursor blob, smooth scroll for no reason) and for libraries because they are popular, and ships motion that hides
content from people who turn motion off.

The owner wrote a long master instruction text and five draft skills for this work: art direction, experimental UI,
motion design, WebGL and visual quality assurance. Their quality bar is the point: a visual effect is not quality; the
result must be accessible, fast and maintainable. The text is far too long for always-on context.

## Decision

1. **A new `creative` plugin that depends on `design`.** `plugin.json` lists `dependencies: ["core", "design"]`, so
   installing it installs both (ADR-0014). It extends `DESIGN.md` and the token file instead of keeping its own, and
   its build and verify skills run on top of `design:ui-build`'s rules and `design:ui-verify`. `design` 1.x does not
   change for it; if a change is ever needed, it is a backward-compatible minor. Projects that do not build expressive
   surfaces pay nothing.
2. **Experimental until a real trial.** It starts at 0.1.0 and stays 0.x until one React and one Vue project have used
   it end to end (plan C7, ADR-0012).
3. **Always-on budget.** The master text goes into user-only skills, path-scoped rules (loaded only for files in
   packages that use a creative library) and `references/` files read on demand. Only model-invocable skill and agent
   descriptions cost always-on context, within the ~900-token limit `validate.mjs` enforces. Skills that change the
   project or run an interview (`setup`, `art-direction`, `kickoff`, later `assets`) set
   `disable-model-invocation: true`.
4. **A routing boundary with `design`.** `design:ui-build` keeps product UI; `creative:experience-build` takes
   landing, campaign, portfolio, storytelling and immersive pages. Evals prove both directions
   (`ui-build-boundary`, `experience-build-trigger`).
5. **React Native is deferred to C6.** The first releases target the web, with React (and Next.js) and Vue (and Nuxt)
   as first-class targets. React Native's animation and graphics stack (Reanimated, Skia, `expo-gl`) is different
   enough to need its own profile, rules and ADR amendment. **Done in C6:**
   [ADR-0026](0026-creative-react-native.md) records the React Native scope and the boundary with stack-mobile.
6. **No MCP servers for Spline, Rive or Hugging Face.** The admission policy prefers a CLI or a library over an MCP
   server. The runtime libraries (`@splinetool/runtime`, `@rive-app/*`) and asset CLIs (`gltf-transform`, KTX tools)
   do the job in the project's own code; an MCP server would add always-on tool definitions, a credential and a third
   party for no capability we need. Asset generation stays with the user.
7. **AI-generated assets: provenance and optimization only.** The plugin never generates images, models or audio. It
   records where each asset came from (source, author or model, licence, date, AI or not), checks it against the art
   direction and optimizes it. C5 makes a missing record a CI failure.
8. **Library selection principle.** No dependency because it is popular. A skill proposes a library only when the job
   needs it (CSS and WAAPI first, a library when timelines, scroll or physics need one), says why, and asks the user;
   the 14-day cooldown applies. **One animation system per property:** two libraries never drive the same property of
   the same element. React-only libraries are never forced onto Vue (TresJS or plain Three.js there).
9. **Visual research is honest.** Art direction may study references with the built-in browser or WebFetch. A
   reference it could not open is named as unseen, never described as if studied.

## Consequences

- `/creative:setup` applies a `stack.json` contract with one profile (`creative`) in C1; `motion` and `webgl` profiles
  follow in C2 and C3. It uses the shared setup code like every contract plugin.
- `DESIGN.md` gains a "Creative direction" section and the token file gains motion tokens. Projects without `creative`
  never see them.
- Token-lint and 3D scenes do not conflict: tried in C1 with an R3F scene reading colours from `tokens.ts`, inline GLSL
  and a `.frag` file, zero findings; a literal colour in the scene is still flagged. `design` stays unchanged and
  `design.ignoreGlobs` is not added (plan §8).
- Until a core minor (planned with C2), `/core:plugins` and `/core:update` do not know `creative`: it is installed with
  `claude plugin install` and set up by hand.
- What a still image cannot show (motion quality, frame rate, gestures) needs C4's Playwright evidence and, where
  available, the built-in browser. Until C4, `experience-build` says so instead of claiming it.

## Considered and not done

- **Adding the content to `design`.** Every product-UI project would pay for it in always-on context, and `design` 1.x
  promises stability.
- **Putting the master text in the constitution or a SessionStart injection.** It costs thousands of tokens in every
  session of every project.
- **Copying the drafts into each project's `.claude/skills/`.** They would drift and `/core:update` could not update
  them.
- **One "experience" skill for everything.** A single description cannot trigger reliably for motion, 3D and
  verification requests; the plan splits them into phases and skills with their own evals.
