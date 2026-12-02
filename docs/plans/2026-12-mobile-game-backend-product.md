# Plan: mobile, turn-based games, backend data safety and product work

- **Status:** Done (PRs 1 to 5 shipped; stack-mobile 1.0 waits for a real-app trial)
- **Date:** 2026-12-02
- **Audience:** a Claude Code session that implements this plan in this repository
- **Scope:** five pull requests, in the order below. Each one is self-contained and mergeable on its own.

## 0. How to use this plan

1. Read `CLAUDE.md`, `docs/PLAN.md` §4.5, §5, §7 and §8.5, and ADR-0006, ADR-0010, ADR-0012, ADR-0014 and ADR-0015 first.
2. Work one PR at a time. Branch from an up-to-date `main` (`feat/<area>`), use Conventional Commits.
3. Before each PR, restate its short plan to the owner. Implement, then run `npm run check` until it is green.
4. Push, open the PR and wait for every check. **Merging needs the owner's explicit yes.** Auto-merge is not enabled in this repository.
5. After a PR merges, tick its box in §9 and continue with the next one.

## 1. Who this is for

Teams that build with this marketplace and asked for more support. Their projects are:
- **mobile apps** in React Native with Expo, for iOS and Android;
- **backends with a relational database**, usually Node (Fastify or NestJS) with PostgreSQL;
- **turn-based 2D games inside React Native apps**, such as chess and card games like Uno, with bigger games likely later;
- **product owners** who write the work, track adoption and ship releases.

## 2. Ground rules (from CLAUDE.md, restated so nothing is missed)

- Everything written into the repository is in English. The repository is public: no personal data, no private project names, no internal paths. Use generic examples only (e.g. "a chess app", `example.com`).
- **Stay Claude-native and small.** Add rules, skills and guards. Do not write MCP servers. Prefer a CLI (`maestro`, `eas`, `psql`, `gh`) over an MCP server.
- **Admission policy.** Never copy third-party skills, plugins, hooks or MCP servers into this repo. Official vendor plugins (Expo, PostHog, Unity) may only be **recommended** in docs or setup notes, optional, and the recommendation is recorded in an ADR.
- Versions live only in `plugin.json`. Every bump adds a `## <version>` section to the plugin's `CHANGELOG.md`.
- Every new model-invocable skill needs a trigger eval case in `plugins/<name>/evals/<skill>-trigger/` (about half the prompts in Turkish), or `npm run validate` fails. Run the changed suite with `npm run evals -- --plugins <name>` before the PR (it costs model calls; tell the owner the cost first).
- Skills that change the project (`setup`, `scaffold`) set `disable-model-invocation: true`.
- Always-on budget: model-invocable skill and agent descriptions at most ~900 tokens per plugin (`MAX_ALWAYS_ON_TOKENS` in `scripts/validate.mjs`). Adding skills to `stack-mobile` must stay under it; shorten descriptions rather than raising the limit.
- Hooks are zero-dependency Node `.mjs` with a `*.test.mjs` covering block and allow paths, and an explicit fail-closed or fail-open decision (ADR-0002).
- Destructive commands are guarded through `config.guardedCommands` in a plugin's `stack.json` (see `plugins/devops-selfhosted/stack.json`). Setup writes them into `.claude/ideal-agentic-env.json` and core's `shell-guard` enforces them. Each entry is `{ pattern, decision: "ask" | "deny", reason }`.
- Files under `shared/` are the source for vendored copies (`shared/manifest.json`, `npm run sync`). Never edit a copy.
- Older Turkish docs are translated to English when they are next changed (`plugins/stack-mobile/README.md`, `plugins/data-sql/README.md`, `plugins/stack-node/README.md`, `plugins/design/README.md`, and their CHANGELOG headings you touch).
- Never claim something works without running `npm run check`. Say plainly what was not verified (for example, a native build or a real device).

## 3. Facts verified on 2026-12-02 (re-check anything older than a month)

