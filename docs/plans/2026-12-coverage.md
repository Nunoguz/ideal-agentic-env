# Coverage plan: every plugin is enough for its own topic

- **Date:** 2026-12-23
- **Status:** accepted by the owner on 2026-12-23, with the recommendations of §7; waves 1 to 7 are done (2026-12-24), P3 waits until a
  project asks
- **Owner's goal:** a teammate who installs a plugin finds everything its topic needs in it, and does not look for a
  third-party skill, plugin or service to fill a hole.
- **Method:** the rules, skills, agents, verify steps and shipped scripts of all 14 plugins were compared with what each
  plugin promises, then every gap below was searched for in the repository. It is a review of content. The plugins were
  not run for it, and a gap can still hide in something that exists but works badly.

## 1. What "enough" means

A topic is covered when a plugin has all four of these:

1. **Rule:** the decisions and pitfalls, loaded only with the files they concern.
2. **Skill:** the procedure, from the request to a verified result.
3. **Check:** a deterministic script or test in `verify` or CI for whatever must never happen.
4. **Proof:** it ran on a fixture or a sample project, not only in unit tests.

Libraries (an auth library, a queue, Playwright) are the project's dependencies, not holes: the plugin names a default,
says when to choose another, and covers its pitfalls. A topic that is left out is named in the plugin's README, with
the reason, so nobody assumes it is there.

## 2. Findings in short

| Plugin | State | Biggest holes |
| --- | --- | --- |
| core 1.12.1 | Strong | No debugging skill; no release flow for web and API projects |
| governance 1.2.3 | Strong | No privacy notice or consent implementation; no dynamic security scan |
| work-github 1.2.2 | Strong | No release notes skill outside the optional routine; no sub-issues or milestones |
| design 1.2.1 | Partial | No token contrast check, component inventory, chart or form guidance |
| creative 1.1.3 | Strong | Sound, page transitions |
| ui-audit 0.15.2 | Strong, experimental | Multi-step flows on the web, native `rtl`; no owner trial |
| stack-web 1.3.0 | Partial | Core Web Vitals by hand; no feature skill, i18n, data fetching, session, PWA |
| stack-node 1.4.0 | Partial | No sign-in, jobs, cache, upload, e-mail, webhook guidance outside billing; no contract script |
| stack-dotnet 1.1.0 | Partial | The same service topics; no OpenAPI check; no module boundary test |
| stack-java-spring 1.1.0 | Partial | The same service topics; no endpoint skill; no OpenAPI check |
| stack-mobile 0.4.2 | Partial, experimental | Push, offline sync, sign-in, crash reporting; native builds never proven |
| data-sql 1.1.5 | Partial | MySQL is promised without a rule or lock checks; no schema design or seed skill |
| devops-selfhosted 1.0.6 | Partial | No TLS and proxy, server hardening, alert rules, backup script or image publishing |
| growth 0.7.0 | Partial, experimental | Structured data, broken links, site moves, content briefs, log analysis |
| (none) | Missing | AI features in products (now `ai-features`, wave 5); load testing (now a skill of the backend stacks, wave 4) |

## 3. Gaps and work packages

One package is one pull request with its version bump, tests, eval cases and README. **P1** is a promise the plugin
already makes and does not keep, or a security risk. **P2** is a common need. **P3** is useful, and waits.

### 3.1 growth (0.7.0 → 1.0.0)

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| G1 | 1 | `seo-check` checks JSON-LD only for valid JSON and retired types; broken internal links, redirect chains, click depth, image `alt`, sitemap `lastmod` and an unreachable `og:image` pass | Add these checks with required properties per schema type; keep the old codes stable |
| G2 | 1 | Nothing guides a domain, URL or framework move, the change that loses the most traffic | `site-migration` skill, and a script that checks a redirect map (one hop, no loop, target answers 200) |
| G3 | 2 | `keyword-map` says what to write about, but no skill takes a page from query to published text | `content-brief` skill: intent, outline, evidence, internal links, structured data, review of the finished page |
| G4 | 2 | No server log analysis; IndexNow is advised in a rule without a script | `crawl-log.mjs` (bots, status codes, wasted crawl; IP addresses never stored) and `indexnow.mjs`, which asks first |
| G5 | 2 | No local, product, video, news or image search guidance; no Bing data | References in `seo-audit`; Bing exports in `search-opportunities.mjs` |
| G6 | 2 | Store reviews are not read; screenshot frames are left to the user's design tool | Review analysis from a store export; a local HTML-to-image template for store screenshots |
| G7 | 1 | 1.0.0 | After G1–G3: run every skill as an installed plugin in a new session on the sample, fix, then release the web layer as stable (ADR-0022) |

