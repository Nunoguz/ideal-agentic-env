# Changelog — stack-node

## 1.13.0

- **Install protection** (expansion plan A1): `.github/scripts/install-guard.mjs` checks in `verify --fast` that the package
  manager refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources. Its `--init` writes
  the settings for npm, pnpm and Yarn 4, and an exception needs a reason and an end date. This repository's CI proves the
  settings with the real package managers.
- Run `/stack-node:setup --refresh` to get the step and the updated npm rule. The step only reports until you run `--init`.
  Developers need npm 11.17 or newer: older versions ignore the settings.
- `.npmrc`, `.yarnrc.yml` and `pnpm-workspace.yaml` are now protected paths: Claude asks before it edits them.

## 1.12.0

- **New skill `load-test`** (coverage plan S7): a k6 scenario with thresholds and a runner that accepts only this machine, or a staging host that
  the project has listed and the user has confirmed for this run. This repository's CI runs it with a real k6.
- After `/stack-node:setup --refresh`, a direct `k6 run` asks first (core's shell-guard).

## 1.11.0

- **`service-feature` covers background jobs with an outbox, cache, transactional e-mail and live updates** (coverage plan S4). Each topic has a
  shared reference with decisions, rules and a test list, and one with this stack's code. `fixtures/node-next` tests it on PostgreSQL and Redis.

## 1.10.0

- **NestJS has a scaffold reference** (coverage plan S6): `nest-service.md` with the complete files of a NestJS 12 service on Fastify. Closed by
  default, zod schemas on every parameter, problem details for every failure, only documented fields in answers, a rate limit per client,
  graceful shutdown and a generated OpenAPI document. `fixtures/nest` compiles and tests the files over HTTP in CI.
- `nest.md`: how NestJS 12 validates, and two mistakes that give no error (a `schema` without the pipe, `import type` of an injected class). Run
  `/stack-node:setup --refresh` to get it.
- **Fix:** a NestJS package that also lists `fastify` no longer gets Fastify's own rules, which ask for hooks and plugins instead of guards and
  modules. In a project that already has both, delete `.claude/rules/stack-node/fastify.md`.

## 1.9.0

- **`service-feature`: the Fastify wiring is complete code now,** not a sketch: `requireSessions` (cookie, session hook,
  sign-in and sign-out), `receiveWebhook`, `answerOnce` for `Idempotency-Key`, `pgTransaction`, and the upload and download
  routes. The marketplace's new `node-next` fixture compiles all of it in strict mode and tests it over HTTP on PostgreSQL in
  CI, with 30 parallel requests per key.
- What the fixture settled:
  - `await app.register(cookie)` before the session hook is required; without the `await` the hook runs before the cookies
    are read.
  - `@fastify/multipart` does not report a file that it cut at its own limit when `request.file()` is streamed. The parser's
    limit now sits one byte above ours, so a cut file is always refused.
  - After a refusal the rest of the body has to be read. Without that a client that was still sending waited 72 seconds and
    then saw a broken connection instead of the 413.
- The fixture does not cover the OpenID Connect part, NestJS and the rate limits.

## 1.8.0

- **`service-feature`: file uploads.** A size limit while streaming, the type by content, random names, access checks and safe headers at download, metadata removal, scanning and presigned uploads. The code that stores a file and writes the download headers is tested; image processing, scanning and object storage are text only.

## 1.7.0

- **`service-feature`: webhooks and repeated requests.** Signatures over the raw body with a time limit and two secrets, one effect per event id or `Idempotency-Key` in one transaction, an outbox for effects outside the database, and sending to customer addresses without reaching the internal network. This repository's tests run the code. The table is tested with SQLite, so the behaviour under parallel requests is proven only for the .NET and Spring versions.

## 1.6.0

- **New skill `service-feature`,** first topic sign-in: sessions, cookies, cross-site requests, passwords, one-time links, OAuth and OpenID Connect, refresh token rotation, passkeys and second factors. It has a decision table, code for this stack and a list of attack tests the project keeps. The TypeScript in the reference is run by this repository's tests. The OpenID Connect and Fastify parts are not.

## 1.5.0

- **API contract check.** Setup installs `.github/scripts/contract-check.mjs` and the `api contract` step of `verify --full`. It compares the committed OpenAPI document (JSON, 3.x) with the base branch and fails on a change that breaks existing clients: removed operations, response fields and enum inputs, new required inputs, tighter limits, changed types, new sign-in demands. Until now the rule described this and no script did it.
  - `apiContract.generate` regenerates the document and fails when the committed copy was out of date.
  - `apiContract.accept` accepts one named break with a reason and an optional end date.
  - Without a document it says `NOTHING CHECKED` and passes. An existing `contract:check` script stays and runs too.
- After the update, run `/stack-node:setup` once: it adds the script and the step.

## 1.4.0

- Setup says when the project declares a Node.js version that no longer gets free security fixes, or stops getting them within 90 days (dates in `shared/support.mjs`, no network call). The note changes nothing and never fails CI. It reads `.nvmrc`, `.node-version` and Dockerfiles.
- The npm rule is right about TypeScript 7.1 again: it has a JS API now, but `typescript-eslint` and the language server do not support it, so the 6.0 pin stays.

## 1.3.4

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.3.3

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 1.3.2

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.3.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.3.0

- New rule `api-contract.md` for Node server packages ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)): the OpenAPI document is generated from the route schemas (or written first), committed, and checked; clients are generated from it, never hand-written; breaking changes are versioned; one error shape. Run `/stack-node:setup --refresh` to install it.
- Verify step `contract` in `verify.full` when the root `package.json` has a `contract:check` script (regenerate the document, fail on drift, compare with the base branch, for example with `oasdiff breaking`).

