# Plan: application security, stores, games with 2.5D and 3D, and code quality

- **Status:** Accepted by the owner on 2026-12-24 with the recommendations of §7; E6 is open. Wave 1 is in progress (§10).
  The owner asked to plan everything found necessary, with 2.5D and 3D on web and mobile.
- **Date:** 2026-12-24
- **Audience:** the owner, and a Claude Code session that implements one work package
- **Builds on:** [the coverage plan](2026-12-coverage.md) (waves 1 to 7 done). Its §1 definition of "enough" (rule, skill,
  check, proof) applies to every package here.

## 0. Verdict

- The base is broad: secrets, static analysis, malicious packages, licences, SBOM, SEO and UI audits are covered.
- Five areas are thin: **application security verification, store rules, real-time games, code quality limits and UX
  work before the screen.**
- **Two new plugins**, `appsec` and `game`. Everything else extends a plugin that exists.
- 2.5D and 3D come in two forms: scenes inside a product stay in `creative`; playable games go to `game`.
- Six waves. Waves 1 and 2 close risks, 3 and 4 build games, 5 is the rest, 6 waits for an answer.

## 1. Findings

Searched in `plugins/` on 2026-12-24. "Text only" means a rule says it and nothing checks it.

| # | Area | What is there | What is missing |
| --- | --- | --- | --- |
| 1 | Package installs | Text only: 14 days and `allowScripts` in `npm-dependencies.md`; a 14-day cooldown in Dependabot; the CI gate blocks known malicious packages | No setting in the project stops a fresh release or an unreviewed install script on a developer's machine. npm has no minimum age by default; pnpm's default is one day |
| 2 | OWASP | `security-auditor` is "ASVS-oriented"; threat model; access matrix | No requirement list with evidence, no abuse tests for object and function access |
| 3 | Mobile security | Rules for token storage and deep links | No MASVS coverage, no check of the release build |
| 4 | Security headers | Text only in stack-web; `outside-check` looks at HSTS | No test for CSP, framing, content type and referrer headers |
| 5 | Vulnerability reports | Breach notices in `incident-response` | No `SECURITY.md`, `security.txt` or intake for reported vulnerabilities |
| 6 | Stores | An undated checklist | Dates, current limits, trader status, the permissions that need a declaration, a check of the project's own files |
| 7 | In-app purchases | Web billing rule in stack-node | Named as not covered in stack-mobile |
| 8 | Games | Turn-based engine and server rules | No game loop, physics, 2D engine, 2.5D, 3D gameplay, saves, or game performance check |
| 9 | 2.5D and 3D scenes | `creative:webgl`: Three.js, React Three Fiber, TresJS, WebGPU on the web; React Three Fiber and Skia in React Native | No 2.5D guidance; no choice between the native renderers; no proof on a phone |
| 10 | Code quality | Tests, linters, module boundaries | No limit on coverage of changed lines, duplication or complexity |
| 11 | Code review | `pre-pr` runs `/code-review` | No `REVIEW.md`, which `/code-review` reads since Claude Code 2.1.333 |
| 12 | Release readiness | Pieces in devops, governance and data-sql | Nothing answers "are we ready to go live?" with evidence |
| 13 | UX | Visual design, components, audits | User flows, usability test plans, interface text |
| 14 | Backend | Jobs, outbox, server-sent events | Message brokers, WebSocket service code, full-text search |
| 15 | Obligations | KVKK and GDPR | Accessibility law, AI transparency, vulnerability reporting, Turkish e-commerce and marketing consent |
| 16 | Proof | One output eval per plugin, live checks | The output evals were never run; live checks 1, 2, 5 and 7 to 10 are open |

**Budget limits where work can go.** Always-on tokens on 2026-12-24, limit 900: governance 895, growth 886, core 829,
data-sql 653, creative 617, stack-mobile 500, design 388. So governance, growth and core get no new model-invocable
skill. They can get user-only skills, references and scripts, which cost nothing always-on.

## 2. Shape

