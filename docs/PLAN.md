# ideal-agentic-env: plan of record

> **Status:** Phases 0–5 and both December plans are done; the open work is in
> [plans/2026-12-next.md](plans/2026-12-next.md). Last updated: 2026-12-11.
> This document is for people. Decisions are recorded in [adr/](adr/); work in progress lives in [plans/](plans/).

---

## 1. Decisions

| Topic | Decision | Consequence |
| --- | --- | --- |
| Distribution | **A Claude Code plugin marketplace in a public GitHub repository** (MIT) | Free. A team adds it once with `claude plugin marketplace add Nunoguz/ideal-agentic-env`; each project records the plugins it uses in its own `.claude/settings.json` ([ADR-0001](adr/0001-marketplace-architecture.md), [ADR-0013](adr/0013-one-step-onboarding.md)). |
| Tool | **Claude Code only** | The old multi-tool generation (`sync_agent_docs.py`, parity checks, a Copilot file) is gone. Every plugin needs Claude Code 2.1.332 or newer ([ADR-0021](adr/0021-claude-code-floor-2-1-332.md)); CI runs 2.1.346 ([ADR-0024](adr/0024-platform-alignment-2.md), [wrap-up W1](plans/2026-12-wrap-up.md)). |
| Stacks | .NET/C#, Java/Spring, TypeScript/JavaScript (React, Next.js, Vue, Nuxt, Node), SQL, React Native/Expo; Python, NoSQL and native mobile when a project asks | **One plugin per stack.** A project installs only what it needs, so context stays small. Python, NoSQL and native iOS/Android were planned and are frozen until a real project proves them ([§8.3](#83-phase-5-closure-2026-11-24), [plans/2026-12-next.md](plans/2026-12-next.md) §9). |
| Scale | A small team, but **KVKK, SOC 2 and ISO 27001 apply to every project** | `governance` is installed in every project. |
| Claude plan | Individual Pro/Max | No managed settings, so policies are enforced by **project settings, hooks, git hooks, CI and branch protection**. |
| GitHub plan | **Free**, public repository | `main` has branch protection ([ADR-0013](adr/0013-one-step-onboarding.md)). The compensating controls chosen while the repository was private stay as a second line: the pre-push hook, `shell-guard`'s approval, the `change-audit` workflow and open-source scanners ([ADR-0003](adr/0003-law-layer-on-github-free.md), [ADR-0004](adr/0004-ci-security-tools.md)). |
| Work tracking | GitHub Issues/Projects **and** local PBI files in the repository | Both use one schema; the same skills work with either. |
| Deployment | Self-hosted, VPS or Kubernetes; other targets must be easy to add later | `devops-selfhosted`, plus a template and a guide for cloud plugins ([ADDING-A-CLOUD.md](ADDING-A-CLOUD.md)). |
| Autonomy | **Auto mode plus hook guardrails** | Routine work runs without asking; dangerous operations are blocked deterministically by hooks; push, PR, merge and deploy always need a person. A destructive command against a production-looking target needs a typed confirmation ([ADR-0019](adr/0019-read-only-database-access-and-confirmation.md)). |
| UI/UX | **A design language per project** | Every project starts with a design direction and tokens; UI work follows them; visual and accessibility checks are mandatory. |
| Language | Everything in the repository in English | People talk to Claude in their own language; skills, rules, hooks, docs and ADRs are English. `npm run validate` warns about Turkish prose; quoted trigger phrases, eval prompts and the confirmation phrase stay. |

---

## 2. Principle: advice, rules, law

The old setup's biggest weakness: nearly every rule was **text** (CLAUDE.md, playbooks), and a model does not always
follow text. Here each rule goes into the layer that matches the damage done when it breaks:

| Layer | Mechanism | What goes there | Can it be bypassed? |
| --- | --- | --- | --- |
| **Advice** | CLAUDE.md, `.claude/rules/*.md`, skill text | Style, preferences, architectural direction, how-tos | Yes (the model can forget) |
| **Rule** | Claude Code hooks (PreToolUse, PostToolUse, Stop, SessionStart, …) | No reading secrets, dangerous commands, protected files, formatting, "not done until the tests pass" | Binding on Claude only |
| **Law** | Git hooks, **CI**, branch protection, CODEOWNERS | Secret scanning, SAST, vulnerable dependencies, tests, migration rules, licenses | **No**: it binds people too |

**Rule of thumb:** anything described as "must never happen" lives in at least one **Law** layer as well. A rule we
write in CLAUDE.md but never check in CI is not an unbreakable rule.

**One verify command:** every project has `scripts/verify.mjs` (`--fast` / `--full`). Claude's Stop hook, the
developer's terminal and CI call **the same command**.

---

## 3. Repository layout

```
ideal-agentic-env/
├── .claude-plugin/marketplace.json      # the catalog
├── plugins/
│   ├── core/                            # REQUIRED: constitution, hooks, workflow, core agents, project template
│   ├── governance/                      # REQUIRED: KVKK/GDPR, SOC 2, ISO 27001, audit, compliance CI
│   ├── work-github/                     # GitHub Issues/Projects and local PBIs
│   ├── design/                          # design language, UI quality, accessibility, visual checks
│   ├── creative/                        # art direction, motion, WebGL experiences on top of design
│   ├── growth/                          # search, AI search, app stores, launch, activation, experiments
│   ├── ui-audit/                        # whole-app UI and UX audit with evidence (web, mobile web, Android, iOS)
│   ├── ai-features/                     # product features that call a language model: limits, injection, tools, personal data
│   ├── appsec/                          # security headers proven on the running app, vulnerability disclosure
│   ├── game/                            # real-time 2D, 2.5D and 3D games, web and app: repeatable simulation, a check that plays them
│   ├── devops-selfhosted/               # Docker, Compose, Kubernetes/Helm, observability, backups
│   ├── data-sql/                        # PostgreSQL, SQL Server, MySQL
│   ├── stack-dotnet/
│   ├── stack-java-spring/
│   ├── stack-web/                       # TS/JS frontend: React, Next.js, Vue, Nuxt
│   ├── stack-node/                      # TS/JS backend: Node, Nest, Fastify
│   └── stack-mobile/                    # React Native and Expo
├── shared/                              # files vendored into several plugins (npm run sync)
├── templates/cloud-plugin/              # the skeleton for a cloud plugin (scripts/new-plugin.mjs)
├── fixtures/                            # small projects CI sets up and verifies end to end
├── scripts/                             # validate, sync, evals, new-plugin; zero dependencies
├── docs/                                # plan of record, guides, ADRs, plans
├── .github/workflows/                   # validation, tests, fixtures, security, change audit, evals
└── CLAUDE.md                            # rules for working on this repository
```

