# ADR-0031: Publishing container images with a digest, an SBOM and provenance

- **Status:** Accepted (with package O3 of [the coverage plan](../plans/2026-12-coverage.md))
- **Date:** 2026-12-24
- **Related:** [ADR-0004](0004-ci-security-tools.md), [ADR-0009](0009-dependency-gate-severity-policy.md), [ADR-0011](0011-container-scanning.md)

## Context

`deploy` expects an image in a registry, named by its digest, and nothing in the plugin put one there. People then push from a
laptop, or copy a workflow that builds the image a second time after the scan, so what runs is not what was scanned.

## Decision

1. **Optional.** `/devops-selfhosted:setup --optional publish` writes `publish.yml` and `image-publish.mjs`. Many projects build on
   their platform (Coolify) and need no registry. The files belong to the project and are not updated by `--refresh`.
2. **Build once.** BuildKit writes the image into a folder, Trivy scans that folder with the policy of ADR-0011, and `skopeo` copies the
   same bytes. The digest is known before the push and compared after it.
3. **SBOM and provenance are attached by BuildKit** and stored beside the image in any registry, private ones included, without an
   account or a service. They are not signed: they answer "what is in it" and "how was it built" for somebody who trusts the
   registry.
4. **A signature only where it is free and wanted:** `actions/attest` runs for public repositories. For private ones GitHub offers
   it on Enterprise plans, and signing through the public log would publish the repository's name. Own keys were left out: a key in CI
   that nobody rotates or verifies protects nothing.
5. **Tags never move, there is no `latest`,** and only commits of the default branch are published.
6. **Pins:** BuildKit and the SBOM generator by digest, Trivy by version and sha256. `skopeo` comes with GitHub's Ubuntu runner.

## Consequences

- The proof is a CI job with the real tools and a registry on the runner (`scripts/image-publish-check.sh`). A real registry and the
  signature were not tried.
- One platform per run (the runner's). Images for several processors need a second runner or emulation.
- The two BuildKit digests are renewed by hand, because Dependabot does not read them.