### 3.2 stack-web

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| W1 | 1 | `perf-budget` tells people to check key pages by hand | `web-vitals.mjs`: LCP, CLS and a scripted interaction with the project's own Playwright, budgets in the settings file, as a `verify --full` step |
| W2 | 1 | Skills exist for scaffolding and tests, not for building a feature | `feature` skill: route, data, form, the four states, access, tests |
| W3 | 2 | No rules for i18n, client data fetching and cache, forms, session handling in the browser | One reference each behind `feature`; rules only for the pitfalls that fail silently |
| W4 | 2 | Error tracking has a privacy rule but no way to add it; no PWA or service worker guidance | References with self-hostable defaults |
| W5 | 3 | Astro, SvelteKit and Angular have no profile, though growth detects them | A profile when a project asks |

### 3.3 Service topics for stack-node, stack-dotnet and stack-java-spring

The three stacks miss the same topics. Each gets one new skill, `service-feature`, with one reference per topic, so the
always-on cost is one description per stack. Shared principles go in `shared/`; library choices stay in each stack.

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| S1 | 1 | Sign-in: the rules cover deny by default and, in part, rate limits and CSRF; nothing covers sessions, refresh token rotation, OAuth/OIDC, password reset, passkeys or MFA | `auth` reference per stack, a checklist, and tests the project keeps |
| S2 | 1 | Webhooks and idempotency are covered only in `billing` and `game-server` | `webhooks` and `idempotency` references: signature, replay window, exactly-once effects |
| S3 | 1 | File upload: no guidance on size, real type, storage or access | `uploads` reference |
| S4 | 2 | Background jobs, outbox, cache, transactional e-mail and realtime | One reference each, with failure and retry tests |
| S5 | 1 | `contract:check` is described in stack-node, no script ships; .NET and Spring have no contract check | One shared breaking-change check for OpenAPI documents, used by all three |
| S6 | 2 | Spring has no endpoint skill; .NET has no module boundary test; Nest has no scaffold reference | Close each difference between the stacks |
| S7 | 2 | No load testing anywhere | A shared `load-test` skill: k6 scenario, thresholds, local or staging targets only |

### 3.4 data-sql

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| D1 | 1 | The `mysql` profile installs no MySQL rule, and `migration-check` has no MySQL lock rules | `mysql.md`; MySQL lock rules (`ALGORITHM`, `LOCK`, implicit commits); a MySQL CI service |
| D2 | 2 | No skill for designing a schema or for seed and test data | `schema-design` and `seed-data` skills; synthetic data only |
| D3 | 2 | `query-review` starts from a query somebody already suspects | Finding slow queries from `pg_stat_statements`, Query Store and the MySQL digest; pool sizing |
| D4 | 3 | Full-text search, JSON, partitioning | References |

### 3.5 devops-selfhosted

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| O1 | 1 | `deploy` assumes a prepared server: no TLS, reverse proxy, firewall, SSH or updates | `server-setup` skill with a reviewed Caddy template and a read-only check script |
| O2 | 1 | `backup-restore` is text only | Backup and timed restore-test scripts for PostgreSQL and SQL Server, proven in CI against throwaway databases |
| O3 | 2 | `deploy` expects an image in a registry, but no workflow publishes, signs or attests one | Optional publish workflow: digest, SBOM, provenance |
| O4 | 2 | `observability` ships no configuration | A Collector, Prometheus, Loki, Tempo and Grafana Compose file, alert rules and a runbook template |
| O5 | 3 | Kubernetes stays experimental | A kind cluster in CI: install, upgrade, roll back |

### 3.6 stack-mobile

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| M1 | 1 | Never proven: native iOS and Android builds, screens behind sign-in, a real Maestro run | Trial on a demo app with the simulator and emulator; fix what it finds |
| M2 | 2 | No push notifications, offline sync, sign-in or crash reporting | `app-feature` skill with one reference each |
| M3 | 2 | 1.0.0 | After M1 and M2; EAS and store submission stay experimental until a real account runs them |

