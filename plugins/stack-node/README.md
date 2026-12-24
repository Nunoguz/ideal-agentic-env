# stack-node

> **Status:** Stable, 1.13.0.

The stack plugin for Node.js and TypeScript backends: Node, Fastify and NestJS.

## What it does

- **Path-scoped rules:** `/stack-node:setup` writes rules for the backend packages it detects into `.claude/rules/stack-node/`. Each rule file loads only when Claude touches files of that package. Frontend packages (React, Next, Vue…) never get the Node rules.
  - `node.md`: strict TypeScript, zod validation at the boundary, no floating promises, parameterized SQL, timeouts, logs without personal data, and bugs that fail silently.
  - `fastify.md` / `nest.md`: framework patterns (schemas, auth, error mapping, health, graceful shutdown).
  - `game-server.md` (profile `game-server`): authoritative servers for turn-based games. Every move is validated with the engine package the client uses, each player gets only their filtered view, the player id comes from the authenticated connection, duplicate sequence numbers are ignored and out-of-order ones rejected, timers and reconnects run on the server, moves and chat are rate-limited, and results worth something are audit-logged ([ADR-0018](../../docs/adr/0018-turn-based-games.md)). Setup detects it in a package that uses `ws`, `socket.io`, `@fastify/websocket` or `@nestjs/websockets` in a repository with a shared game engine (`packages/game-engine/`, `src/game/engine/`). Opt in by hand with `/stack-node:setup --profiles game-server`. stack-mobile's `game.md` and `game-engine` skill cover the engine and the app.
  - `api-contract.md`: the OpenAPI document as the contract with the mobile and web clients, generated and checked, with generated clients and versioned breaking changes. The `api contract` verify step enforces it (below). A `contract:check` script of your own also becomes a verify step.
  - `billing.md` (profile `billing`): server-side subscriptions and payments. One entitlement state per user, signed and idempotent webhooks that never trust arrival order, server-side receipt validation, prices from configuration, an audit log without card data ([ADR-0022](../../docs/adr/0022-growth-plugin.md)). Detected from `stripe`, `@paddle/paddle-node-sdk` or `@lemonsqueezy/lemonsqueezy.js`; a RevenueCat backend opts in with `/stack-node:setup --profiles billing`. The `growth` plugin's `growth-ux.md` rule covers the paywall and cancellation screens.
- **Install protection:** `.github/scripts/install-guard.mjs` runs in `verify --fast`. It checks that the package manager
  refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources (npm 11.17+, pnpm, Yarn 4).
  Setup offers `--init`, which writes the settings; until then the step only reports.
- **API contract:** `.github/scripts/contract-check.mjs` runs in `verify --full`. It compares the committed OpenAPI
  document (JSON, 3.x; `openapi.json`, or the globs in `apiContract.documents`) with the base branch and fails on a
  change that breaks existing clients. New answers a client may not know (an enum value) are notes. It needs no other
  tool. With `apiContract.generate` it also checks that the committed copy is up to date; an intended break is accepted
  by id, with a reason, in `apiContract.accept`.
- **Formatter:** when the project has `prettier` or `@biomejs/biome`, it is registered with core's `format-dispatch` hook.
- **Verify:** the `typecheck`, `lint`, `test:unit`, `test` and `build` scripts of the root `package.json` become `scripts/verify.mjs` steps.
- **Dependabot:** the `npm` ecosystem is added with a 14-day cooldown. Lockfiles are already scanned by governance's OSV-Scanner.
- **LSP:** `typescript-language-server` (setup prints the install command when it is missing).

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/stack-node:setup` | Applies the contract (`stack.json`) to the project, add-only. |
| `scaffold` | `/stack-node:scaffold` | Creates a new Fastify (or NestJS) service. |
| `upgrade-deps` | `/stack-node:upgrade-deps` | Upgrades dependencies with the 14-day cooldown, one major at a time. |
| `test` | Automatic | Unit, route and integration tests against a real database. |
| `api-endpoint` | Automatic | Adds or changes an endpoint with schemas, authorization, pagination and tests. |
| `service-feature` | Automatic | Builds sign-in and accounts (sessions, tokens, OAuth, reset, passkeys), webhooks, idempotency, file uploads, background jobs with an outbox, cache, transactional e-mail and live updates, with reviewed code and tests for attacks and failures. |
| `load-test` | Automatic | Measures how much traffic the service carries, with k6: a scenario, thresholds, and a runner that refuses every target except this machine and listed staging hosts. |

`setup`, `scaffold` and `upgrade-deps` run only when called by hand, so their descriptions cost no context in every session.

## Install

Run `/core:init` and `/governance:setup` first.

```bash
claude plugin install stack-node@ideal-agentic-env --scope project
```

Then run `/stack-node:setup` in Claude Code. After a plugin update, `/stack-node:setup --refresh` updates the managed rule files. Project-specific rules live in other files under `.claude/rules/`; setup never touches them.

## What it does not cover

- **Bun and Yarn 1:** `install-guard.mjs` does not know Bun's settings (untested), and Yarn 1 has none. A young version that is
  already in the lockfile installs too: `npm ci` does not check its age.
- **Message brokers** (Kafka, RabbitMQ) and code for a WebSocket service; the live updates use server-sent events.
- **API contracts that are not OpenAPI 3.x JSON** (GraphQL, gRPC).
- **Migrations and queries** are in `data-sql`.