| Content | Home | Why |
| --- | --- | --- |
| Verification of the application (ASVS, API, MASVS, headers, disclosure) | **New `appsec`** | governance is full, and it keeps records and CI scans; appsec tests the application |
| Real-time 2D, 2.5D and 3D games | **New `game`** | Supersedes decision 8 of [ADR-0018](../adr/0018-turn-based-games.md), which was made for turn-based games only |
| 2.5D and 3D scenes that are not games | `creative` | It already owns the "does 3D earn its place" gate, which must not apply to a game |
| Turn-based engine and server | stays in stack-mobile and stack-node | Moving it would break projects; `game` points to it |
| Store rules, purchases | stack-mobile | It owns releases |
| `REVIEW.md`, quality limits, go-live | core, as template, script and user-only skill | Needed in every project; no always-on cost |

Both new plugins start at 0.1.0 as experimental, with an ADR first, and depend only on `core`.

## 3. Work packages

Sizes: S, M, L. One package is one pull request with version bump, CHANGELOG, tests, eval cases and README. Each starts by
checking its facts again (§8).

### 3.1 Security

| Id | Size | Work | Done when |
| --- | --- | --- | --- |
| A1 | M | **Install protection.** The npm stacks' setup proposes the package manager's own settings: minimum release age 14 days, unreviewed install scripts are an error, no git or remote sources. npm, pnpm, Yarn, Bun. `verify` fails when they are removed. An exception names the finding it fixes. NuGet and Maven have no such setting found yet: their cooldown scripts stay | A fixture install of a too-new version and of an unreviewed script both fail, and a normal `npm ci` passes |
| A2 | M | **ADR and `appsec` 0.1.0** with `setup` and `header-check.mjs`: CSP, framing, content type, referrer policy, HSTS and cookie flags on the pages the project names, against the locally started app, as a `verify --full` step | A fixture without headers fails, the fixed one passes; a report-only CSP warns |
| A3 | S | **Vulnerability disclosure** (appsec): `SECURITY.md`, `security.txt` with an expiry check, an intake and fix-time table, the CRA reporting steps for products it covers | `verify` fails on an expired `security.txt` |
| A4 | L | **`asvs` skill** (appsec): choose a level, list the requirements that apply, record evidence as code, test or "open", never "compliant" without a path. Maps to Top 10:2025 and API Top 10 2023 | An audit of a fixture with planted defects finds them and marks nothing unproven as done |
| A5 | M | **`abuse-tests` skill** (appsec): from the access matrix, tests that read and change another user's records, call admin functions, send extra fields and exceed limits. Node, .NET, Spring | Tests catch planted defects in the three backend fixtures |
| A6 | M | **`mobile-security` skill** (appsec) after MASVS, and `mobile-release-check.mjs`: debuggable build, cleartext traffic, backup, exported components, leftover permissions, secrets in the bundle | It catches planted defects in a release build of `fixtures/expo-app` |
| A7 | S | Offer Anthropic's `claude-security` in `/core:plugins` before a release of a sensitive project. It runs only when the user starts it, so ADR-0024's reason against it does not apply. State that it uses a lot of the plan's usage | ADR-0024 amended, the list updated |

### 3.2 Mobile and stores

| Id | Size | Work | Done when |
| --- | --- | --- | --- |
| M1 | M | **Store facts with dates and `store-check.mjs`** (stack-mobile): one file of requirements, each with source, effective date and `CHECKED` date, as `shared/support.mjs` does. The script reads the app config: target API, minimum iOS, permissions that need a declaration, privacy manifest. It warns when the facts are over 60 days old. The checklist gains trader status, user-generated content rules and the age questions | Planted configs fail with the right source link |
| M2 | L | **In-app purchases and subscriptions**: a reference in `app-feature` (products, restore, grace period, refunds, required texts) and server-side verification in the backends' `service-feature`. Default is the stores' own APIs through an open-source library; no paid middle service | Simulated purchases, renewals and refunds pass against local test doubles. Real sandbox accounts are the owner's (§6) |

### 3.3 Games, 2.5D and 3D