| Fact | Source |
| --- | --- |
| Latest Claude Code is 2.1.334. Plugins currently require `>=2.1.323`; CI pins 2.1.326. | code.claude.com/docs/en/changelog |
| `optionalDependencies` in `plugin.json` exists since 2.1.331. **Not confirmed on 2026-12-02:** the plugin dependency docs name only `dependencies` (strings or `{ name, version, marketplace }`); a 2.1.333 fix mentions "optional dependencies" without a key. Read the raw changelog before PR 5. | changelog |
| `PreSkillShellCommand` hook event exists since 2.1.332. It can refuse a skill's or command's inline shell commands as the skill loads. | changelog |
| Skills from MCP servers are beta (2.1.332). Not used by this plan. | changelog |
| Cloud scheduled tasks run one-time or on cron (2.1.334). Recurring tasks and `/loop` last up to 30 days (2.1.330). Scheduled tasks ask before running a skill that declares `allowed-tools` or hooks, unless `Skill(name)` is in `permissions.allow` (2.1.325). **Re-checked 2026-12-02:** cloud tasks have a one-hour minimum interval, store the prompt in the claude.ai account (not the repository), start in auto mode, do not install the repository's plugins, and cannot use `gh issue`/`gh pr` (GraphQL is blocked; `gh api` works). The 30-day expiry applies to `/loop` and session tasks. | changelog; code.claude.com/docs/en/routines, cloud-environments |
| Expo ships an official Claude Code plugin (Expo skills plus a remote Expo MCP server). The MCP part needs a paid EAS plan and SDK 54+ for local capabilities. | docs.expo.dev/agents/claude, docs.expo.dev/eas/ai/mcp |
| Maestro's CLI ships an MCP server (`maestro mcp`). Flows are YAML under `.maestro/`, run deterministically in CI. Needs Java 17+. Expo recommends Maestro for E2E. | docs.maestro.dev/get-started/maestro-mcp |
| Neon and Supabase both recommend read-only database access for agents (read-only role or mode) plus branches. Branching does not replace read-only. | neon.com/docs/ai/mcp |
| PostHog ships an official Claude Code plugin and a hosted MCP server (flags, experiments, insights). | posthog.com/docs/model-context-protocol/claude-code |
| Unity ships an official Claude Code plugin (September 2026). Godot has only community projects. | unity.com/blog/unity-plugin-for-claude-code |
| Stockfish is GPL-3.0. Bundling it in a closed-source store app is a licensing problem. | stockfishchess.org |

## 4. PR 1: stack-mobile to 1.0 (mobile package)

**Goal.** Mobile developers get E2E tests they can trust, a safe release path, and a stable plugin.

**ADR-0017:** "stack-mobile 1.0: Maestro E2E, guarded EAS releases, optional Expo plugin". Records: Maestro via its CLI, not its MCP server; EAS guards; Expo's official plugin recommended, not vendored or required; what "1.0" promises (ADR-0012).

