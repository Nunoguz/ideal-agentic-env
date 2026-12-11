# ADR-0008: Managed files and `--refresh` for the CI files setup installs

- **Status:** Accepted
- **Date:** 2026-11-23
- **Extends:** [ADR-0006](0006-stack-contract.md) item 5 (managed rules)

## Context

Plugins' `setup` skills install CI scripts and workflows into the project:

- governance: `security.yml`, `compliance.yml`, `change-audit.yml`, `change-audit.mjs`, `compliance-gate.mjs`
- stack-web: `bundle-budget.mjs`
- data-sql: `migration-check.mjs`
- design: `token-lint.mjs`

Until now setup was add-only: it never wrote over an existing file. That is safe, but a fix in the plugin never reaches
an installed project. The sample app showed it concretely: governance 0.1.3 fixed the bug that made `change-audit`
open a false-positive `[change-control]` issue, yet the sample repository's `change-audit.mjs` is still the faulty
0.1.2 copy. The same goes for `migration-check.mjs` (the data-sql 0.1.1 fix).

Rule files already have a solution ([ADR-0006](0006-stack-contract.md) item 5): the file carries a
`Managed by <plugin>` mark and `--refresh` updates only marked files. But that also overwrites a manual change. A CI
script may carry a local fix in the project.

## Decision

1. **Managed paths:** the templates under `.github/scripts/` and `.github/workflows/`. Records (`docs/`),
   `dependabot.yml` (stack plugins append to it too) and issue templates belong to the project; setup never writes
   them.
2. **The mark:** the first line of a managed file (the second if there is a shebang) carries, in the file's comment
   syntax:
   `Managed by <plugin> <version> (ideal-agentic-env). … sha256:<16 hex>`
   The hash is the first 16 characters of the SHA-256 of the content without the mark line. Line endings are
   normalized, so a Windows checkout matches too.
   The version is the release that last changed the file's content. A later release that leaves the template
   unchanged does not rewrite the file, not even with `--refresh` (clarified on 2026-12-11, after the sample refresh of
   the [December follow-up plan](../plans/2026-12-next.md) showed governance workflows still marked 0.2.0).
3. **The `--refresh` rule:**

   | The file in the project | Default | `--refresh` |
   | --- | --- | --- |
   | Marked, hash matches, content current | skip (current) | skip |
   | Marked, hash matches, content old | skip (old) | **update** |
   | Marked, hash does not match (changed by hand) | skip | skip |
   | Unmarked, content identical to the template | skip | update (adds the mark only) |
   | Unmarked, content different (an old version or a project file) | skip | skip |
   | Another plugin's mark | skip | skip |

4. **`--adopt <path,…>`:** the two cases that cannot be proven (changed by hand, or unmarked and different) are replaced
   only when the user explicitly accepts. The skill first shows the content to be written with `--print <path>` and
   asks the user.
5. **The project's decisions do not live in a managed file.** For example, the license allowlist and the security
   threshold moved from `security.yml` to `.claude/ideal-agentic-env.json`
   ([ADR-0009](0009-dependency-gate-severity-policy.md)). Setup carries the old value over unchanged, so a refresh never
   overwrites a legal or security decision.
6. The mechanism is shared code (`shared/scaffold-lib.mjs`) and behaves the same in every setup script.

## Consequences

**Positive**

- Plugin fixes reach installed projects with one command: `/<plugin>:setup --refresh`. The change still comes through a
  dry run, the user's approval and a PR.
- A manual change is never overwritten silently.
- Unmarked copies left from 0.1.x are recognized and can be updated with the user's approval.

**Negative and risks**

- A file changed by hand gets no updates from then on. The user either moves the change into the plugin (preferred)
  or merges it via `--print` and uses `--adopt`.
- The hash only detects changes; it is not a security control. Someone who changes the file and updates the hash can
  mislead setup. These files are on protected paths (`.github/`) and go through PR review anyway.
- core's `scripts/verify.mjs`, `.githooks/pre-push` and `ci.yml` are outside this decision. Stack contributions to
  `ci.yml` come through a separate mechanism ([ADR-0010](0010-stack-contract-v2.md)).

## Alternatives considered

- **Staying add-only and announcing changes in the CHANGELOG:** today's state; the sample repository showed fixes do not
  arrive.
- **Overwriting on every refresh (ADR-0006's rule model):** simple, but silently overwrites local fixes in CI scripts.
- **Keeping hashes in a separate lock file:** the lock file goes stale when a file moves or is deleted. With the mark
  inside the file, it moves with the file.
- **Shipping old versions' hashes in the plugin and updating unmarked copies automatically:** templates are rendered
  per project (for example the default branch), so old hashes differ from project to project. An explicit `--adopt` is
  more transparent.
- **Rewriting the mark's version on every refresh:** the mark would always match the installed plugin, but every
  release would change every managed file in every project: a diff under `.github/` with nothing in it to review.

## Links

- [ADR-0006](0006-stack-contract.md), [ADR-0009](0009-dependency-gate-severity-policy.md), `shared/scaffold-lib.mjs`,
  `scripts/scaffold-lib.test.mjs`
