# ideal-agentic-env

A **Claude Code plugin marketplace** that turns any project into a production-grade agentic engineering environment. With these plugins, Claude follows the project's stack rules, safety guardrails and compliance checks, and works plan → implement → verify → pull request.

- **Rules that load when they matter:** editing Java loads the Java and Spring rules, editing a migration loads the SQL rules.
- **Guardrails as hooks, not hopes:** pushes to `main`, edits to merged migrations, secrets in files and destructive commands are blocked deterministically.
- **One verify command** for Claude, people and CI: `node scripts/verify.mjs --fast | --full`.
- **Compliance built in:** secret, SAST, dependency and license scanning, a personal-data inventory gate (KVKK/GDPR) and a change-control audit, as GitHub Actions.

## Quick start

Needs Claude Code 2.1.332 or newer (`claude --version`), Node.js 20 or newer and git.

**1. Add the marketplace and install core** (once per machine):

```bash
claude plugin marketplace add Nunoguz/ideal-agentic-env
```

```bash
claude plugin install core@ideal-agentic-env
```

**2. Open your project in Claude Code** and run:

```text
/core:init
```

It detects the stack and shows a checklist of plugins. Tick the ones you want; it installs them, sets everything up and runs the first check.

**3. Restart Claude Code.** Done.

Joining a project someone already set up? Claude Code does not install the project's plugins for you. Run this once per machine, open the clone in Claude Code, run `/core:update` and restart:

```bash
claude plugin install core --marketplace Nunoguz/ideal-agentic-env
```

Step-by-step guide and troubleshooting: [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).

## Plugins

| Plugin | What it does | Status |
| --- | --- | --- |
| [`core`](plugins/core/README.md) | Constitution, safety hooks, plan/implement/verify workflow, one-step setup | Stable, always installed |
| [`governance`](plugins/governance/README.md) | KVKK/GDPR data inventory, privacy notice and consent, threat model, audit logging, SOC 2 / ISO 27001 evidence, security CI | Stable, always installed |
| [`work-github`](plugins/work-github/README.md) | Work items as GitHub Issues or local PBI files, through to the pull request and the release | Stable, always installed |
| [`stack-web`](plugins/stack-web/README.md) | React, Next.js, Vue, Nuxt | Stable |
| [`stack-node`](plugins/stack-node/README.md) | Node, Fastify, NestJS | Stable |
| [`stack-dotnet`](plugins/stack-dotnet/README.md) | .NET, ASP.NET Core | Stable |
| [`stack-java-spring`](plugins/stack-java-spring/README.md) | Java, Spring Boot, Spring Modulith (Maven; Gradle experimental) | Stable |
| [`data-sql`](plugins/data-sql/README.md) | Schema design, safe migrations (SQL, EF Core, Flyway), synthetic seed data, slow queries, indexing, row-level security | Stable |
| [`design`](plugins/design/README.md) | Per-project design language, tokens, component inventory, forms, tables, charts and e-mail, accessibility, visual checks | Stable |
| [`devops-selfhosted`](plugins/devops-selfhosted/README.md) | Dockerfile, Compose, container scanning, image publishing, server setup, monitoring with tested alerts, backups, deploy (Kubernetes experimental) | Stable |
| [`stack-mobile`](plugins/stack-mobile/README.md) | React Native, Expo (EAS releases and games experimental) | Stable |
| [`growth`](plugins/growth/README.md) | Being found and kept: SEO and AI-search checks in CI, keyword maps, content briefs, site moves, launch plans, honest growth loops, A/B experiments (store listings and deep links experimental) | Stable |
| [`creative`](plugins/creative/README.md) | Art-directed experiences on top of design: creative direction, motion language, scroll storytelling, WebGL and 2.5D for React and Vue, an expressive layer for React Native | Stable |
| [`ai-features`](plugins/ai-features/README.md) | Features of your product that call a language model: limits and budgets for every call, prompt injection, output validation, tool approval, personal data, and evals with recorded answers, checked in CI for any provider | Experimental |
| [`appsec`](plugins/appsec/README.md) | Application security you can prove: headers and cookie flags checked on the running app in CI, a content security policy that fits the framework, OWASP ASVS with evidence, abuse tests, a check of the built mobile app, SECURITY.md and security.txt | Experimental |
| [`game`](plugins/game/README.md) | Real-time 2D, 2.5D and 3D games for the browser, and in a mobile app, with Phaser or Three.js: a one-page design, isometric maps, 3D levels with physics, a simulation that repeats exactly, touch, keyboard and gamepad, saves with versions, and a check that plays the built game | Experimental |
| [`ui-audit`](plugins/ui-audit/README.md) | Whole-app UI and UX audit with evidence: layout, touch, type, contrast, content and accessibility rules on every screen, findings diffed against a baseline, an on-demand AI review, a do / later / won't decision report and a phased fix plan with work items, writes always blocked (web, mobile web, Android and iOS; real Safari and Chrome, WebViews and the AI review experimental) | Stable |

Stable plugins follow semantic versioning: a breaking change comes only in a major version with a migration note ([ADR-0012](docs/adr/0012-v1-versioning-promise.md)). Experimental plugins may change without notice.

## Everyday use

| To | Run |
| --- | --- |
| Pick up a work item | `/work-github:take-issue 42` |
| Plan it | `/core:plan` |
| Implement the plan | `/core:implement docs/plans/<file>` |
| Find the cause of a bug | `/core:debug` |
| Check before a PR | `/core:pre-pr` |
| Open the PR | `/work-github:pr` |
| Release a version | `/work-github:release` |
| Set coverage, duplication and complexity limits for changed code | `/core:quality` |
| Check that a project is ready for production | `/core:go-live` |
| Add or remove plugins | `/core:plugins` |
| Update everything | `/core:update` |

Plain language works too: "take issue 42", "plan this", "open the PR".

**Updating:** run `/core:update` in the project. It updates every plugin the project uses, refreshes the files their setups manage and runs the checks; restart Claude Code afterwards. One person commits the refreshed files in a PR, and everyone else gets them with `git pull`.

## Development

Node 20 or newer, no dependencies.

```bash
npm run check
```

- `npm run validate` checks the marketplace and every plugin against the repository rules.
- `npm test` runs the tests of the validator, hooks and setup scripts.
- `npm run evals` runs every plugin's eval suite (`plugins/<name>/evals/`) with `claude plugin eval`: does each skill trigger for the requests it is meant for, and stay out of the way otherwise. It makes real model calls on your account; `--plugins`, `--cases` (only new or changed cases, for example `--cases creative/experience-verify-trigger,creative/off-topic`), `--runs` and `--max-cost-usd` limit it. The `evals` workflow runs the same on demand with the `ANTHROPIC_API_KEY` secret. `-- --suite output --plugins <one>` grades results instead of triggers, at several times the cost ([ADR-0015](docs/adr/0015-plugin-evals.md)).

CI also runs `claude plugin validate . --strict` and dogfoods governance's `security`, `compliance` and `change-audit` workflows. Code that several plugins ship lives in `shared/`: edit it there, then run `npm run sync`. Contribution rules are in [CLAUDE.md](CLAUDE.md); decisions are recorded in [docs/adr/](docs/adr/). Behaviour only a real session can show (typed confirmation, the config guard, compaction and others) is checked by hand with [docs/LIVE-CHECKS.md](docs/LIVE-CHECKS.md) after each Claude Code floor change.

## License

[MIT](LICENSE)