The project template that `/core:init` scaffolds lives in `plugins/core/skills/init/templates/`, because an installed
plugin ships only its own directory.

Every plugin has the same shape:

```
plugins/<name>/
├── .claude-plugin/plugin.json           # name, version (semver), description, engines, dependencies
├── skills/<skill>/SKILL.md (+ references/, scripts/)
├── agents/<agent>.md
├── hooks/hooks.json + scripts
├── rules/                               # path-scoped rules that setup copies into the project
├── stack.json                           # stack plugins: the stack contract (ADR-0006, ADR-0010)
├── evals/                               # trigger cases for every model-invocable skill (ADR-0015)
├── .lsp.json / .mcp.json                # when needed
├── README.md                            # what it does, when to install it
└── CHANGELOG.md
```

---

## 4. What the plugins contain

Each plugin's README is the reference; this section is the overview.

### 4.1 `core` (required)

**Engineering constitution.** A short set of engineering laws, injected into every session by the SessionStart hook,
so it is versioned centrally, never copied into projects, and reaches everyone on update. Topics: correctness (no
invention, nothing is done until it is verified), scope (no unrequested work, no speculative abstraction, no TODO left
behind), security (no secrets, no personal data in logs or fixtures, untrusted input), data (irreversible operations
only with explicit approval) and communication (a short plan before large changes).

**Hooks** (zero-dependency Node scripts, exec form, Windows, macOS and Linux, each with tests;
[ADR-0002](adr/0002-cross-platform-hooks.md)). Safety hooks fail closed, convenience hooks fail open.

| Event | Hook | Behaviour |
| --- | --- | --- |
| SessionStart | `session-context` | The constitution and the project status (branch, recent plans, setup state), again after compaction |
| PreToolUse (Bash, PowerShell) | `shell-guard` | Blocks or asks before dangerous commands (root deletes, `curl \| sh`, force pushes, `DROP`/`TRUNCATE`, `kubectl delete`, `terraform destroy`, …); project rules can require a typed confirmation |
| PreSkillShellCommand | `skill-shell-guard` | The same rules for commands a skill injects as it loads |
| UserPromptSubmit | `confirm-gate` | Approves one command when the user types the confirmation phrase with its one-time code |
| PreToolUse (Read, Grep) | `read-guard` | Blocks reading secret files |
| PreToolUse (edit tools) | `edit-guard` | Blocks edits to merged migrations and content with secrets; asks before protected paths |
| ConfigChange | `config-guard` | A session cannot switch the guards off |
| PostToolUse (edit tools) | `format-dispatch` | Runs the stack's formatter on the edited file |
| PostToolUse, PermissionDenied, SessionEnd | `audit-trail` | A local, content-free JSONL trail (SOC 2 / ISO 27001 evidence) |
| Stop | `verify-gate` | After changes, Claude cannot finish until `verify --fast` is green (loop-protected) |
| PreCompact | `compact-context` | The compaction summary keeps the active plan, failing checks and approvals |

**Skills:** `init` (detect, pick, install, scaffold, set up and verify in one run), `plugins`, `update`, `plan`,
`implement`, `verify`, `pre-pr`, `adr`, `guardrail` and `env-request`.
Two more are optional and typed by the user: `quality` (limits for the lines a branch changes,
[ADR-0033](adr/0033-quality-limits.md)) and `go-live` (production readiness, line by line with evidence).

**Agents** (narrow tools, mostly read-only): `architect`, `reviewer` (the plan, the constitution and project rules),
`security-auditor`, `test-engineer`. Claude Code's built-in `Explore` agent does broad searches.

Built-ins are **not re-implemented**, only wired to the project: `/code-review` and `/security-review` run inside
pre-pr ([ADR-0024](adr/0024-platform-alignment-2.md)); `/simplify`, `/init`, `/run` and
`/fewer-permission-prompts` stay as they are. `/core:plugins` offers Anthropic's own plugins that fit the project
and repeat nothing here, and Unity's, Unreal's or Apple's in their projects (ADR-0035), never pre-ticked.

### 4.2 `governance` (required)

This plugin does not **make** a project compliant; it produces the engineering side of compliance and its evidence.
Certification and legal judgement belong to people (the DPO, the auditor).

- **Skills:** `setup` (records skeleton and CI), `data-inventory` (a VERBİS-ready inventory: purpose, legal basis,
  retention), `threat-model` (STRIDE), `dpia`, `access-matrix`, `audit-logging`, `retention-and-erasure`,
  `incident-response`, `control-map` (maps the work to SOC 2 CC and ISO 27001 Annex A controls), `tracking-plan`.
- **Agent:** `compliance-auditor` checks a PR against the data inventory and the control map.
- **Hook:** `inventory-check` reminds Claude to update the inventory when a schema gains a personal-data-looking field.
- **CI (the Law layer):** `security` (gitleaks, Semgrep CE, OSV-Scanner for vulnerabilities and licenses, an SBOM with
  Syft), `compliance` (the data-inventory gate and a compliance report per PR) and `change-audit` (a detective control
  for change management). The severity policy blocks CVSS 7.0 and above
  ([ADR-0004](adr/0004-ci-security-tools.md), [ADR-0009](adr/0009-dependency-gate-severity-policy.md)).
  Container images are scanned by devops-selfhosted (Trivy, [ADR-0011](adr/0011-container-scanning.md)). SOC 2 change-management evidence = a PR + green CI + `change-audit`.
- **AI traceability:** commit trailers mark AI contributions; the local audit trail records which model acted.

### 4.3 `work-github`

- One work schema: title, context, acceptance criteria, out of scope, risks, test plan, compliance impact.
- Source: a GitHub issue **or** `docs/pbi/<id>.md`; the skills handle both the same way.
- Skills: `setup` (issue forms, PBI folder, labels; optional Claude review workflow and read-only routines),
  `write-issue`, `take-issue` (claim → branch → plan → implement → pre-pr), `pr`, `triage`, `spec`.