### 3.7 design, creative, ui-audit

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| X1 | 1 | The DESIGN.md contrast table is filled in by hand. The axe scan sees only pages somebody opened, so an unused or later token pair can fail unnoticed | `contrast-check.mjs` over the DESIGN.md token pairs, light and dark, as a verify step |
| X2 | 2 | No component inventory, so screens invent new variants | `component-inventory` skill: what exists, duplicates, a local gallery page |
| X3 | 2 | No guidance on forms, tables, charts, icons or e-mail templates | References behind `ui-build` |
| X4 | 2 | `ui-verify` looks at two widths in Chromium | Add a tablet width and WebKit; leave the deep audit to ui-audit |
| X5 | 2 | ui-audit's `steps` work only for native screens; a web screen needs its own route or a discovered one, so a wizard's later steps are missed | `steps` for web screens under the mutation shield |
| X6 | 2 | ui-audit is experimental, its newest rules only warn, native `rtl` is missing | Full audits of the sample and demo apps, measure false alarms, promote rules, then 1.0.0 |
| X7 | 3 | creative: sound and page transitions | References |

### 3.8 core, governance, work-github

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| C1 | 2 | `verify` explains a failing check, but no skill takes a bug from report to root cause | `debug` skill: reproduce, narrow down, prove the cause, regression test |
| C2 | 2 | Only mobile has a release flow | `release` skill in work-github: version, changelog and notes from merged pull requests, tag after a yes |
| C3 | 2 | governance records consent and notices but does not help to build them | `privacy-notice` skill (facts from the inventory; legal approves the text) and a consent pattern without a paid service |
| C4 | 2 | Static scans only | Optional ZAP baseline workflow against a locally started app, never a remote host |
| C5 | 3 | Sub-issues, dependencies, milestones | Extend `spec` and `triage` |

### 3.9 New plugin: `ai-features`

| Id | P | Gap | Work |
| --- | --- | --- | --- |
| A1 | 1 | No plugin covers products that call a language model, though teams now build them often. The refresh plan (§4) named it the best next candidate | ADR and plugin 0.1.0: rules for prompt injection, output validation, tool permissions, personal data sent to a provider, timeouts and cost limits |
| A2 | 2 | No way to test such a feature | `ai-feature` and `ai-eval` skills: a small golden set, a cost cap, recorded answers in CI so that it makes no billed calls |

Claude Code's own `/claude-api` skill stays the source for API details; the plugin does not copy it.

## 4. Quality work that applies to every plugin

- **Q1, output evals.** The evals prove that a skill triggers, not that its result is good. Add one output case per
  plugin, on a small fixture. Runs are billed: one plugin at a time, `--runs 1`, with a cost cap, after the owner's yes.
- **Q2, fixtures.** CI fixtures cover Nuxt, .NET with SQL Server and Spring with PostgreSQL. Add a Node API with a
  Next.js site, which also runs `growth`, `design` and the contract check.
- **Q3, honest scope.** Every README gets a "What it does not cover" section, and `validate.mjs` requires it.
- **Q4, budget.** The limit is about 900 always-on tokens per plugin. governance (870), core (795) and growth (742) are
  close to it. New skills there replace or merge descriptions first; the limit is not raised.

## 5. Order

| Wave | Packages | Why |
| --- | --- | --- |
| 1. Broken promises | D1, S5, W1, X1, G1, Q3 | The plugin already claims these |
| 2. Risk | S1, S2, S3, O1, O2, G2 | Security, data loss and lost traffic |
| 3. growth 1.0.0 | G3, G7, Q2 | Closes the question that started this plan |
| 4. Daily work | W2, W3, S4, S6, S7, D2, D3, C1, C2 | What teammates do every week |
| 5. AI features | A1, A2 | New plugin, needs its ADR first |
| 6. Mobile and audit to 1.0.0 | M1, M2, M3, X5, X6 | Needs devices and longer trials |
| 7. The rest of P2 | G4, G5, G6, W4, O3, O4, X2, X3, X4, C3, C4, Q1 | Useful, not blocking |
| 8. On request | every P3 | Only when a project asks |

Each package starts by checking current versions and facts, because they change between waves. Third-party tools follow
the admission policy (review, pin, ADR).

