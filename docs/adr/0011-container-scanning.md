# ADR-0011: Scan container images and deploy files with Trivy

- **Status:** Accepted
- **Date:** 2026-11-23
- **Completes:** [ADR-0004](0004-ci-security-tools.md) (container scanning was deferred to `devops-selfhosted`),
  [ADR-0009](0009-dependency-gate-severity-policy.md) (the severity policy)

## Context

governance's `security` workflow scans source code and lockfiles. It does not see what is inside an image: the base
image's operating system packages, files copied into the image (for example a `.env` added by mistake) and
misconfigurations (a root user, an unpinned base image). [ADR-0004](0004-ci-security-tools.md) deferred this scan to the
plugin that builds the image, `devops-selfhosted`.

Candidates:

| Tool | License | What it scans |
| --- | --- | --- |
| **Trivy** (Aqua Security) | Apache-2.0 | Image vulnerabilities (OS and language packages), secrets in the image, Dockerfile/Compose/Kubernetes/Helm misconfiguration |
| **Grype** (Anchore) | Apache-2.0 | Image vulnerabilities; can read a Syft SBOM |
| hadolint, kubesec, kube-linter | various | Misconfiguration only; each a separate binary |

## Decision

1. **Trivy** scans image vulnerabilities, secrets and deploy-file misconfiguration with one binary. We take no separate
   linter.
2. **Pinning:** [ADR-0004](0004-ci-security-tools.md)'s rules apply.
   - The binary is downloaded from the official release and its sha256 verified on every run. Version 0.76.2; the
     checksum comes from `trivy_0.76.2_checksums.txt`.
   - The version waits 14 days.
   - The GitHub Action (`trivy-action`) is not used.
3. **Policy** (consistent with [ADR-0009](0009-dependency-gate-severity-policy.md)):
   - **Red:**
     - a High/Critical vulnerability that has a fixed version,
     - a vulnerability of unknown severity that has a fix (fail closed),
     - a secret embedded in the image,
     - a High/Critical misconfiguration.
   - **Report only:** a High/Critical vulnerability with no fix yet. The owner chose this on 2026-11-23; the alternative
     was making these red too. Why: they mostly appear in the base image's OS packages (such as Debian and Ubuntu
     "will not fix" records), and nobody in the project can fix them. When a fix is published, the next scan turns red.
     Lower severities and an end-of-life base OS also go to the report.
   - **Tracking:** the weekly run keeps one `[vulnerability-report]` issue open for reported findings.
   - **Exceptions:** written to `.trivyignore` with a reason and `exp:YYYY-MM-DD`. The owner decides.
4. **When it runs:** on a PR only when Dockerfile, Compose, Kubernetes or Helm files, `.trivyignore` or the workflow
   change; also on pushes to `main` and weekly. This keeps the minutes cost down. Lockfile changes that affect the image
   are already scanned by governance's dependency gate.
5. **Which images:** the `devops.images` list in `.claude/ideal-agentic-env.json`. Without it, every Dockerfile in the
   repository, built from the repository root (the right context for shared packages in a monorepo).

## Consequences

**Positive**

- Mistakes such as a secret baked into an image or a root user are caught before the merge.
- The misconfiguration scan says the same as the rules (`dockerfile.md`, `kubernetes.md`): the Advice, Rule and Law
  layers expect the same thing.
- One extra binary.

**Negative and risks**

- Trivy downloads its vulnerability database while it runs (`mirror.gcr.io`). If the download fails, the gate turns red.
- A Critical vulnerability with no fix does not stop the flow. The weekly issue must be watched; a smaller base image
  (distroless, chiseled) reduces the number of these findings.
- Docker's virtual disk on this machine was full, so image builds and scans could not be verified locally. They are
  verified in fixture CI and in the sample repository.

## Alternatives considered

- **Grype + hadolint:** two binaries and two policies. Grype fits well with a Syft SBOM, but misconfiguration would still
  need another tool.
- **`trivy-action`:** mutable tags and an extra dependency. A verified binary is more transparent
  ([ADR-0004](0004-ci-security-tools.md)).
- **Making unfixed findings red too:** the owner chose not to interrupt the flow.

## Links

- `plugins/devops-selfhosted/skills/setup/templates/.github/workflows/container.yml.tmpl`,
  `.../.github/scripts/container-scan.mjs.tmpl`
