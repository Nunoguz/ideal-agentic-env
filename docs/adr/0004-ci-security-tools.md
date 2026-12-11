# ADR-0004: Pinned open-source CLI tools for CI security scanning

- **Status:** Accepted. The vulnerability and license rows were changed by
  [ADR-0009](0009-dependency-gate-severity-policy.md).
- **Date:** 2026-11-23

## Context

[PLAN.md §4.2](../PLAN.md) asks governance for six CI checks:

- secret scanning
- SAST
- dependency vulnerabilities
- license checks
- SBOM
- container scanning

On Free, private repositories cannot use CodeQL, `dependency-review-action` or secret scanning push protection
([ADR-0003](0003-law-layer-on-github-free.md)). So the tools must run on the runner and turn the job red when they find
something. We cannot rely on SARIF uploads.

Under the admission policy (CLAUDE.md) we review every third-party tool, pin its version and record the reason.
Supply-chain attacks usually go through mutable tags and binaries downloaded without verification.

## Decision

`governance`'s `security.yml` template runs these tools in a single ubuntu job:

| Need | Tool | License | Why |
| --- | --- | --- | --- |
| Secrets | **gitleaks** 8.30.1 | MIT | Scans git history; on a PR, only the PR's commit range. |
| SAST | **Semgrep CE** 1.184.0 (`p/default`, `--metrics=off`) | LGPL-2.1 (engine) | Many languages. On a PR, `--baseline-commit` turns only new findings red. |
| Dependency vulnerabilities | **OSV-Scanner** 2.7.1 | Apache-2.0 | Reads the lockfiles of every ecosystem. Exceptions go into `osv-scanner.toml` with a reason and an expiry date. |
| Licenses | **OSV-Scanner** `--licenses=<allowlist>` | Apache-2.0 | No separate tool needed. The license allowlist lives in the workflow as a legal decision. |
| SBOM | **Syft** 1.57.0 (SPDX JSON, artifact) | Apache-2.0 | Standard output. Produced only on `main` and scheduled runs. |

Pinning rules:

1. Binaries are pinned by **version and sha256**. The checksum comes from the official release's checksum file and is
   written into the workflow, so the download is verified on every run. Semgrep is installed from PyPI at an exact
   version (`==`); a PyPI release cannot be changed afterwards.
2. GitHub Actions `uses:` lines are pinned to a full commit SHA with the version as a comment
   (`@<sha> # v5.1.0`). `npm run validate` fails on an unpinned action.
3. A new release waits at least **14 days** (cooldown), so a malicious release has time to be noticed and pulled.
   Dependabot (`github-actions`, `cooldown: 14 days`) updates action versions; governance releases update binary
   versions.
4. Network calls and outbound data:
   - OSV-Scanner sends only package names and versions to `osv.dev` and `deps.dev`.
   - Semgrep downloads rules from `semgrep.dev` and sends no metrics.
   - No personal data or source code leaves the runner.

**Container scanning** (trivy or grype) was deferred to the `devops-selfhosted` plugin (phase 4), together with image
builds. A plugin that does not build the image has no business scanning it.

## Consequences

**Positive**

- No GHAS license needed.
- Every tool also runs locally with the same command.
- A finding turns the job red. This is the Law layer.

**Negative and risks**

- We must update the pinned versions and checksums ourselves; the work goes into governance's CHANGELOG.
- gitleaks' README says the project is "feature complete" and will only get security fixes. A successor is to be
  evaluated in phase 5.
- OSV-Scanner's license scan can produce false positives for UNKNOWN licenses. Then a justified override goes into
  `osv-scanner.toml` under `[[PackageOverrides]]`.
- Semgrep `p/default` shows existing findings on the first setup. When adding it to a project, triage them first: fix
  them, or mark them with a justified `nosemgrep`.

## Alternatives considered

- **CodeQL, dependency-review and GHAS:** not available for private repositories on Free.
- **Everything with Trivy:** one binary does a lot, but Trivy's secret scan does not look at git history and it does no
  SAST.
- **Marketplace actions (`*-action@vX`):** tags are mutable. Some actions (for example gitleaks-action) need a license
  for organization accounts. A verified binary is more transparent.

## Links

- [ADR-0003](0003-law-layer-on-github-free.md), `plugins/governance/skills/setup/templates/.github/workflows/security.yml.tmpl`