## 1.2.0

- New rule `billing.md` in a new profile `billing` ([ADR-0022](../../docs/adr/0022-growth-plugin.md)): one entitlement state per user as the single source of truth, webhook signatures verified on the raw body, events processed idempotently and never ordered by arrival (the current state is fetched from the provider), a queue with retries and a dead-letter path, server-side validation of receipts and purchase tokens, prices from configuration, an audit log without card data, refunds that move the entitlement, replay tests. Detected in a package that uses `stripe`, `@paddle/paddle-node-sdk` or `@lemonsqueezy/lemonsqueezy.js` (not in React Native or Expo apps); a RevenueCat backend opts in with `/stack-node:setup --profiles billing`.

## 1.1.0

- New rule `game-server.md` in a new profile `game-server` ([ADR-0018](../../docs/adr/0018-turn-based-games.md)): the server validates every move with the engine package the client uses, sends each player only their filtered view, takes the player id from the authenticated connection, ignores duplicate sequence numbers and rejects out-of-order ones, runs turn timers and reconnects on the server, rate-limits moves and chat, and keeps an audit log when results are worth something. It is detected in a package that uses `ws`, `socket.io`, `@fastify/websocket` or `@nestjs/websockets` in a repository with a shared game engine; opt in by hand with `/stack-node:setup --profiles game-server`.
- README translated to English.

Re-run `/stack-node:setup` in a game project to add the rule. Nothing changes for other projects.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.1.2 it brings only the items in this section.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.1.2

- `npm-dependencies.md`: a same-line security patch that fixes a red finding does not wait for the cooldown (ADR-0009 addendum).
- `npm-dependencies.md`: TypeScript 6 no longer loads `@types/*` packages by itself; `compilerOptions.types` is needed (found in the sample repository).
- A new `npm-dependencies.md` rule (`shared/rules/`): loads when `package.json` or `.npmrc` is edited. It covers the 14-day cooldown, the lockfile and npm 11's `allowScripts` behaviour. In npm 11.17 the field only warns; unreviewed install scripts still run. Packages are reviewed with `npm approve-scripts`/`deny-scripts`. If another npm plugin already installed the same rule, it is not installed twice.
- `setup`: the CI scripts it installs are now managed files ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)). `--refresh` updates them unless they were changed by hand; `--print <path>` shows the content to be written; `--adopt <path>` replaces an unmarked or hand-changed copy with the user's approval.
- `setup`: a rule file whose only change is the version in its mark is not counted as "outdated"; `--refresh` makes no needless change.
- The shared setup code moved to stack contract v2 ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)): `.csproj` manifests, `sdk`/`fileContains` conditions, the `{solution}` placeholder and `ci.yml` blocks.

## 0.1.1

- Setup no longer adds the same formatter again for files another plugin already formats; it adds only the extensions not yet covered. Before, with stack-node and stack-web installed together, prettier ran twice on `.ts` files (shared `stack-lib.mjs`).

## 0.1.0

- The first implementation of the stack contract ([ADR-0006](../../docs/adr/0006-stack-contract.md)).
- `stack.json`: the `node`, `fastify` and `nest` profiles are detected per package. Rules load only for backend packages' paths; frontend packages and the workspace root are excluded.
- Rules: `node.md`, `fastify.md`, `nest.md`.
- Formatter registration (prettier or biome), verify steps (`typecheck`, `lint`, `test:unit`, `test`, `build`), the `npm` Dependabot entry with a 14-day cooldown, the `typescript-language-server` LSP.
- Skills: `setup`, `scaffold` (with a Fastify reference service), `upgrade-deps` (with `npm-cooldown.mjs`), `test`, `api-endpoint`.

## 0.0.1

- Skeleton created (phase 0).