Work:
1. **Skill `e2e-flow`** (model-invocable) in `plugins/stack-mobile/skills/e2e-flow/`.
   - Triggers: "write an E2E test for the login flow", "bu akış için uçtan uca test yaz", "test the checkout on the simulator".
   - Procedure: check `maestro --version` (if missing, tell the user how to install it and stop; never install it from the skill); start the app on a simulator or emulator (reuse `device-verify`'s launch logic in `device-shots.mjs` where possible); walk the journey by hand with `maestro` commands; write the flow to `.maestro/<journey>.yaml` using `testID`s, not visible text; run it twice; it must pass both times.
   - Rules for flows go in `references/maestro.md`: stable selectors (`testID`), no sleeps (use `extendedWaitUntil`), seeded test data, one journey per file, and tags (`smoke`, `regression`).
   - Add a `testID` rule to `rules/react-native.md`: interactive elements in core journeys get a stable `testID`.
2. **Verify step.** Add an optional `e2e` entry to `stack.json` `verify.full`, emitted only when the root `package.json` has an `e2e` script. Recommended: `maestro test .maestro --include-tags smoke`. CI keeps no native build (ADR-0005 minutes), so document that `e2e` runs locally or on a macOS runner the project pays for.
3. **Guarded EAS commands** in `stack-mobile/stack.json` `config.guardedCommands` (all `ask`):
   - `^(npx )?eas submit\b`: submitting to a store;
   - `^(npx )?eas update\b.*--(branch|channel)[ =]production\b`: an over-the-air update to production users;
   - `^(npx )?eas build\b.*--auto-submit\b`: a build that submits itself;
   - `^(npx )?eas (secret|env):(delete|push)\b`: changing project secrets;
   - `^(npx )?eas credentials\b`: changing signing credentials;
   - `^maestro cloud\b`: uploading the app to a third-party device cloud.
   - Add `scripts/validate.mjs` support if it only checks `guardedCommands` for cloud plugins today; the shape check should apply to any plugin that declares them. Add tests in `shared/stack-setup` or the setup test that the guards land in `.claude/ideal-agentic-env.json`.
4. **Skill `release`** (model-invocable): "ship this to the testers", "yeni sürümü yayınla", "can this go out as an OTA update?".
   - Decide OTA or a store build: compare the `runtimeVersion` fingerprint (`npx expo-updates fingerprint:generate` or the project's policy). Native change means a store build; JS-only means OTA is allowed.
   - Bump versions (`app.config.ts`), write release notes from merged PRs (`gh pr list --state merged --search "merged:>=<last tag date>"`), and then run the guarded EAS command, which asks the user.
   - The store checklist goes in `references/store-checklist.md`: privacy manifest, Play data safety, in-app account deletion, age rating, screenshots.
5. **Expo plugin recommendation.** `setup` prints a note when `expo` is detected: Expo's official plugin exists, it is optional, and its MCP part needs a paid EAS plan. Use the `hints` mechanism in `stack.json`. Do not add it as a dependency.
6. **Docs.** Translate `plugins/stack-mobile/README.md` to English. Document the new skills, the guards and what 1.0 promises.
7. **Evals.** Add `e2e-flow-trigger` and `release-trigger` cases. The `release` case likely needs a scaffold with an Expo `app.config.ts`. Add a `shared/evals/scaffold-expo-app.sh` and vendor it as the existing scaffold is vendored.
8. **Version.** `stack-mobile` 1.0.0 with a migration note (new guards may now ask before commands that ran silently). README status: Stable.

Acceptance: `npm run check` green; the `stack-mobile` eval suite passes; the setup test shows the guards written; `shell-guard` asks on `eas submit` (add a case to core's command-rule tests with the stack's guard list).

Not verified in this repo, and the PR must say so: a real Maestro run and a real EAS release. Ask the owner to try both on a real app before tagging 1.0 as stable. If they cannot, ship 0.2.0 and leave 1.0 for after that trial.

## 5. PR 2: turn-based games in React Native

**Goal.** Chess and card games are correct, fair, fast and accessible, and the same foundation scales to bigger games later.

**ADR-0018:** "Turn-based game support in stack-mobile and stack-node". Records: a pure, deterministic engine shared by client and server; server-authoritative multiplayer; no separate game plugin until a project needs a game engine (Unity's official plugin is the recommendation then).

Work:
1. **Rule file `plugins/stack-mobile/rules/game.md`**, as a new profile `game` in `stack.json`.
   - Detect it from dependencies that signal a game (e.g. `chess.js`, `@shopify/react-native-skia`, `boardgame.io`) **or** from files (`**/game/**/engine*.ts`, `**/engine/**/*.ts`). Setup's existing `--profiles` flag lets a project opt in by hand. Document `/stack-mobile:setup --profiles game`.
   - Content:
     - **Engine:** game logic lives in a pure TypeScript module: `(state, move) -> state`, plus `legalMoves(state)`, `isTerminal(state)`, `score(state)`. No React, no network, no clocks, no `Math.random`. State is serializable JSON.
     - **Randomness:** a seeded PRNG passed in, never global (shuffles, dealing). The same seed and moves always reproduce the same game. Store the seed with the game.
     - **UI:** the UI renders state and sends moves; it never decides legality itself. Optimistic moves roll back if the server rejects them.
     - **Performance:** gestures and animations use `react-native-gesture-handler` and `react-native-reanimated` (UI thread). Memoize per cell or card so a move re-renders only what changed. Use `@shopify/react-native-skia` when a board has many animated pieces. The budget is 60 fps on a mid-range Android device.
     - **Feel:** haptics (`expo-haptics`) and sound (`expo-audio`), each with a setting to turn it off. Honour "reduce motion" (`AccessibilityInfo.isReduceMotionEnabled`) by shortening or removing animations. Give feedback on every touch within 100 ms.
     - **Accessibility:** every cell or card has an accessibility label ("e4, white knight", "red 7"). Moves are possible without drag and drop (tap source, tap target). Colour is never the only signal (card colours also carry a symbol). Contrast follows the design tokens.
     - **Store and law:** no loot boxes or paid randomness without checking store and local gambling rules; age rating; in-app purchases through the store; chat needs moderation and reporting; children's data goes through the governance plugin (consent, retention).
     - **Licences:** check engine and asset licences. GPL code (e.g. Stockfish) cannot ship inside a closed-source store app. Run such engines on the server or use a permissive alternative.
2. **Rule file `plugins/stack-node/rules/game-server.md`** (profile `game-server`, detected from `ws`, `socket.io`, `@fastify/websocket` together with a shared engine package, or opted in with `--profiles`).
   - The server is authoritative: it validates every move with the same engine package the client uses (a workspace package, e.g. `packages/game-engine`).
   - **Hidden information:** the server sends each player a view of the state filtered for them. Opponents' hands and the deck order never leave the server.
   - Every move carries the game id, player id from the token (never from the payload) and a sequence number. Duplicates are ignored, so replays are idempotent; out-of-order moves are rejected.
   - Turn timers and disconnects are handled on the server. Reconnect sends the full filtered state.
   - Rate limits on moves and chat. Audit log for game results if anything of value depends on them.
3. **Skill `game-engine`** (model-invocable, in `stack-mobile`; keep the description short for the budget): "add the rules for Uno", "satranç motorunu yaz", "implement the game logic for <game>".
   - Scaffold `packages/game-engine` (or `src/game/engine/` in a single app) with the pure API above and a seeded PRNG.
   - Write **property tests** with `fast-check` (added as a dev dependency through the stack's dependency rules): invariants such as "card count is conserved", "no illegal move is ever accepted", "the game always terminates".
   - Write **replay tests**: recorded games as JSON (seed and moves) that must reproduce the same final state.
   - `references/engine-patterns.md`: state shape, move validation, undo, and turn order for 2–N players.
4. **E2E:** document in `e2e-flow` how to play a full game deterministically: a debug-only deep link or launch argument sets the seed. It must never be reachable in production builds.
5. **Design plugin:** add a short "Motion and touch feedback" section to `plugins/design/rules/ui.md` (reduce motion, feedback latency, haptics as an option). This applies to every app, not only games. Bump `design` patch, and translate its README if you touch it.
6. **Evals:** add a `game-engine-trigger` case (Turkish prompt), and extend the `stack-mobile` off-topic case if needed.
7. **Versions:** `stack-mobile` minor, `stack-node` minor, `design` patch.

Acceptance: `npm run check` green; setup tests show that the `game` and `game-server` profiles are detected and can be opted into with `--profiles`; the eval suite passes.

## 6. PR 3: backend and database safety

**Goal.** Claude can explore real data safely, never changes production data by accident, and backend and mobile cannot drift apart.

**ADR-0019:** "Read-only database access for agents and API contracts".

Work:
1. **Skill `db-explore`** in `data-sql` (model-invocable): "why is this query slow on real data", "tablodaki verilere bak", "how many users have no orders".
   - Connect only through a read-only role. Expect a `DATABASE_URL_READONLY` environment variable (name it in `.claude/ideal-agentic-env.json`, `dataSql.readonlyUrlEnv`). If it is missing, give the SQL to create a read-only role (PostgreSQL: `CREATE ROLE ... NOLOGIN`, `GRANT SELECT`, `default_transaction_read_only = on`; give MySQL and SQL Server equivalents in `references/`) and stop.
   - Prefer a branch or a staging copy (Neon or Supabase branches, or a restored snapshot) over production. The "Trusted environment" section of the project's `CLAUDE.md` says which databases count as production.
   - Never print personal data columns in full: aggregate, count or mask (link to governance's data inventory).
2. **Guarded commands** in `data-sql/stack.json` `config.guardedCommands`:
   - `ask`: `psql`, `mysql`, `sqlcmd` or `pgcli` invocations whose `-c`, `-e`, `-Q` or `-f` argument contains `DROP|TRUNCATE|ALTER|DELETE|UPDATE|INSERT|GRANT|REVOKE`. Keep the regex readable and test it against false positives in a `SELECT`;
   - `ask`: `prisma migrate deploy`, `prisma migrate reset`, `prisma db push`, `drizzle-kit push`, `dotnet ef database update`, `flyway migrate|clean|repair`, `liquibase update|drop-all`;
   - `deny`: `flyway clean` and `prisma migrate reset` when the command line names a URL or environment containing `prod`. Decide in the ADR whether `deny` is too strong; `ask` is the default.
   - Check whether core's `command-rules.mjs` already blocks some of these. Do not duplicate.
3. **API contracts between backend and mobile** (rule plus verify, no new skill):
   - New rule `plugins/stack-node/rules/api-contract.md`: the OpenAPI document is the contract. It is generated from the route schemas (Fastify JSON schema, NestJS swagger) or written first; the mobile client is generated from it (e.g. `openapi-typescript`), never hand-written.
   - Verify entry `contract` in `stack-node` (`verify.full`, only if a `contract:check` script exists): the generated OpenAPI is up to date, and breaking changes are flagged (recommended `oasdiff breaking`). Document how a mobile app in the same repo consumes it.
4. **Docs:** translate `plugins/data-sql/README.md` and `plugins/stack-node/README.md` to English while documenting the above.
5. **Evals:** `db-explore-trigger`. It likely needs the shared service scaffold with a Prisma or SQL schema.
6. **Versions:** `data-sql` minor, `stack-node` minor (or patch if PR 2 already bumped the minor and nothing else changes).

Acceptance: `npm run check` green; core command-rule tests prove the new guards ask on a destructive `psql -c` and stay silent on a `SELECT`.

## 7. PR 4: product owners

**Goal.** Product owners can turn an idea into ready work, define what to measure without leaking personal data, and get routine reports without asking.

**ADR-0020:** "Product skills: spec, tracking plan, routines".

Work:
1. **Skill `spec`** in `work-github` (model-invocable): "write a spec for offline mode", "bu özellik için PRD yaz", "break this idea into issues".
   - Output: a short spec (problem, users, the outcome and how it is measured, scope, out of scope, risks, open questions) in `docs/specs/<slug>.md`, then a breakdown into work items using the existing schema (`skills/write-issue/references/work-item.md`). Each item gets testable acceptance criteria and the compliance impact field.
   - It asks before creating any issue, as `write-issue` does today. It reuses `write-issue`'s script for PBIs.
   - Keep it lean. Do not copy community PM skills; several are licensed CC BY-NC-SA.
2. **Skill `tracking-plan`** in `governance` (model-invocable; it is a data protection concern): "what events should we track", "analitik event planı çıkar", "add analytics to the onboarding".
   - Output: `docs/analytics/tracking-plan.md`, with one row per event: name (`object_action`, e.g. `game_finished`), when it fires, its properties with types, and whether any property is personal data.
   - Rules: no personal data in event properties by default (use a pseudonymous id); any personal property needs a purpose, a legal basis and a retention period, and is added to the data inventory (`governance:data-inventory`); consent before tracking where the law requires it.
   - Note that PostHog's official plugin can manage flags and experiments. It is optional and only recommended.
3. **Routine templates** (docs, plus optional files the `work-github` setup can write with `--routines`):
   - weekly backlog digest (uses `triage`): open, ready, blocked, oldest items;
   - release notes draft from merged PRs since the last tag;
   - stale feature-flag and TODO sweep, which opens one issue and never edits code unattended.
   - Each routine is a prompt plus the `permissions.allow` entries it needs (`Skill(work-github:triage)` etc., per 2.1.325). Document creating them with `/schedule` (cloud, cron or one-time). Write nothing to production and push nothing: a routine only reads and opens issues, after the owner allowed that once.
4. **Evals:** `spec-trigger`, `tracking-plan-trigger`.
5. **Versions:** `work-github` minor, `governance` minor. Check the governance always-on budget.

Acceptance: `npm run check` green; both eval suites pass; `docs/GETTING-STARTED.md` gains a short "For product owners" section.

## 8. PR 5: platform update (needs a Claude Code floor bump)

**Goal.** Close the gap where a skill's inline shell commands bypass `shell-guard`, and let plugins declare soft dependencies.

**ADR-0021:** "Raise the Claude Code floor to 2.1.332: PreSkillShellCommand and optionalDependencies". It supersedes the floor in ADR-0014.

Work:
1. Raise `ENGINES_FLOOR` in `scripts/validate.mjs` to `2.1.332`, the CI pin in `.github/workflows/validate.yml` (and `evals.yml`) to the newest released version with a full SHA where applicable, and every `plugin.json` `engines` to `>=2.1.332`.
2. **core:** add a `PreSkillShellCommand` hook that runs the same command rules as `shell-guard` (`plugins/core/hooks/lib/command-rules.mjs`) on a skill's inline shell commands. **Fail closed** (`onFailure: "block"`). Read the hook's input and output schema from the official hooks docs first; do not guess field names. Add tests for the block and allow paths.
3. **`optionalDependencies`:** *As built: not adopted; the docs do not describe the key's schema yet (ADR-0021).* Use them only where a plugin genuinely improves with another (e.g. `stack-mobile` with `design`, `stack-node` with `data-sql`). Validate the field in `scripts/validate.mjs` (names exist in the catalog; never `core`, which stays a hard dependency).
4. Bump every plugin (patch for the engines change; core minor for the hook). Each CHANGELOG gets a migration note: "Requires Claude Code 2.1.332 or newer. Update Claude Code, then run `/core:update`."
5. Update README, `docs/GETTING-STARTED.md` (requirement line) and `docs/PLAN.md` §8 with a new section for this whole plan.

Acceptance: `npm run check` green; `claude plugin validate . --strict` green in CI; the core hook tests pass.

Tell the owner before merging: users on Claude Code below 2.1.332 stop receiving plugin updates until they update. The owner should announce it.

## 9. Progress

- [x] PR 1: stack-mobile 1.0 (or 0.2.0 if not trialled on a real app). Shipped as 0.2.0 in #7; 1.0 waits for a real-app trial of `e2e-flow` and `release`.
- [x] PR 2: turn-based games. Shipped in #8 (stack-mobile 0.3.0, stack-node 1.1.0, design 1.0.2). The owner chose server-authoritative multiplayer from day one (§11 question 3, ADR-0018).
- [x] PR 3: backend and database safety. Shipped in #14 (core 1.4.0, data-sql 1.1.0, stack-node 1.3.0). The owner chose `ask` plus a typed confirmation phrase for production targets (§11 question 4, ADR-0019).
- [x] PR 4: product owners. Shipped in #16 (work-github 1.2.0, governance 1.1.0); the routine pattern is in ADR-0020.
- [x] PR 5: platform floor 2.1.332. Shipped in #18 (core 1.5.0 `skill-shell-guard`; every plugin `>=2.1.332`; `optionalDependencies` not adopted, ADR-0021). The owner chose to raise the floor now (§11 question 6).

## 10. Explicitly out of scope

- A separate game plugin or a game engine stack (Unity, Godot). Revisit when a project uses one; Unity's official plugin is then the recommendation.
- Writing or vendoring any MCP server, including Maestro's, Expo's, PostHog's and the database vendors'.
- Code Mode and agent teams (experimental), and skills from MCP servers (beta).
- Native iOS (Swift) and Android (Kotlin) profiles in `stack-mobile`, until a project asks.
- Native mobile builds in this repository's CI (minutes budget, ADR-0005).

## 11. Open questions for the owner (ask before the PR they affect)

1. PR 1: can someone run Maestro and an EAS preview build on a real app before 1.0? If not, ship 0.2.0.
2. PR 1: is the Expo MCP's paid-plan requirement acceptable to mention, or should the note leave the MCP out?
3. PR 2: is multiplayer server-authoritative from day one, or local and hot-seat first? The rules support both; the server rule matters only for online play.
4. PR 3: should destructive SQL against a production-looking URL be `deny` or `ask`? **Answered 2026-12-02:** `ask`, but one click is not enough: the command is blocked with a danger notice and runs only after the user types a confirmation phrase with a one-time code (decision `confirm`, ADR-0019).
5. PR 4: which analytics tool do the teams use? This affects only the optional recommendation, not the tracking-plan skill.
6. PR 5: when may the floor move to 2.1.332? It needs an announcement to users. **Answered 2026-12-02:** now (ADR-0021).