- The `gh` CLI, not an MCP server: less context and a smaller attack surface.

### 4.4 `design`

Goal: no app should look generically "AI-made".
- `design-direction`: audience, feel, references and **clichés to avoid**; the output is `DESIGN.md` plus tokens
  (colour, type scale, spacing, radius, motion, density, dark mode).
- `ui-build`: every UI change follows DESIGN.md and the tokens; `token-lint` enforces it in verify and CI.
- `ui-verify`: opens the app in a browser, captures mobile, desktop and dark views, and runs axe for WCAG 2.2 AA.
- The `design-critic` agent reviews screenshots against DESIGN.md.
- UX rules: empty, loading, error and partial states; keyboard use; `prefers-reduced-motion`.

### 4.5 Stack plugins (one contract)

Every stack plugin fulfils the same **contract**, so adding a stack is mechanical. The contract lives in `stack.json`,
and one shared setup script applies it to the project ([ADR-0006](adr/0006-stack-contract.md),
[ADR-0010](adr/0010-stack-contract-v2.md)):

| Part | Content |
| --- | --- |
| `rules/` | Path-scoped rules, loaded when matching files are touched |
| Skills | `setup`, `scaffold`, `test`, `upgrade-deps`, plus two to four stack-specific skills |
| LSP | A language server for real type and definition information |
| Formatter and linter | Registered with `format-dispatch` |
| Verify steps | Commands added to `scripts/verify.mjs` |
| CI fragments | Service containers, setup steps and checks for the project's `ci.yml` |
| Guarded commands | The stack's destructive commands for shell-guard |

Focus per stack:
- **stack-dotnet:** nullable on, analyzers as errors, EF Core migration discipline, minimal API or Clean Architecture
  chosen by ADR.
- **stack-java-spring:** Modulith boundaries, ArchUnit, Flyway forward-only, Testcontainers.
- **stack-web:** React Server Components boundaries, bundle budgets, Core Web Vitals, Vue and Nuxt profiles.
- **stack-node:** strict TypeScript, zod at boundaries, Nest and Fastify patterns, API contracts, a game-server and a
  billing profile.
- **stack-mobile:** React Native and Expo, device checks, Maestro end-to-end flows, sign-in, offline sync, push and crash
  reports. Stable since 1.0.0; EAS releases and turn-based games are experimental parts.
- **data-sql:** migration safety (locks, backfills, expand/contract), index review, RLS, query plans, read-only
  database exploration, the `db-reviewer` agent.

### 4.6 `devops-selfhosted`

- Docker (multi-stage, non-root, minimal images), Compose, Kubernetes/Helm (experimental), Coolify/VPS.
- Observability: OpenTelemetry, structured logs without personal data, health and readiness.
- Secrets (SOPS, Sealed Secrets), backups with restore tests, zero-downtime deploys.
- Container and deploy-file scanning with Trivy in CI ([ADR-0011](adr/0011-container-scanning.md)).
- **Clouds as plugins:** [ADDING-A-CLOUD.md](ADDING-A-CLOUD.md) and `templates/cloud-plugin/`. A cloud plugin
  (`cloud-aws`, `cloud-azure`, `cloud-gcp`) fulfils a contract: `setup`, `deploy`, `secrets`, `iac`,
  `observability` and `cost-guard` skills, plus guarded commands for the provider's destructive CLI calls.

### 4.7 `growth`

Search and AI search, app stores, launch, activation, monetization and experiments, with the same discipline as the
rest: checks in verify, sources for every claim, drafts instead of automatic posting
([ADR-0022](adr/0022-growth-plugin.md), [plans/2026-12-growth.md](plans/2026-12-growth.md)). The web layer is stable since
1.0.0; store listings, deep links, the Search Console API fetch and the routines are experimental parts.

### 4.8 `creative`

Art-directed digital experiences on the web (landing, campaign, portfolio, storytelling and immersive pages), with
React and Vue first-class. It depends on `design` and extends it: a "Creative direction" section in DESIGN.md, motion
tokens, path-scoped `creative.md`, `motion.md` and `webgl.md` rules, `art-direction`, `kickoff`, `experience-build`,
`motion`, `webgl`, `experience-verify`, `assets` and the read-only `creative-critic` agent. Its law layer is
`asset-budget.mjs` in `verify --full`: a new asset without a provenance record in `assets/PROVENANCE.json`, or a
texture, model or font over budget, fails CI. Product UI stays with `design:ui-build`. In React Native apps an
`rn-creative` rule (Reanimated, Gesture Handler, Skia, React Three Fiber on `expo-gl`, Rive, Lottie) replaces the web
rules, on top of stack-mobile. Stable since 1.0.0 for the web and since 1.1.0 for React Native
([ADR-0025](adr/0025-creative-plugin.md), [plans/2026-12-creative.md](plans/2026-12-creative.md)).

### 4.9 `ui-audit`

A whole-app UI and UX auditor: every configured screen and theme is turned into a platform-neutral Snapshot and
measured by deterministic rules (layout, touch, type, contrast through axe-core, content, console errors). Every
finding has evidence and a fingerprint, and runs are diffed against a baseline. The engine is zero-dependency code that
setup installs as managed files in `.github/scripts/ui-audit/`; Playwright and axe are the project's devDependencies.
A mutation shield in code blocks every write, refuses production hosts and never clicks `neverClick` controls. It
depends only on `core` and uses `design` when present; `design:ui-verify` stays the quick per-change check. Stable since
1.0.0; real Safari and Chrome, WebViews in apps and the AI review are experimental parts
([ADR-0028](adr/0028-ui-audit-plugin.md), [plans/2026-12-ui-audit.md](plans/2026-12-ui-audit.md)).

### 4.10 `ai-features` (experimental)

For products that call a language model, with any provider. The project keeps one register, `ai-features.json`: models with
price and date, and every feature with its limits, budgets, personal data and tools. The product reads its limits from it
and `ai-check` in `verify --fast` checks it, together with provider calls outside one folder, tools that write without
approval, answers that become code, HTML or SQL, and provider keys in a browser or an automatic CI job. `ai-eval` in `verify --full`
runs a golden set per feature with recorded answers, so CI makes no billed call. Skills: `ai-feature` (tested gateway,
budget, tools with approval) and `ai-eval`. It depends only on
`core`; the data inventory and the threat model stay with `governance`
([ADR-0030](adr/0030-ai-features-plugin.md), [plans/2026-12-coverage.md](plans/2026-12-coverage.md) §3.9).

