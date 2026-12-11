# ADR-0009: A severity policy for the dependency gate

- **Status:** Accepted (the repository owner's decision, 2026-11-23)
- **Date:** 2026-11-23
- **Changes:** [ADR-0004](0004-ci-security-tools.md), the dependency vulnerability and license rows

## Context

Under [ADR-0004](0004-ci-security-tools.md), OSV-Scanner turned the job red for every vulnerability it found,
regardless of severity. In the sample app two medium vulnerabilities stopped a PR: minimatch (CVSS 6.9) and esbuild
(CVSS 5.3). Both were in development tools only and never reach production. The flow could continue only with
expiring exceptions. The owner's feedback: the security gate must not cause needless interruptions.

A second problem appeared: workspace packages in a monorepo (such as `@iae/api`) carry no license field, so they showed
as `UNKNOWN` and stopped the license gate. They are not dependencies but the repository's own code.

Real OSV-Scanner 2.7.1 output (JSON) has:

- `max_severity` for each vulnerability group, the CVSS base score (v3 or v4),
- `dependency_groups: ["dev"]` for dev dependencies in an npm lockfile,
- `source=LOCAL` in the `purl` of workspace packages.

The dev/production split is reliable only in npm lockfiles. NuGet (`packages.lock.json`), Swift and Gradle lockfiles
have no such mark.

## Decision

On 2026-11-23 the owner chose from three options: **the same severity threshold everywhere.**

1. **Red (stops the PR):**
   - CVSS base score **7.0 and above** (High, Critical), whether the dependency is dev or production.
   - **A malicious package** (a `MAL-*` record), whatever its score.
   - **A finding with no published severity:** neither a CVSS score nor a severity text in the advisory. Unknown risk is
     red (fail closed).
   - **A license outside the allowlist** (today's behaviour).
   - An OSV-Scanner error code (for example a network error). If the scan could not run, the gate does not pass.
2. **Report only (does not interrupt):** vulnerabilities below 7.0. Without a CVSS score, the advisory's text decides:
   MODERATE and LOW go to the report, HIGH and CRITICAL turn red.
   - Listed in the job summary, marked dev or runtime.
   - The weekly scheduled run keeps one `[vulnerability-report]` issue open and updated, and closes it when nothing is
     left. This is the evidence of vulnerability management for SOC 2 and ISO 27001. Only this job gets
     `issues: write`.
3. **First-party packages** are excluded from the license check when OSV-Scanner marks the package `LOCAL` **and** a
   `package.json` in the repository declares that name. The second condition keeps a third-party package added with
   `file:` from slipping through. No exception is written to `osv-scanner.toml` for this.
4. **The policy lives in the project:** `.claude/ideal-agentic-env.json` → `governance.vulnerabilities.blockAtOrAbove`
   (default 7) and `governance.licenses.allow`. A missing or broken policy turns the gate red. Lowering or raising the
   threshold, changing the allowlist and adding exceptions are the owner's decisions and go through a PR.
5. **Exceptions** are unchanged: a red finding that cannot be fixed goes into `osv-scanner.toml` with a `reason` and an
   expiry date (`ignoreUntil` for `[[IgnoredVulns]]`, `effectiveUntil` for `[[PackageOverrides]]`).
6. It is implemented as one managed script, `.github/scripts/dependency-gate.mjs`
   ([ADR-0008](0008-managed-files-and-refresh.md)). It runs OSV-Scanner once (vulnerabilities and licenses) and judges
   the JSON against the policy. It runs locally with the same command.

## Consequences

**Positive**

- Medium vulnerabilities in dev tools no longer interrupt the flow but stay on record. The two exceptions in the sample
  repository become unnecessary under this policy; removing them is the owner's decision.
- The rule does not depend on the ecosystem: npm, NuGet and the rest share one threshold.
- Monorepos need no manual exceptions for first-party packages.

**Negative and risks**

- A medium vulnerability in a production dependency no longer stops a PR either; it shows only in the report and the
  weekly issue. This is a deliberate risk acceptance, and the issue must be watched.
- A CVSS base score knows no context: a 7.5 in unused code is red, a 6.8 in used code is not. That is why exceptions
  and the threshold setting exist.
- Records with no published severity (some PYSEC and GO records) are red and need review.

## Alternatives considered

- **Production-focused (High/Critical red only in production dependencies):** the fewest interruptions. But outside
  npm there is no dev/production split, so on .NET it reduces to this decision in practice. It would also ignore High
  vulnerabilities in dev tools (for example in the build chain).
- **Strict (every severity red in production, High/Critical red in dev):** today's interruptions would continue for
  production dependencies.
- **Setup writing a first-party exception into `osv-scanner.toml` (proposed in phase 3):** the exception file goes
  stale when the workspace changes, and every new package must be added by hand. The automatic rule based on `LOCAL`
  needs no maintenance.

## Addendum: the default allowlist (2026-11-23)

In the sample .NET + Vue repository the license gate stopped two permissive licenses: `MIT-0` (`@csstools/*`, through
jsdom) and `PostgreSQL` (Npgsql, present in every .NET + PostgreSQL project). The owner chose to add both to
governance's default allowlist, rather than per-package exceptions or adding them to that one repository only.

## Addendum: security patches and the cooldown (2026-11-23)

The container gate turned red in the sample repository on three High vulnerabilities in ASP.NET Core runtime 10.0.14.
The fix was in 10.0.15, but that release was 13 days old and the 14-day cooldown
([ADR-0004](0004-ci-security-tools.md) item 3) kept it out. The two rules deadlocked.

**Decision (owner):** an official publisher patch in the same release line (for example 10.0.14 → 10.0.15,
1.30.6 → 1.30.7) that fixes a red finding is taken without waiting for the cooldown. The PR description names the
finding it fixes. The 14 days still apply to new minor and major versions and to new packages. The alternative was an
expiring exception until the patch reached 14 days.

## Links

- [ADR-0004](0004-ci-security-tools.md), [ADR-0008](0008-managed-files-and-refresh.md),
  `plugins/governance/skills/setup/templates/.github/scripts/dependency-gate.mjs.tmpl`