| Id | Size | Work | Done when |
| --- | --- | --- | --- |
| G0 | M | **Spike and ADR.** One small scene (a character, 200 instanced objects, one shadow, physics) built on each candidate of §4 for web, iOS simulator and Android emulator. Record frame time, memory, download size, crashes | The ADR names one default per row of §4, with measurements, and what was rejected |
| G1 | L | **`game` 0.1.0, 2D on the web:** rule, `setup`, `game-design` (user-only: one-page design document, core loop, scope cut), `game-build` (fixed time step, simulation apart from rendering, input for touch, keyboard and gamepad, versioned saves, pause when hidden), `game-verify` | A small original 2D game in `fixtures/game-web`; a recorded input run gives the same final state twice |
| G2 | M | **2.5D for games:** isometric maps (coordinates, draw order, picking), 3D scenes with an orthographic camera and flat characters, layered depth | One isometric level in the fixture; tests for coordinate conversion and draw order |
| G3 | L | **3D on the web:** character and camera control, physics, collisions, levels from glTF, level of detail, instancing, compressed textures, budgets for draw calls, triangles and texture memory | One 3D level in the fixture within its budgets |
| G4 | L | **2.5D and 3D on mobile** with G0's defaults (ADR-0034: the web game in a WebView shell, then WebGPU for scenes without physics): lifecycle, touch controls, heat and battery tiers, asset loading, the way back when the GL context is lost | The levels of G2 and G3 run in `fixtures/expo-app` as release builds on both simulators |
| G5 | M | **`game-verify` complete:** simulation tests without a screen, a bot that plays seeded levels, screenshots of fixed frames, frame time and memory limits, accessibility (remapping, subtitles, reduced motion, colour) | A planted slow scene and a planted memory leak both fail |
| G6 | S | **Vendor plugins offered:** Unity, Unreal and Xcode, when the project is one of theirs. ADR that amends the admission rule: only the platform's own maker, from the official catalog, reviewed by us, never pre-ticked | ADR, reviewed list, detection tests |
| G7 | M | **`creative` 1.2.0:** 2.5D for product scenes on web and React Native (layered depth, CSS 3D, isometric scenes, orthographic camera) and the native renderer choice from G0. Evals prove the border between `creative:webgl` and `game` | Both routing directions pass |

Rules for every game: original names, characters, art and levels; a licence record for each asset (`creative:assets`
format); no paid randomness before the store rule and the law of each target country were checked. Real-time
multiplayer is not in 0.x: the turn-based server rules stay, and a network model gets its own plan.

### 3.4 Quality, UX, backend, obligations

| Id | Size | Work | Done when |
| --- | --- | --- | --- |
| Q1 | S | **`REVIEW.md`** template in `core:init`, filled from the stack and governance choices, short, add-only. `core:update` offers it to existing projects. Claude Code older than 2.1.333 ignores it | A fixture scaffold has it, and a planted rule violation is reported by `/code-review` |
| Q2 | M | **Quality limits** (core, optional): coverage of changed lines, duplication and complexity, read from the reports the stacks already produce. Only changed code counts, so an old project does not turn red | Planted uncovered and duplicated changes fail; an untouched old file passes |
| Q3 | M | **`/core:go-live`**, user-only: collects evidence for restore test, alerts, rollback, limits, secrets, privacy records, load test, store items. Each line is proven, open or not applicable | On a fixture, no line is "proven" without a file, run or date |
| Q4 | S | **Account data setting** in GETTING-STARTED: on personal plans a setting decides whether sessions may train models (kept 5 years if on, 30 days if off). Each person checks it | Text and link in place |
| Q5 | M | **`ux-flow` and `ux-writing`** (design): flows with their error paths, a usability test plan for five people, interface and error texts, a terms list | Output evals with a good and a bad sample |
| Q6 | L | **Messaging, WebSocket and search:** references in the three backends' `service-feature` and in data-sql. One broker with tested code (RabbitMQ), Kafka as guidance; full-text search in the database first | Retry, duplicate and reconnect tests against containers in CI |
| Q7 | M | **`/governance:obligations`**, user-only: which laws may apply (EU accessibility, AI Act, CRA, Turkish e-commerce and marketing consent), which record each needs, an accessibility statement draft. A lawyer decides | Dated sources per line; nothing is stated as legal advice |
| Q8 | M | **Run what was never run:** output evals, one plugin at a time, `--runs 1`, capped; live checks 1, 2, 5 and 7 to 10 | Results in `evals-results/` and the live-checks issue; failures fixed first |