## 6. Only the owner can do these

- A Search Console property and read-only credentials, to prove `gsc-fetch`.
- Apple, Google Play and Expo accounts, to prove submission and real builds. Nothing is bought for this plan.
- A yes before every billed eval run, and before every 1.0.0.
- A teammate's first-use trial. It finds what a review by the author cannot.

## 7. Decisions

The owner accepted all three recommendations on 2026-12-23.

| # | Question | Recommendation |
| --- | --- | --- |
| K1 | Release growth 1.0.0 now or after its gaps are closed? | After G1–G3 (wave 3) |
| K2 | Add `ai-features`, although no project has asked yet? | Yes, in wave 5 |
| K3 | Unfreeze `stack-python`, `data-nosql`, native Swift and Kotlin, and cloud plugins? | No. Without a real project they could not be proven (§1, point 4), and would only add experimental plugins |

## 8. Progress

- [x] Wave 1: D1, S5, W1, X1, G1, Q3
  - [x] D1: data-sql 1.2.0. MariaDB gets the same checks but was not run against a server.
  - [x] S5: stack-node 1.5.0, stack-dotnet 1.2.0, stack-java-spring 1.2.0. Left for S6: a springdoc document in the Spring
    fixture.
  - [x] W1: stack-web 1.4.0.
  - [x] X1: design 1.3.0.
  - [x] G1: growth 0.8.0.
  - [x] Q3: every README says what the plugin does not cover. Remove a line there when its package ships.
- [x] Wave 2: S1, S2, S3, O1, O2, G2
  - [x] S1: stack-node 1.6.0, stack-dotnet 1.3.0, stack-java-spring 1.3.0. The OpenID Connect parts were not run against a
    provider.
  - [x] S2: stack-node 1.7.0, stack-dotnet 1.4.0, stack-java-spring 1.4.0.
  - [x] S3: stack-node 1.8.0, stack-dotnet 1.5.0, stack-java-spring 1.5.0. Images, scanning and object storage are guidance
    without tested code.
  - [x] O1: devops-selfhosted 1.1.0. Proven on a GitHub runner; a public certificate and Debian were not part of it.
  - [x] O2: devops-selfhosted 1.2.0. The off-site copy and the systemd units were not run.
  - [x] G2: growth 0.9.0. No real site was moved with it.
- [x] Wave 3: G3, G7, Q2
  - [x] G3: growth 0.10.0. No page written with it has been published or measured.
  - [x] G7: growth 1.0.0. Seven skills ran in fresh sessions on the sample; `store-listing` did not. Store listings, deep links, the
    Search Console fetch and the routines stay experimental parts.
  - [x] Q2: `fixtures/node-next`, a Fastify API on PostgreSQL and a Next.js site; stack-node 1.9.0. OpenID Connect, NestJS and
    rate limits are not in it.
- [x] Wave 4: W2, W3, S4, S6, S7, D2, D3, C1, C2
  - [x] D3: data-sql 1.4.0. Not proven: managed services, whose roles and settings differ, and a real production load.
  - [x] D2: data-sql 1.3.0. Not proven: MariaDB; `seed-check` cannot recognise names and postal addresses. The eval cases were not run.
  - [x] C2: work-github 1.3.0, core 1.14.0 (shell-guard asks before a version tag is pushed). Not proven: a real tag and GitHub release; the eval case
    was not run.
  - [x] C1: core 1.13.0. Not proven: the eval case was not run.
  - [x] S7: stack-node 1.12.0, stack-dotnet 1.8.0, stack-java-spring 1.8.0. Not proven: a run against a real staging host, and the numbers of a
    real service; the eval cases were not run.
  - [x] S4: stack-node 1.11.0, stack-dotnet 1.7.0, stack-java-spring 1.7.0. Not proven: a real mail provider, a proxy in front of the live
    updates, and MySQL (guidance only). WebSocket has rules, no code.
  - [x] S6: stack-node 1.10.0, stack-dotnet 1.6.0, stack-java-spring 1.6.0. `nest new` itself was not run, and the Nest fixture has no database.
  - [x] W2, W3: stack-web 1.5.0. The tested code is React; Vue, Nuxt and Server Actions have guidance only, and no real browser or API ran it.