### 4.11 `appsec` (experimental)

For apps that people outside the team use. `header-check` in `verify --full` starts the built app and reads the headers,
cookies and content security policy of the pages the project names; `disclosure-check` in `verify --fast` keeps
`SECURITY.md` and `security.txt` valid. `asvs-check` keeps the ASVS record honest. Skills: `security-headers`, `asvs`, `abuse-tests`, `mobile-security` and
`vulnerability-disclosure`. It depends only on `core`;
scanners, the threat model and incident response stay with `governance`
([ADR-0032](adr/0032-appsec-plugin.md), [plans/2026-12-expansion.md](plans/2026-12-expansion.md) §3.1).

### 4.12 `game` (experimental)

Real-time 2D, 2.5D and 3D games in the browser. The rules of a game are a simulation without a screen that repeats exactly from a seed and the
inputs; `game-sim-check` in `verify --fast` keeps clocks, chance and the engine out of it. `game-check` in `verify --full` plays the built game in real
browsers: speed, input, pause, saves, recordings, taps, phone screens. Since 0.2.0 also 2.5D: isometric maps, and Three.js scenes with a fixed
orthographic camera ([ADR-0038](adr/0038-2-5d-games.md)). Since 0.3.0 also 3D with physics, levels from a model and drawing budgets
([ADR-0039](adr/0039-3d-games-on-the-web.md)), and since 0.4.0 the same game in an Expo app ([ADR-0040](adr/0040-games-in-a-mobile-app.md)). Skills: `game-design` (user-only), `game-build`, `game-verify`. It depends only on
`core` and expects `stack-web`'s build step. Turn-based games stay with stack-mobile and stack-node, scenes on a page with `creative`
([ADR-0037](adr/0037-game-plugin.md), [plans/2026-12-expansion.md](plans/2026-12-expansion.md) §3.3).

---

## 5. Admission policy: MCP servers and "a skill I saw online"

Every connector and skill costs context, widens the attack surface and can carry prompt injection. So:

1. Do not add what is not needed. If a CLI does the job (for example `gh`), do not add an MCP server.
2. A third-party skill or plugin is **never installed straight from the internet**. It is reviewed and, if worth it,
   vendored into this repository under our ownership.
3. Every addition is a PR plus a short ADR: what it solves, at what cost, who owns it.
4. A skill without an eval does not enter the marketplace.

Anthropic's own plugins from its official catalog may be **offered** without vendoring, and only installed on a
user's choice ([ADR-0016](adr/0016-optional-claude-review-workflow.md), [ADR-0024](adr/0024-platform-alignment-2.md)).
Vendor plugins listed in that catalog are third-party content, with one exception: a plugin by a platform's own maker, for a
platform no plugin here covers, may be offered in the same way after we have read it ([ADR-0035](adr/0035-plugins-from-a-platforms-maker.md)).

Optional per project: browser automation for UI checks, a documentation MCP server for current library docs, and a
read-only database MCP server against a **local development database** only. Error tracking (for example Sentry)
when a project needs it.

---

## 6. Setting up a project (as a teammate sees it)

[GETTING-STARTED.md](GETTING-STARTED.md) is the guide. In short:

1. Once per machine: `claude plugin marketplace add Nunoguz/ideal-agentic-env` and install `core` for the user.
2. In a project: `/core:init` detects the stacks, lets you pick plugins, installs them at project scope, scaffolds,
   runs every setup and verifies.
3. Teammates who clone the project trust the folder and get the missing plugins installed.
4. `scripts/verify.mjs`, the CI workflows, the PR template, CODEOWNERS and the compliance document skeleton are in place.

Files that stay in the project (they cannot live in a plugin):

```
CLAUDE.md                         # project-specific only: domain, architecture, commands, trusted environment
.claude/settings.json             # permissions, plugin list
.claude/ideal-agentic-env.json    # the marketplace's project configuration
.claude/rules/                    # path-scoped project rules and guardrails
docs/{adr,plans,pbi,security,compliance}/
scripts/verify.mjs
.github/workflows/  .github/CODEOWNERS  .github/pull_request_template.md
DESIGN.md                         # projects with a UI
```

---

## 7. Quality of this repository

- **CI:** structural validation (`scripts/validate.mjs`) and the official `claude plugin validate . --strict`, unit
  tests for every hook and script on Linux and Windows (macOS on `main`), fixture projects set up and verified end to
  end, security scans, and the change audit. Evals run on demand ([ADR-0015](adr/0015-plugin-evals.md)).
- **Versioning:** semver per plugin with a CHANGELOG; a breaking change is a major version with a migration note;
  0.x is experimental ([ADR-0012](adr/0012-v1-versioning-promise.md)).
- **Ownership:** CODEOWNERS; `main` is protected; every change goes through a PR.
- **Context budget:** every plugin's always-on cost is measured (skill and agent descriptions, the constitution);
  `validate.mjs` fails above the budget.
- **Dogfooding:** every phase ends with an end-to-end trial in a sample project.

---

## 8. Roadmap and history