### 3.5 On request

Cloud and infrastructure as code, Python, Flutter, native Swift and Kotlin, Go. They stay frozen (coverage plan, K3)
until the owner names the one a project uses (§7, E6): an unproven plugin helps nobody.

## 4. 2.5D and 3D: candidates

These were the candidates. **[ADR-0034](../adr/0034-3d-and-2-5d-defaults.md) decided with measurements** and replaces the mobile 2.5D and 3D rows. Versions are npm's on 2026-12-24.

| | Web | React Native and Expo |
| --- | --- | --- |
| 2D game | Phaser 4.3; PixiJS 8.24 when only a renderer is needed | Skia 2.14 with Reanimated |
| 2.5D | Phaser for tile maps; Three.js with an orthographic camera when depth or light matters | Skia for layers and isometric tiles; the 3D row with an orthographic camera otherwise |
| 3D | Three.js 0.188 or React Three Fiber 9.8 with Rapier physics; Babylon.js 9.40 when the team wants a full engine | React Three Fiber on `expo-gl` for light scenes; `react-native-filament` 1.11 for heavier ones (native renderer and physics, GLB only) |
| Watch | WebGPU | `react-native-webgpu` 0.30 |
| Large 3D game | Unity or Unreal with the maker's plugin (G6) | the same |

What the spike had to answer, because no source did (answers in the ADR):

- **Physics on mobile.** Rapier's JavaScript build is WebAssembly. Whether it runs in React Native's engine is unknown;
  if not, Filament's own physics or a small collision module replaces it.
- **iOS simulator.** React Three Fiber's documentation warns that simulators can crash with its renderer and asks for a
  real device. A simulator result is then a floor, and a phone is needed (§6).
- **Filament's upkeep.** Its package was last published in May 2026.
- **A web game inside an app shell** as a third way to mobile: frame rate, and the store's rule on thin wrappers.
- **Phaser 4's isometric maps:** its README does not mention them.
- **Repeatable physics.** Rapier says its JavaScript build gives the same result on every platform with the same version
  and order of calls, but not when the game uses `Math.sin` or `Math.cos`. The simulation rule must say so.

## 5. Order

| Wave | Packages | Why |
| --- | --- | --- |
| 1. Close risks | A1, A2, A3, A7, M1, Q1, Q4 | Small, and Play's location rule applies from 2027-01-27 |
| 2. Prove quality | Q8, A4, A5, A6, Q2, Q3 | Proof of today's skills comes before more skills |
| 3. Games: base | G0, G6, G1, G2 | The spike decides the mobile path early |
| 4. Games: 3D | G3, G4, G5, G7 | Needs wave 3 |
| 5. The rest | M2, Q5, Q6, Q7 | Useful, not blocking |
| 6. On request | §3.5 | Needs a real project |

In a wave, packages that touch different plugins can run side by side; two that touch the same plugin cannot. Before a
new wave starts, the owner says yes once.

## 6. Only the owner can do these

- A yes before every billed run (Q8 and the evals of new skills).
- An iPhone and a mid-range Android phone for G4; without them mobile 3D stays experimental.
- Apple and Google sandbox accounts for M2. Nothing is bought for this plan.
- A lawyer or data protection officer for Q7.

## 7. Decisions

The owner accepted recommendations E1 to E5 on 2026-12-24. E6 waits for the owner's answer.

| # | Question | Recommendation |
| --- | --- | --- |
| E1 | New plugin `appsec`, or squeeze it into governance? | New plugin; governance has 5 tokens left |
| E2 | New plugin `game`, against ADR-0018's decision 8? | Yes; that decision covered turn-based games only |
| E3 | Offer the plugins of Unity, Epic and Apple? | Yes, offered and never pre-ticked. Unity's and Epic's can run code inside the editor, where core's guards do not see it; the offer must say so |
| E4 | Quality limits on by default? | Off; `core:init` asks. Limits nobody chose get switched off |
| E5 | Real-time multiplayer now? | No; separate plan after G4 |
| E6 | Which cloud and which further languages do the teams use? | No recommendation; only the owner knows |

## 8. Facts and their sources

