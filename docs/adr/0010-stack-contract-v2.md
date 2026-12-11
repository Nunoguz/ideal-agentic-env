# ADR-0010: Stack contract v2: non-npm manifests and CI contributions

- **Status:** Accepted
- **Date:** 2026-11-23
- **Extends:** [ADR-0006](0006-stack-contract.md)

## Context

[ADR-0006](0006-stack-contract.md) defined adding a stack as "writing a contract, not code". The four phase 3 plugins
were all npm-based, and the shared code was written for that:

- detection read only `package.json`;
- verify steps were tied to scripts in the root `package.json`;
- lockfile notes were about npm.

Phase 4 brings `stack-dotnet`. In .NET the manifest is `*.csproj`, the lockfile `packages.lock.json`, and the build
command wants a solution file. As it stood, the contract could not describe .NET.

The second gap was CI. For `verify --full` to go green in CI, three things were added to the sample app's `ci.yml` by
hand:

- a Postgres service container,
- Playwright browser installation,
- uploading the ui-verify screenshots as an artifact.

Stack plugins had no way to contribute to `ci.yml`. `ci.yml` belongs to the project, which adds its own jobs; so it
cannot become a fully managed file ([ADR-0008](0008-managed-files-and-refresh.md)).

## Decision

### 1. Manifests

`shared/stack-lib.mjs` reads two kinds of manifest:

- `package.json` (`ecosystem: "npm"`),
- `*.csproj` and `*.fsproj` (`ecosystem: "dotnet"`). Dependencies come from `PackageReference Include/Update`, the
  `sdk` from `<Project Sdk="…">` or `<Sdk Name="…"/>`.

The contract and each profile take an `ecosystem` field (default `npm`). A profile with `scope: "package"` is evaluated
for every manifest of its ecosystem. Python and Gradle join the same interface in phase 5.

### 2. New conditions

`sdk: [..]`, `fileContains: {file: text}` and `notFileContains`. So, for example, CSharpier is chosen as the formatter
when `.config/dotnet-tools.json` declares it, `dotnet format whitespace` otherwise. Two formatters never run on the
same file.

### 3. A verify placeholder

`{solution}` in `run` is replaced with the solution file at the repository root: `.slnx` first (the .NET 10 default),
then `.sln`. With no solution at the root the step is not added, and setup says so in a note.

### 4. CI contributions

The verify job in core's `ci.yml` template has three regions:

| Region | Where | What goes there |
| --- | --- | --- |
| `services` | before the job's `steps:` line | Job services such as databases |
| `steps` | before the `verify --full` step | Toolchain and browser installation |
| `after` | after the `verify --full` step | Artifact uploads |

- **Region markers:** a region sits between `# >>> ideal-agentic-env:<region>` and
  `# <<< ideal-agentic-env:<region>`. Each plugin's block starts with a `# --- <plugin> <version>` line.
- **Fragments:** plugins list `ci/*.yml` fragments with their conditions under `stack.json` → `ci.<region>`. The
  `{{DIR}}` placeholder becomes the directory of the first package that meets the condition.
- **Writing rule:** setup writes only its own block. A changed block is renewed only by `--refresh`. Everything
  outside the regions belongs to the project.
- **No duplicates:** an action the project already uses, a command it already runs or a service it already defines is
  not added; setup writes a note instead.
- **Older projects:** setup adds the regions itself to a `ci.yml` installed before core 0.4.0. But if the job has a
  `services:` outside the markers, it does not open a second `services:` key (invalid YAML); it says in a note what to
  do.

### 5. The Law layer

`npm run validate` checks that:

- actions in `ci/*.yml` fragments are pinned to a commit SHA; `scripts/pins.mjs` checks the pins match;
- container images in fragments are pinned to a `@sha256:` digest;
- `ecosystem` values and the shape of `ci` are valid.

## Consequences

**Positive**

- .NET is added with a contract file, and the remaining ecosystems have one interface.
- The parts a stack needs to go green in CI come with the plugin and are updated by `--refresh`. The manual extension
  of the sample app is no longer needed.
- The project can edit the rest of `ci.yml` freely.

**Negative and risks**

- `ci.yml` is written line by line, without a YAML parser. If the markers are broken by hand, setup writes no block and
  leaves a note. So the tests also check indentation and that a second run changes nothing (idempotency).
- The connection string is project-specific, so setup does not write it; it says how to set it in a note. CI going
  green depends on that step.
- `{{DIR}}` takes only the first matching package. A monorepo that installs the same browser in two packages must
  extend the setup by hand.

## Alternatives considered

- **Making `ci.yml` a fully managed file:** the project's own jobs would be lost on refresh.
- **A reusable workflow per stack:** service containers must be defined in the calling job, and `verify --full` must run
  in one job. Separate workflows add minutes and complexity.
- **Keeping fragments as JSON inside `stack.json`:** pin checks and readability would suffer. `ci/*.yml` files have the
  same format as workflows.

## Links

- [ADR-0006](0006-stack-contract.md), [ADR-0008](0008-managed-files-and-refresh.md), `shared/stack-lib.mjs`,
  `scripts/stack-lib.test.mjs`, `plugins/core/skills/init/templates/.github/workflows/ci.yml.tmpl`
