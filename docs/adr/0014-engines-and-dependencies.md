# ADR-0014: Minimum Claude Code version, core as a dependency, and the config guard

- **Status:** Accepted
- **Date:** 2026-11-30
- **Amends:** [ADR-0002](0002-cok-platformlu-hook-tasarimi.md) (fail policy), [ADR-0013](0013-one-step-onboarding.md) (installation)

## Context

Claude Code now provides, in the plugin manifest and in hook events, three things this marketplace did by convention or not at all:

1. **The safety hooks' fail policy depends on the Claude Code version.** core's guards declare `"onFailure": "block"`, which Claude Code honors from 2.1.295 on. On an older version the field is ignored, so a guard that cannot start lets the action through. Nothing told a teammate that their Claude Code was too old.
2. **core is a precondition only in prose.** Every other plugin needs core's project config, constitution and guards, but only `/core:init` (`bootstrap.mjs`) made sure core was installed. A teammate who ran `/plugin install stack-web@ideal-agentic-env` by hand got a stack plugin without core.
3. **A session could switch the guards off.** Constitution law 12 says never disable a check or hook to get unblocked, and edit-guard asks before Claude writes `.claude/`. But a settings change made any other way (a shell command, `/plugin disable`, the `/hooks` menu) took effect at once, and the audit trail did not record it.

## Decision

1. **Every plugin states `"engines": { "claude-code": ">=2.1.323" }`.** 2.1.323 is the first version that enforces `engines`, and it already has `onFailure` (2.1.295). A version below 2.1.323 ignores the field: we cannot protect it, and the getting-started guide names the minimum. `scripts/validate.mjs` requires the field as `>=X.Y.Z`, rejects a floor below 2.1.323, and rejects a floor newer than the Claude Code that CI runs `claude plugin validate` with (`.github/workflows/validate.yml`).
2. **Every plugin except core lists `"dependencies": ["core"]`.** Installing any plugin then installs core too, and Claude Code refuses to disable core while a dependent plugin is enabled. Tested with Claude Code 2.1.326 in an isolated config:
   - a project-scope install of a stack plugin with nothing else installed also installed core at project scope;
   - with core already installed for the user (the ADR-0013 flow), the project-scope install recorded core at project scope as well, from the same cache entry. This matches the project's `.claude/settings.json`, which already enables core;
   - uninstalling the dependent left core installed and only suggested `claude plugin prune`.

   `validate.mjs` requires the dependency whenever the catalog contains `core`.
3. **New safety hook `config-guard` (ConfigChange, fail closed).** In a set-up project it blocks, for the running session, a settings change that sets `disableAllHooks` (user, project or local settings) or sets `core@ideal-agentic-env` to `false` in project or local settings. User-scope `enabledPlugins` is not blocked, because the project's own settings override it. Managed policy changes cannot be blocked by any hook. Claude Code shows no message for a blocked change, so every configuration change is written to the audit trail, with `blocked` and the reason when it was blocked. The change applies when a new session starts. This is deliberate: the guard stops an agent from switching off its own guardrails mid-task. It does not stop a person from changing their setup.
4. **The audit trail also records** auto mode denials (`PermissionDenied`, with the classifier's rule label) and the end of each session (`SessionEnd`). It stays content-free.
5. **`compact-context` (PreCompact, fail open)** gives instructions to the compaction summary: keep the active plan and its verified slices, failing checks, and each approval with the single action it covered. This replaces the deferred `progress-note` item from the plan. SessionStart already runs again after compaction (source `compact`) and injects the constitution again.

## Considered and not done

- **`PostToolBatch` for `format-dispatch`.** It would run the formatter once per batch of parallel edits instead of once per edit. It needs Claude Code 2.1.328, which would raise the floor for every teammate. The gain is small: formatters run per file, and per-edit formatting gives Claude the result of each edit at once. Revisit when the floor rises for another reason.
- **A version check inside the hooks.** Hooks cannot tell which Claude Code is running them. `engines` is the supported mechanism.

## Consequences

- A teammate on Claude Code 2.1.323 or newer but below a future floor gets a clear refusal at install, update or load instead of silently weaker guards.
- Raising the floor is a one-line change per plugin plus the CI pin. Raising it past what most teammates run is a breaking change (ADR-0012) and needs a migration note.
- A blocked configuration change is invisible in the UI. The core README documents the behavior, and the audit trail records it.