- [x] Wave 5: A1, A2
  - [x] A1: ai-features 0.1.0, core 1.15.0. Not proven: a product with real provider calls; `ai-check` matches text and does not follow data.
  - [x] A2: ai-features 0.2.0. Not proven: a real provider (the recordings come from an invented one on this machine; the
    adapter's field names come from the documentation), a budget reached in use, an approval in a real interface, the
    `off-topic` and trigger evals (billed, not run). .NET, Java and Python are guidance.
- [x] Wave 6: M1, M2, M3, X5, X6
  - [x] X5: ui-audit 0.16.0. Proven on a fixture wizard in Chromium, WebKit and Firefox; not yet on a real application, and not in a real
    Safari or Chrome, where steps are refused.
  - [x] M1: stack-mobile 0.5.0. A demo app (`fixtures/expo-app`) as a release build on an iOS 17.5 simulator and an Android 15
    emulator, five Maestro journeys twice in a row on each, screenshots behind sign-in. Bugs the trial caught in the app:
    a push-token listener that called itself (22,788 requests in about a minute), a deadlock when the server ends a session during a
    sync, a signed-out start on the wrong screen, a render error that closed the app and lost its report, a
    push service that never answers and so kept the settings screen and the sign-out waiting. In the plugin: screenshots
    covered by iOS's link question were reported as a success. Not proven: a physical device, a signed build, a remote push
    through APNs or FCM, a real crash server.
  - [x] M2: stack-mobile 0.6.0, skill `app-feature` with four references; their code is the demo app's, tested in CI and run on both
    simulators. Not proven: a message through APNs or FCM, a real crash server, sign-in with an outside provider, the trigger
    eval (billed, not run).
  - [x] M3: stack-mobile 1.0.0 ([ADR-0017](../adr/0017-stack-mobile-e2e-and-releases.md), amendment). `release` and the game
    parts stay experimental: no EAS account and no game on a device.
  - [x] X6: ui-audit 1.0.0 ([ADR-0028](../adr/0028-ui-audit-plugin.md), amendment). Full audits of four web applications and an Expo
    app on both platforms: 30 of the first 100 findings were false, from six causes; all fixed. Native `rtl` is in. No rule was
    raised to an error. Not proven: an application of another team, a physical phone, real Safari and Chrome, WebViews, the AI review.
- [x] Wave 7 (2026-12-24): G4, G5, G6, W4, O3, O4, X2, X3, X4, C3, C4, Q1
  - [x] G4: growth 1.1.0. Not proven: a real site's log, and a real IndexNow request (nothing was announced).
  - [x] G5: growth 1.2.0. Not proven: a real Bing export; Microsoft does not document its column names.
  - [x] G6: growth 1.3.0, in the experimental store part. Not proven: a real review export, a real listing.
  - [x] W4: stack-web 1.6.0. Not proven: a real error server, a phone's home screen, push messages; Vue, Nuxt and Next.js have guidance
    only.
  - [x] O3: devops-selfhosted 1.3.0 ([ADR-0031](../adr/0031-publishing-images.md)). Proven with a registry on the CI runner. Not proven: a real
    registry, the signature of public repositories.
  - [x] O4: devops-selfhosted 1.4.0. Proven with the real containers on the CI runner. Not proven: a server under load, a real alert channel, the
    outside heartbeat. Host metrics (disk, memory) are not in it. The trial found that the stack could not
    start at all: Compose gives a read-only container no secret from the environment.
  - [x] X2: design 1.4.0. The gallery page ran as a Vite page; Next.js, Nuxt and Expo have guidance only.
  - [x] X3: design 1.5.0. Not proven: the e-mail example in a real mail program.
  - [x] X4: design 1.6.0, stack-web 1.6.1. Not proven: the real Safari.
  - [x] C3: governance 1.3.0. Not proven: a notice a lawyer approved, a real analytics tag behind the consent code.
  - [x] C4: governance 1.4.0. Proven with the real ZAP on a small application; a second server it links to was never asked. Not proven: a
    project's own application.
  - [x] Q1: 15 output cases and the free test of their graders ([ADR-0015](../adr/0015-plugin-evals.md), amendment). **No case was run:** billed, one
    plugin at a time, after the owner's yes. The same holds for the trigger cases of `component-inventory` and `privacy-notice`.
- [ ] Wave 8: the P3 packages, each when a project asks
