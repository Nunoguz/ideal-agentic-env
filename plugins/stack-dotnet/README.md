# stack-dotnet

> **Status:** Stable, 1.x.

The stack plugin for .NET / C# backends: C# language and build discipline, ASP.NET Core and tests. EF Core migrations and
database rules are in `data-sql`.

## What it does

- **Rules (path-scoped):** `/stack-dotnet:setup` writes rules for the projects it detects under
  `.claude/rules/stack-dotnet/`.
  - `dotnet.md` (every C# file and project file): nullable on and warnings as errors, async discipline,
    `TimeProvider`, `decimal`, options validation at startup, structured logging, culture-sensitive string comparison
    (under `tr-TR`, `"FILE".ToLower()` is `"fıle"`).
  - `aspnetcore.md` (`Microsoft.NET.Sdk.Web` projects): thin handlers, validation at the boundary (.NET 10
    `AddValidation()`), ProblemDetails, authorization by default, rate limiting, CORS, forwarded headers, health
    checks, OpenTelemetry.
  - `testing.md` (test projects): `WebApplicationFactory` against a real database, no EF Core InMemory,
    `FakeTimeProvider`, synthetic data.
- **`Directory.Build.props`:** created when the repository has none. Nullable, warnings as errors,
  `latest-recommended` analyzers, `packages.lock.json` in every project, locked restore in CI. NuGet audit warns but does
  not break the build; governance's dependency gate decides what turns red
  ([ADR-0009](../../docs/adr/0009-dependency-gate-severity-policy.md)).
- **Formatter:** CSharpier when `.config/dotnet-tools.json` includes it, otherwise `dotnet format whitespace --folder`
  (~0.6 s per file).
- **API contract:** `.github/scripts/contract-check.mjs` runs in `verify --full`. It compares the committed OpenAPI
  document (JSON, 3.x; `openapi.json`, or the globs in `apiContract.documents`) with the base branch and fails on a
  change that breaks existing clients. New answers a client may not know (an enum value) are notes. It needs no other
  tool. With `apiContract.generate` it also checks that the committed copy is up to date; an intended break is accepted
  by id, with a reason, in `apiContract.accept`.
- **Verify:** `dotnet build` and `dotnet format --verify-no-changes` in `fast`, `dotnet test` in `full`. All run with the
  solution file at the root (`.slnx` first). Without a solution the steps are not added, and setup says so in a note.
- **CI:** a `setup-dotnet` step in `ci.yml` (from `global.json` when there is one, with the NuGet cache)
  ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)).
- **Dependabot:** the `nuget` ecosystem, 14-day cooldown.
- **LSP:** `csharp-ls`. Tried with .NET 10 in a real session (2.1.326): `documentSymbol` and `hover` work. The plugin
  does not install the binary; setup prints the install command when it is missing.

## Skills

| Skill | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/stack-dotnet:setup` | Applies the contract to the project, add-only. |
| `scaffold` | `/stack-dotnet:scaffold` | Creates and hardens a .NET 10 Web API + xUnit test project from the SDK templates. Its reference has a module boundary test for new and existing projects. |
| `upgrade-deps` | `/stack-dotnet:upgrade-deps` | Upgrades NuGet packages with a 14-day cooldown, majors one at a time (`nuget-cooldown.mjs`). |
| `test` | Automatically | xUnit unit tests and `WebApplicationFactory` integration tests. |
| `api-endpoint` | Automatically | Adds an endpoint with its DTOs, validation, authorization, ProblemDetails, audit log and tests. |
| `service-feature` | Automatically | Builds sign-in and accounts (sessions, tokens, OAuth, reset, passkeys), webhooks, idempotency, file uploads, background jobs with an outbox, cache, transactional e-mail and live updates, with reviewed code and tests for attacks and failures. |
| `load-test` | Automatically | Measures how much traffic the service carries, with k6: a scenario, thresholds, and a runner that refuses every target except this machine and listed staging hosts. |

## Installation

Run `/core:init` and `/governance:setup` first; `/data-sql:setup` too when there is EF Core or a database.

```bash
claude plugin install stack-dotnet@ideal-agentic-env --scope project
```

Then run `/stack-dotnet:setup` in the project.

## What it does not cover

- **Message brokers** (Kafka, RabbitMQ) and code for a WebSocket service; the live updates use server-sent events.
- **API contracts that are not OpenAPI 3.x JSON** (gRPC, GraphQL).
- **Desktop and mobile .NET** (WPF, WinForms, MAUI) and Blazor.
- **Migrations and queries** are in `data-sql`.