| Phase | Content | Done when |
| --- | --- | --- |
| **0: Foundation** | Repository skeleton, marketplace.json, this repository's CLAUDE.md, ADR-0001, repository CI | `plugin validate` green, empty plugins install |
| **1: Core** | Constitution, hooks with tests, core skills and agents, the project template, `init` | `init` in an empty project gives working verify, hooks and CI |
| **2: Governance and work** | `governance`, `work-github`, CI security templates, compensating controls for GitHub Free | A sample issue end to end: plan → PR → green CI + compliance report (dogfooded on this repository) |
| **3: First stack wave** | `stack-web`, `stack-node`, `data-sql`, `design`, the stack contract ([ADR-0006](adr/0006-stack-contract.md)) | A full-stack sample app in a separate private repository, visually verified ([§8.1](#81-phase-3-closure-2026-11-23)) |
| **4: Second wave** | Vue and Nuxt, `stack-dotnet` (EF Core and SQL Server in `data-sql`), `stack-mobile` (React Native/Expo), `devops-selfhosted`, the cloud template; governance refresh and severity policy; stack contract v2 ([ADR-0010](adr/0010-stack-contract-v2.md)) | Fixture CI green for Nuxt and .NET + SQL Server; a sample app set up in real sessions, `verify --full` green ([§8.2](#82-phase-4-closure-2026-11-23)) |
| **5: Hardening** | Scope freeze, maturity labels and v1.0 ([ADR-0012](adr/0012-v1-versioning-promise.md)), team onboarding ([GETTING-STARTED.md](GETTING-STARTED.md)), `stack-java-spring` | **Done** ([§8.3](#83-phase-5-closure-2026-11-24)): the guide was tried end to end in a clean environment; stable plugins at 1.0.0 |

### 8.1 Phase 3 closure (2026-11-23)

**Evidence:**
- **Sample app:** [iae-sample-fullstack](https://github.com/Nunoguz/iae-sample-fullstack) (private sample
  repository): Next.js 16, Fastify 5, PostgreSQL and Drizzle.
- **Setup:** entirely from the marketplace, in real Claude Code sessions: `/core:init`, `/governance:setup`,
  `/work-github:setup`, the four stack setups and `/design:design-direction`.
- **Verification:** `verify --full` in CI: lint, typecheck, migration-check, token-lint; API tests against a real
  database; build and bundle budget; Playwright flows; `ui-verify` with 5 screens and states × 375/1280 px ×
  light/dark = 20 images and 0 axe WCAG 2.2 AA violations, kept as CI artifacts.
- **Review:** the `design-critic` agent reviewed the screenshots; every "must fix" finding was fixed.
- **The Law layer worked in a real project:** the license gate stopped LGPL and CC-BY dependencies, and the full scan
  stopped two dev-dependency vulnerabilities. The decisions went into the sample repository's ADR-0001.

**Found and fixed while dogfooding:**
- shell-guard also catches writes to protected paths through the shell (core 0.2.1).
- `core:init` detects every package of a monorepo (core 0.3.1).
- verify-gate no longer blocks on the same failure again and again (core 0.3.1).
- Stack setup prevents formatter conflicts (stack 0.1.1).
- migration-check: a false positive in the `lock_timeout` warning was fixed (data-sql 0.1.1).
- change-audit no longer counts cancelled runs that a newer run replaced (governance 0.1.3).

**Handed on to phases 4 and 5** (1–5 closed in phase 4, see §8.2):
1. governance: workspace packages showed as `UNKNOWN` in the license scan of a monorepo.
2. governance: a severity policy for the security gate ("it must not stop us for a Medium dev dependency").
3. Stack plugins could not add CI service containers or browser setup.
4. npm 11 does not run install scripts by default (`allowScripts`); stack-node and stack-web rules needed it.
5. Missing parts of the sample app: a detail screen, a "show the borrower" action with a reason and an audit log
   entry, authentication, a periodic erasure job.
6. To revisit in phase 5: squawk ([ADR-0007](adr/0007-migration-safety.md)), Core Web Vitals automation, a real
   Claude session on Windows.

### 8.2 Phase 4 closure (2026-11-23)

**Decisions (owner):**
- Scope: Vue and Nuxt, .NET (PostgreSQL and SQL Server), React Native/Expo, devops-selfhosted, the cloud template.
  `stack-java-spring`, `stack-python`, `data-nosql` and native mobile moved to phase 5.
- One branch, one PR; hybrid evidence: fixture CI in this repository plus one new sample repository.
- Security gate: CVSS 7.0 and above is red, below is reported ([ADR-0009](adr/0009-dependency-gate-severity-policy.md)).
  Container findings without a fix are reported ([ADR-0011](adr/0011-container-scanning.md)).
- `MIT-0` and `PostgreSQL` joined the default license allowlist.
- An official security patch in the same release line skips the 14-day cooldown when it fixes a red finding
  (ADR-0009 amendment).
- nginx was removed from the sample app (Critical findings without a published fixed image); the API serves the SPA.

**Evidence:**
- **Fixture CI** (`.github/workflows/fixtures.yml`): Nuxt (stack-web) and .NET + SQL Server (stack-dotnet, data-sql,
  EF Core migrations and integration tests against a SQL Server service container). Each fixture also proves a second
  setup run changes nothing.
- **Sample app:** [iae-sample-dotnet-vue](https://github.com/Nunoguz/iae-sample-dotnet-vue) (private sample
  repository): a .NET 10 API (EF Core + PostgreSQL, Identity), a Vue 3 web app, an Expo mobile app, chiseled images.
  `/core:init`, `/governance:setup` and `/stack-dotnet:setup` ran in real sessions; the rest through their scripts.
  The phase 3 leftovers were built: detail screen, the audited "show the borrower" action, authentication (web
  cookie, mobile bearer, no sign-up), the erasure job; API integration tests against real PostgreSQL. `verify --full`
  green locally in 12 steps; web checked in the in-app browser (light/dark, 375 px) and mobile in the iOS simulator.
- **iae-sample-fullstack** was updated with governance `--refresh`.

**Found and fixed while dogfooding:** OSV-Scanner's `--x-exclude` glob matches absolute paths; `expo install
--check` broke the cooldown (now `EXPO_OFFLINE=1`); `vue-language-server` timed out (the TS server with
`@vue/typescript-plugin` instead); TypeScript 6 and 7 changes went into the npm rule; `MapIdentityApi` with a
fallback policy locked `/login`; EF Core migrations are written with a BOM; CA1707 allowed in test names; nginx
`add_header` inside `location` drops security headers (Semgrep caught it); the container gate and the cooldown
deadlocked (hence the security-patch exception).

**Handed on to phase 5:**
1. `stack-java-spring`, `stack-python`, `data-nosql` and native mobile profiles (Swift/SwiftUI, Kotlin/Compose).
2. Mobile end to end: simulator input did not reach the app in Expo Go; no native iOS build (no CocoaPods); no
   Android emulator run.
3. `ui-verify` was not set up in the Vue sample.
4. The Kubernetes/Helm profile was not tried in a real project; the cloud plugin exists only as a template.
5. SQL Server's native client packages look "non-standard" to the license gate; the first real project decides.
6. Two dev-dependency exceptions in iae-sample-fullstack became unnecessary under the new policy.
7. `core:init` did not add a stack added later (for example devops after a Dockerfile) to `enabledPlugins`.
8. squawk, Core Web Vitals automation, a real Claude session on Windows.

### 8.3 Phase 5 closure (2026-11-24)

**Decisions (owner):**
- Phase 5 adds no features except `stack-java-spring`; the environment opens to the team.
- Maturity labels and the semver promise ([ADR-0012](adr/0012-v1-versioning-promise.md)): stable (1.0.0) for core,
  governance, work-github, design, data-sql, stack-web, stack-node, stack-dotnet, stack-java-spring and
  devops-selfhosted; experimental for stack-mobile, devops-selfhosted's Kubernetes profile, stack-java-spring's Gradle
  support and the cloud template.
- The empty `stack-python` and `data-nosql` were removed from the catalog and the repository.
- The two dev-dependency exceptions in iae-sample-fullstack were removed.
- Maven: several licenses listed by one pom count as a choice. EPL-2.0 did not join the allowlist; Logback and Jakarta
  Annotations need an expiring, owner-approved exception in each Spring project.
- SQL Server's native client packages stay off the default allowlist; each project decides with a justified,
  expiring exception (data-sql README).

**Evidence:**
- **Fixture CI:** `fixtures/spring-postgres` (Spring Boot 4.1, Spring Modulith 2.1, Flyway, Testcontainers
  PostgreSQL): idempotent setups, `verify --full` (the Modulith boundary test and MockMvc tests against real
  PostgreSQL) and governance's dependency gate.
- **Onboarding trial:** the guide's flow in a clean temporary repository with a separate Claude config: the marketplace
  added from the branch, plugins installed at project scope, then `/core:init`, `/governance:setup`,
  `/work-github:setup`, a first change (a Spring Boot service), `/core:init` again, `/stack-java-spring:setup` and
  `/data-sql:setup` in real sessions. `verify --fast` green; `verify --full` could not run locally (Docker disk full);
  the same tests are green in fixture CI.

**Found and fixed in the trial:**
- **Java dependency scanning was blind.** OSV-Scanner cannot resolve versions from a parent pom or BOM nor find Maven
  licenses, so the gate passed a Spring Boot project without scanning anything. Maven now produces the resolved tree as
  a CycloneDX SBOM, licenses come from it, and an unresolvable tree is red (governance 1.0.0).
- The dependency gate now says how many packages it scanned from which sources (governance 1.0.0).
- data-sql says when it adds no database service to CI because tests use Testcontainers (data-sql 1.0.0).
- The LSP check started jdtls with `--version`; it now looks the binary up on `PATH`.
- `core:init` wrote verify names that clashed with the stack plugin and a fixed Java 21 CI step for Java.
- The guide now says: run each setup as its own message; verify is empty in an empty repository; run `/core:init`
  again for a stack added later (the fix for §8.2 item 7).

**On request (frozen scope):** these come only when a real project asks for them.
- `stack-python`, `data-nosql`;
- native mobile (Swift/SwiftUI, Kotlin/Compose);
- devops's Kubernetes/Helm profile proven in a real project;
- cloud plugins (`cloud-*`, [ADDING-A-CLOUD.md](ADDING-A-CLOUD.md)).

**Later (not blocking onboarding):** tracked in [plans/2026-12-next.md](plans/2026-12-next.md) §1 and §6.
1. Mobile end to end: screens behind sign-in, native iOS and Android builds.
2. `ui-verify` in the Vue sample.
3. squawk ([ADR-0007](adr/0007-migration-safety.md)), Core Web Vitals automation, a real Claude session on Windows.
4. jdtls in a real Claude session; Gradle in a real project.
5. governance's document templates are English; Turkish templates for projects that choose `--docs-language Turkish`.
6. A real teammate's onboarding trial ([GETTING-STARTED.md](GETTING-STARTED.md)) and what comes out of it.

### 8.4 One-step onboarding (2026-11-24)

- The marketplace is public under MIT and was recreated with one initial commit, so that its history holds no personal
  data or private names.
- core is installed for the user and stays dormant outside set-up projects.
- `/core:init` detects, lets the user pick, installs, scaffolds, runs every setup and verifies, in one run.
  `/core:plugins` adds and removes plugins later.
- `main` has branch protection.
- Getting started is three steps: [GETTING-STARTED.md](GETTING-STARTED.md) and [ADR-0013](adr/0013-one-step-onboarding.md).

### 8.5 Native platform alignment, package 1 (2026-11-30)

A review of Claude Code 2.1.270–2.1.332 found manifest fields and hook events that replace conventions here
([ADR-0014](adr/0014-engines-and-dependencies.md)):
- every plugin needs Claude Code 2.1.323 or newer (`engines`), and every plugin but core depends on core
  (`dependencies`); `validate.mjs` enforces both;
- core 1.3.0: `config-guard` (ConfigChange) keeps a session from switching off the guards; the audit trail records
  denials, session ends and configuration changes; `compact-context` (PreCompact) replaces the progress note that was
  deferred in phase 1;
- `PostToolBatch` for `format-dispatch` was not adopted (it needs 2.1.328 for a small gain).
- Plugin evals ([ADR-0015](adr/0015-plugin-evals.md)): every model-invocable skill has a trigger case and every plugin
  an off-topic case in `plugins/<name>/evals/`; `validate.mjs` enforces coverage for free in CI; `npm run evals` and the
  on-demand `evals` workflow run them with `claude plugin eval`.
- Optional Claude review workflow (`/work-github:setup --review`, work-github 1.1.0) and a "Trusted environment"
  section in the scaffolded `CLAUDE.md` for auto mode's classifier (core 1.3.1)
  ([ADR-0016](adr/0016-optional-claude-review-workflow.md)).

Not adopted: a shared sandbox profile. The native `/sandbox` command is documented with the hosts each stack needs
(ADR-0016). `context: fork` for heavy skills was tried live later and not adopted ([ADR-0024](adr/0024-platform-alignment-2.md)).

### 8.6 growth plugin (2026-12-02)

A new `growth` plugin for search, AI search, app stores, launch, activation, monetization and experiments, in four
PRs: [plans/2026-12-growth.md](plans/2026-12-growth.md), [ADR-0022](adr/0022-growth-plugin.md).

- **G1, growth 0.1.0:** profile `site` and the `seo.md` rule; `seo-check.mjs` as the `seo` verify step;
  `search-opportunities.mjs` for Search Console exports; skills `seo-audit` and `keyword-map`. FAQ rich results are
  gone (May 2026), so `FAQPage` markup is a warning.
- **G2, growth 0.2.0:** profile `store` and the `store-listing.md` rule; `store-lint.mjs` and `deeplink-check.mjs`;
  `ask` guards on store publishing commands; skills `store-listing` and `launch`.
- **G3, growth 0.3.0:** profile `ux` and the `growth-ux.md` rule; `experiment.mjs`; skills `growth-loop` and
  `experiment`; stack-node's `billing` profile.
- **G4, growth 0.4.0:** `/growth:setup --optional routines` (read-only, one issue each).
- **growth 0.5.0:** tracked queries and month-over-month rankings.
- **growth 0.6.0:** `gsc-fetch.mjs`, the read-only Search Console API, credentials from the environment only
  ([ADR-0023](adr/0023-search-console-api-read-only.md)).
- **growth 1.0.0 (2026-12-23):** the web layer is stable after a trial of its skills on a sample site.

### 8.7 Backend and database safety (2026-12-02)

PR 3 of [plans/2026-12-mobile-game-backend-product.md](plans/2026-12-mobile-game-backend-product.md),
[ADR-0019](adr/0019-read-only-database-access-and-confirmation.md):
- core 1.4.0: guard decision `confirm` and the `confirm-gate` hook. A destructive command against a production-looking
  target is blocked with a danger notice and runs only after the user types `I understand and confirm this operation:
  <code>` (or the Turkish phrase), once, for that exact command.
- data-sql 1.1.0: `db-explore` (read-only role only, branch or staging first, personal data aggregated or masked),
  guards on destructive SQL and migration tools.
- stack-node 1.3.0: `api-contract.md` and the `contract` verify step.

### 8.8 Product owners (2026-12-02)

PR 4 of the same plan, [ADR-0020](adr/0020-product-skills-spec-tracking-plan-routines.md): work-github 1.2.0 adds the
`spec` skill and `/work-github:setup --routines` (weekly backlog digest, release notes draft, stale sweep; read-only,
one issue each, `gh api` so they work in cloud runs); governance 1.1.0 adds `tracking-plan`.

### 8.9 Claude Code floor 2.1.332 (2026-12-02)

PR 5 of the same plan, [ADR-0021](adr/0021-claude-code-floor-2-1-332.md): every plugin needs Claude Code 2.1.332 or
newer. core 1.5.0 adds `skill-shell-guard` (PreSkillShellCommand, fail closed), so the shell commands a skill injects at
load time get shell-guard's rules. `optionalDependencies` is not adopted: the docs do not describe its schema yet.

### 8.10 December follow-up (2026-12-11)

[plans/2026-12-next.md](plans/2026-12-next.md) collects everything left open and the Claude Code 2.1.335–2.1.345
changes, in five PRs:
- **N1** (#24): change-audit waits for late PR links (governance 1.1.2); `validate.mjs` checks README status versions
  and routine skill permissions.
- **N2** (#25, [ADR-0024](adr/0024-platform-alignment-2.md)): pre-pr runs the built-in `/code-review` and
  `/security-review` (core 1.6.0); `/core:plugins` offers Anthropic's own plugins; the audit trail records the model;
  CI runs Claude Code 2.1.341; `context: fork` not adopted.
- **N3** (#26): this document and the cloud guide in English.
- **N4** (#27): ADR-0001..0012 (renamed to English file names) and the older plugin READMEs and CHANGELOG entries in
  English; `validate.mjs` warns about Turkish prose.
- **N5** (#28): [LIVE-CHECKS.md](LIVE-CHECKS.md), a checklist the owner runs after each Claude Code floor change, and the
  sample repositories updated to the December releases. What the update showed was fixed in #29 (stack-mobile 0.3.3:
  Dependabot leaves the packages the Expo SDK pins alone) and #30 (core 1.6.1: an update leaves `.claude/settings.json`
  alone when the CLI only reorders it; a managed file's mark names the release that last changed its content).

### 8.11 creative plugin (2026-12-13)

A new experimental `creative` plugin for art-directed experiences, in seven phases:
[plans/2026-12-creative.md](plans/2026-12-creative.md), [ADR-0025](adr/0025-creative-plugin.md).
- **C1, creative 0.1.0:** profile `creative` and the `creative.md` rule; skills `setup`, `art-direction`, `kickoff` and
  `experience-build`; evals prove that a settings form stays with `design:ui-build`. Token-lint passes 3D scenes that
  read colours from a token file, so `design` did not change.
- **C2, creative 0.2.0:** profile `motion` and the `motion.md` rule; skill `motion` with references for GSAP and
  ScrollTrigger, Motion, Lenis, Rive, kinetic type and framework lifecycle. core 1.8.0 lists `creative` in
  `/core:plugins` and `/core:update`.
- **C3, creative 0.3.0:** profile `webgl` and the `webgl.md` rule; skill `webgl` with references for the Three.js
  lifecycle, React Three Fiber and Drei, TresJS and plain Three.js in Vue, GLSL, performance tiers, Spline, Theatre.js
  (optional) and WebGPU. stack-web 1.1.0 adds a separate `web.budget.lazyChunks` budget, because a lazy Three.js chunk
  alone is close to the default chunk budget.
- **C4, creative 0.4.0:** skill `experience-verify` with a Playwright spec that also runs in CI (frames and video,
  reduced motion, WebGL contexts, blank canvas, scroll hijacking, CLS, throttled frame rate, long tasks), the
  `creative-critic` agent, `creative.budget` settings and an `experience-verify` CI artifact. `scripts/evals.mjs
  --cases` runs only the eval cases a change needs.
- **C5, creative 0.5.0:** skill `assets` (user-invoked: fit check, provenance, optimization with free CLIs) and the
  managed `asset-budget.mjs` in `verify --full`: a new asset without a record in `assets/PROVENANCE.json`, or a
  texture, model or font over `creative.budget.assets`, fails CI. Setup now adds missing settings keys at every depth.
- **C6, creative 0.6.0:** profile `rn-creative` and the `rn-creative.md` rule for React Native and Expo packages
  (the web profiles never fire there); React Native references for `motion`, `webgl` and `experience-verify`, which
  uses `stack-mobile:device-verify`, simulator recordings, reduced motion and Android frame stats
  ([ADR-0026](adr/0026-creative-react-native.md)).
- **C7 fix PR, creative 0.7.0:** three trial projects (Vite + React, Nuxt, Expo) found plumbing bugs; the fixes make
  the CI evidence step appear next to design's, run setup before any library exists, make the spec see the whole page
  and a blank first frame, and settle GSAP's and OFL's licences (ADR-0025 amendment). The owner decided: web 1.0
  (released after a web demo runs green on 0.7.0), React Native stays experimental (creative plan §8).
- **Expo first run, stack-mobile 0.4.0 and core 1.9.0:** the C7 Expo trial's deferred S6 to S8. `typecheck` failed on
  every fresh Expo clone (git-ignored `expo-env.d.ts`) and now runs `expo customize tsconfig.json` first; setup notes
  the first `expo lint`, the export folder and the template's plugin and `AGENTS.md`; a `CLAUDE.md` that `/core:init`
  creates imports an existing `AGENTS.md` ([ADR-0027](adr/0027-expo-first-run.md)).
- **creative 1.1.0:** the Expo trial ran end to end on an iOS 27.1 simulator (gestures, Reduce Motion, a Skia reload,
  the critic); its last findings (recording the right screen of a foldable, checking that a loop stops, the captures
  the critic needs) went into the React Native verification reference, and the React Native layer became stable.
- **creative 1.0.0:** the React demo re-ran setup and ran its first CI on GitHub green. On the way, 0.7.1 and 0.7.2
  fixed the blank-canvas rule and made performance budgets report-only where WebGL is drawn in software (a CI runner
  without a GPU), while local runs now use the GPU; stack-web 1.1.3 annotated its run-time regular expressions for
  semgrep, and validate guards every shipped script. The web layer is stable; React Native stays experimental.

### 8.12 ui-audit plugin (2026-12-15)

A new experimental `ui-audit` plugin in nine phases: [plans/2026-12-ui-audit.md](plans/2026-12-ui-audit.md),
[ADR-0028](adr/0028-ui-audit-plugin.md).
- **U1, ui-audit 0.1.0:** setup with the shared setup code (the engine as managed files), the configuration and its
  schema, the Chromium web driver, the fail-closed mutation shield, the U1 rules with bad and good Snapshot fixtures in
  `npm test` and HTML fixtures in a real browser (`ui-audit-fixtures` workflow), fingerprints, baseline and diff, the
  CLI with a gate exit code, and the `audit` skill. core 1.10.0 lists `ui-audit` in `/core:init`, `/core:plugins` and
  `/core:update`.
- **U2, ui-audit 0.2.0:** recorded fixtures (`record`: HAR capture, anonymization, a secret scan, the raw capture
  deleted; `run --replay` answers the API from the fixture, read-only POSTs included), edge-case injection, sign-in
  with `login` (git-ignored sessions only), masking in screenshots and Snapshots, `aiExcludeScreens`, suppressions with
  an owner and an expiry, and the `ui-audit-gate` workflow that setup installs as a managed file.
- **U3, ui-audit 0.3.0:** WebKit and Firefox for web, `matrix["mobile-web"]` under Playwright's device emulation
  (WebKit and Chromium), a backward-compatible Snapshot extension (pinned bars, safe area, the light twin of a dark
  combination, the page at 200% zoom, a Tab walk, CLS), twelve rules (`safe-area`, `keyboard-cover`, `sticky-stack`,
  `page-length`, `target-spacing`, `focus-visible`, `focus-order`, `focus-trap`, `hover-only`, `font-scale`,
  `dark-parity`, `layout-shift`), the shield, replay and masking checked on every engine, and an iOS-Safari-only bug
  (no `requestIdleCallback`) found on WebKit and not on Chromium.
- **U4, ui-audit 0.4.0:** the on-demand visual AI review (`/ui-audit:review`: a bug eye and a design eye as read-only
  subagents, `design:design-critic` when `design` is installed, a `finding-verifier` for high-severity findings), the
  engine around it (jobs, the screens × combinations × eyes cap, the output contract, per-screen caps with a category
  balance, browser canvas crops checked pixel by pixel), the merge into `rule+ai` findings with the rule findings'
  ids, fingerprints and baseline unchanged, and the decision report (`/ui-audit:report`: a private artifact or a
  static HTML file, do / later / won't per fingerprint).
- **U5, ui-audit 0.5.0:** five content rules (`mixed-language`, `pseudo-loc` with text lengthened by 35% in the
  browser, `format` against the locale through `Intl`, `duplicate-content`, `color-only`) with optional Snapshot
  fields, and `/ui-audit:plan`: the "do" decisions become a phased plan in the project's `docs/plans/` and one
  work-github work item each (GitHub issue or local PBI) with the evidence image, acceptance criteria and the
  fingerprint, shown before anything is created and never opened twice.

---

## 9. Open work

Everything open is tracked in [plans/2026-12-next.md](plans/2026-12-next.md): its §1 inventory, its PRs, the
real-world trials that only a person can run (§6) and the watch list (§8). What the December plans left over (live checks, trials, demo and
sample decisions) is tracked in [plans/2026-12-wrap-up.md](plans/2026-12-wrap-up.md) §9. Earlier plans keep their own records:
[plans/2026-12-mobile-game-backend-product.md](plans/2026-12-mobile-game-backend-product.md) and
[plans/2026-12-growth.md](plans/2026-12-growth.md). The creative plugin's phase C7 is tracked in
[plans/2026-12-creative.md](plans/2026-12-creative.md). The planned `ui-audit` plugin (a whole-app UI and UX auditor
with evidence, web and native) is in [plans/2026-12-ui-audit.md](plans/2026-12-ui-audit.md), decided in
[ADR-0028](adr/0028-ui-audit-plugin.md).

The gaps found in a review of all 14 plugins on 2026-12-23, and the order to close them, are in
[plans/2026-12-coverage.md](plans/2026-12-coverage.md).

The next plan, accepted on 2026-12-24, adds application security, store rules, games with 2.5D and 3D, and quality
limits: [plans/2026-12-expansion.md](plans/2026-12-expansion.md).