Checked on 2026-12-24. **Unconfirmed** facts must be confirmed on an official page before they enter a plugin.

| Fact | Source |
| --- | --- |
| OWASP Top 10:2025; ASVS 5.0.0; API Security Top 10 2023; MASVS 2.1.0 | [Top 10](https://top10.owasp.org/2025/), [ASVS](https://asvs.owasp.org/), [API](https://owasp.org/API-Security/), [MASVS](https://github.com/OWASP/masvs/releases) |
| npm 12: `min-release-age` (days, off by default), `allow-scripts`, `strict-allow-scripts`. npm 12 skips unreviewed scripts by default with a warning; npm 11.17 runs them; npm 10 ignores all three settings (tried) | [npm config](https://docs.npmjs.com/cli/v12/using-npm/config) |
| pnpm: `minimumReleaseAge` 1440 minutes, `strictDepBuilds` on, by default | [pnpm resolution](https://pnpm.io/settings/dependency-resolution), [pnpm build](https://pnpm.io/settings/build) |
| Play: target API 36 since 2026-08-31; location rule from 2027-01-27; trader status since November 2026; memory and code size limits from 2027-02-15; updates without 16 KB page support are refused from 2027-02-01 | [target API](https://developer.android.com/google/play/requirements/target-sdk), [quality](https://support.google.com/googleplay/android-developer/answer/18852573), [page size](https://developer.android.com/guide/practices/page-sizes), [October policy update](https://support.google.com/googleplay/android-developer/answer/18100766) |
| Apple: Xcode 26 and the 26 SDKs since 2026-04-28; iOS 13 or later as target since 2026-09-09. **Unconfirmed:** new age questions on dating and AI chat by 2027-01-12 (one news site; not on Apple's page on 2026-12-24, so not in the plugin) | [upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) |
| CRA reporting since 2026-09-11 | [European Commission](https://digital-strategy.ec.europa.eu/en/policies/cra-reporting) |
| `/code-review` reads the root `REVIEW.md` of the default branch since 2.1.333 | [Code Review](https://code.claude.com/docs/en/code-review) |
| Training setting and retention on personal plans | [data usage](https://code.claude.com/docs/en/data-usage) |
| React Three Fiber's simulator warning; Rapier's repeatability; Filament's features | [R3F](https://r3f.docs.pmnd.rs/getting-started/installation), [Rapier](https://rapier.rs/docs/user_guides/javascript/determinism), [Filament](https://github.com/margelo/react-native-filament) |

## 9. Not planned

- Anthropic's managed Code Review and Claude Approvals: Team and Enterprise plans, billed by use.
- `security-guidance`: it repeats core's guards and reviews.
- Mods: they run outside the sandbox and no need asks for one.
- A Godot plugin: its maker offers none for Claude Code, and community servers would need a full review first.

## 10. Progress

- [x] Wave 1 (2026-12-24)
  - [x] Q1, A7, Q4: core 1.16.0. Not tried: whether `/code-review` finds more with `REVIEW.md` (billed).
  - [x] A1: stack-node 1.13.0, stack-web 1.7.0, stack-mobile 1.1.0. CI proves the settings with real npm, pnpm and Yarn 4. **Left out:** Bun
    (not tested). `npm ci` does not check the age of a version that the lockfile already holds.
  - [x] M1: stack-mobile 1.2.0. CI plants wrong settings in the real Expo fixture. No store submission has used it.
  - [x] A2 and A3, in one pull request: appsec 0.1.0 ([ADR-0032](../adr/0032-appsec-plugin.md)), core 1.17.0. It found that our own Nuxt
    fixture and rule had a policy that broke the page; corrected in stack-web 1.7.1.
- [ ] Wave 2: everything but Q8 (2026-12-24)
  - [x] A4, A5, A6: appsec 0.2.0, stack-mobile 1.2.1. The abuse tests find holes planted in the NestJS, .NET and Spring fixtures, and the
    release check finds planted defects in real Android builds. **Not tried:** a signed iOS build and a device. There is no output eval
    for the ASVS skill, because the suite holds one output case per plugin.
  - [x] Q2: core 1.18.0 ([ADR-0033](../adr/0033-quality-limits.md)). **This plan was wrong:** the stacks do not write coverage reports, so
    the skill changes the test step. Whole-project limits and mutation testing are left out.
  - [x] Q3: core 1.18.0. The script judges evidence that people record. It opens no link.
  - [ ] Q8, in parts, each after the owner's yes (2026-12-24, one run per case, list price):
    - [x] The six trigger cases of appsec: 6 of 6, $1.10.
    - [x] The output case of all 16 plugins, about $5.10 with the reruns. 14 pass. We also read the results and ran some of the code. That found
      what the patterns did not: a .NET endpoint that any tenant could write through, telemetry with outdated packages and e-mail addresses in
      traces, an inventory that ruled out a DPIA for patients. Fixed in stack-dotnet 1.8.1, devops-selfhosted 1.4.1, governance 1.4.1, ui-audit
      1.0.1 and work-github 1.3.1, and seen in a second run (work-github's own skill did not run there).
    - **Two cases fail and stay as they are:** `creative` (a small CSS fade) and `work-github` (only a PR description). The results are usable, but
      Claude does not open the skill for work this small. Longer descriptions did not change that, so they were taken back. In a project
      the path-scoped rules and the PR template carry the essentials.
    - [x] The four trigger and boundary cases of `ui-audit`, whose description changed: 4 of 4, $0.56.
    - [ ] The live checks 1, 2, 5 and 7 to 10.
- [x] Wave 3: G0, G6, G1, G2
  - [x] G0, 2026-12-24: measured on the web, the iOS simulator and the Android emulator. Real phones are still needed for the mobile rows
  - [x] G6, 2026-12-24: `/core:plugins` offers Unity's and Epic's plugins ([ADR-0035](../adr/0035-plugins-from-a-platforms-maker.md)), and since 2026-12-25 Apple's `xcode`
  - [x] G1, 2026-12-25: game 0.1.0 and core 1.22.0 ([ADR-0037](../adr/0037-game-plugin.md)). The example game is played in Chromium and WebKit in CI, and nine
    planted mistakes are each found. **Not tried:** its evals (billed), a real phone, a gamepad, a game other than the example.
  - [x] G2, 2026-12-25: game 0.2.0 ([ADR-0038](../adr/0038-2-5d-games.md)). One courtyard as an isometric picture and as a 3D scene, with one simulation; picking and
    draw order are compared with an independent calculation, and `game-check` taps the picture. **Not tried:** a real phone, a large or turning map.
- [x] Wave 4: G3, G4, G5, G7
  - [x] G3, 2026-12-25: game 0.3.0 ([ADR-0039](../adr/0039-3d-games-on-the-web.md)). A third-person level with physics, made from one model, within budgets that `game-check`
    measures; its recording ends the same in Node and three browsers. **Not tried:** a real phone, a level from Blender, skinned characters, its evals (billed).
  - [x] G4, 2026-12-25: game 0.4.0 ([ADR-0040](../adr/0040-games-in-a-mobile-app.md)). All pages of the example run in an Expo app as release builds on iOS simulators and
    an Android emulator; a run goes on after the app was ended. The app is `fixtures/game-web/app`, not `fixtures/expo-app`. Scenes without physics on
    WebGPU moved to G7. **Not tried:** an iPhone and a mid-range Android phone (frame rate, heat, battery), a store review. It stays experimental until then.
  - [x] G5, 2026-12-25: game 0.5.0 ([ADR-0041](../adr/0041-what-game-check-can-see.md)). Bots, frame time, memory, kept pictures and access; 22 planted mistakes are each
    found. **Not measured:** the graphics card's time, flashing, subtitles (the example has no sound), a real phone.
  - [x] G7, 2026-12-25: creative 1.2.0. `fixtures/depth` has layers, a box, an isometric picture and a room with an orthographic camera, tested in Chromium and
    WebKit, and `fixtures/depth/app` the same in an Expo app with WebGPU: release builds in the iOS simulator and the Android emulator. **Not tried:** the two
    evals of the border between `creative:webgl` and `game` (billed), a real phone, the scene in React Three Fiber.
- [ ] Wave 5: M2, Q5, Q6, Q7
- [ ] Wave 6: on request
