# devops-selfhosted

> **Status:** Stable, 1.x. Dockerfile and Compose were proven in iae-sample-dotnet-vue. **The Kubernetes profile is
> experimental:** it was not tried in a real project and is outside the 1.x semver promise
> ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)).

Container, deployment and operations discipline for projects that run on their own servers (VPS, Coolify,
Kubernetes). Cloud providers (AWS, Azure, GCP) come as separate plugins: [docs/ADDING-A-CLOUD.md](../../docs/ADDING-A-CLOUD.md).

## What it does

- **Rules (path-scoped):**
  - `dockerfile.md`: multi-stage builds, a base image pinned by digest, a non-root user, `.dockerignore`, no secrets in
    the image, installs from the lockfile, exec-form start.
  - `compose.md`: ports bound to `127.0.0.1`, healthchecks and `depends_on`, secrets in a `.env` kept out of git,
    read-only containers.
  - `kubernetes.md`: resource limits, separate readiness and liveness probes, a security context, zero-downtime
    rollouts, NetworkPolicy, no secrets in plain manifests, migrations in a separate Job.
- **The Law layer: the `container` workflow** ([ADR-0011](../../docs/adr/0011-container-scanning.md)). It builds every
  image and scans it with Trivy (pinned by version and sha256), and looks for misconfiguration in Dockerfile, Compose,
  Kubernetes and Helm files.
  - **Red:** a High/Critical vulnerability with a fix, a secret baked into the image, a High/Critical misconfiguration
    (for example a root user).
  - **Report only:** vulnerabilities with no fix yet (they turn red when a fix appears), lower severities, an
    end-of-life base OS. The weekly run keeps one `[vulnerability-report]` issue open for these.
  - It runs on a PR only when the relevant files change, on `main` and weekly.
- **Publishing images (optional):** `/devops-selfhosted:setup --optional publish` adds `publish.yml` and `image-publish.mjs`
  ([ADR-0031](../../docs/adr/0031-publishing-images.md)). On a version tag each image is built once with an SBOM and provenance, scanned, and
  only then copied to the registry (`devops.publish` in `.claude/ideal-agentic-env.json`; ghcr.io by default). The run names the digest to
  deploy. A tag never moves, and there is no `latest`.
- **The Rule layer:** setup adds `guardedCommands` to `.claude/ideal-agentic-env.json`. core's shell-guard asks before
  `docker push`, `sops --decrypt`, reading Kubernetes secrets, `kubectl apply`, `helm upgrade`, `ssh`/`scp`/`rsync` to a
  server, `pg_restore --clean` and deleting backup snapshots.
- **Dependabot:** the `docker` ecosystem; pinned base image digests are updated with a 14-day cooldown.

## Skills

| Skill | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/devops-selfhosted:setup` | Installs the rules, guarded commands, the Dependabot entry and the container workflow. |
| `dockerize` | `/devops-selfhosted:dockerize` | Writes a Dockerfile, `.dockerignore` and a local `compose.yaml` for a service (Node, .NET chiseled, nginx-unprivileged). |
| `deploy` | `/devops-selfhosted:deploy` | A written plan, migrations first, a zero-downtime rollout, a smoke test and a rollback. Every step that touches the target needs a person's approval. |
| `server-setup` | Automatically | Prepares a server: SSH, firewall, updates, Docker, a Caddy proxy with HTTPS, and read-only checks from inside and outside. |
| `secrets` | Automatically | SOPS + age, Sealed Secrets, rotation; on exposure, rotate first. |
| `observability` | Automatically | OpenTelemetry, structured logs without personal data, health endpoints; a ready monitoring stack (Collector, Prometheus, Loki, Tempo, Alertmanager, Grafana), tested alert rules and a runbook template. |
| `backup-restore` | Automatically | A backup plan, and a script that backs up PostgreSQL and SQL Server containers with restic and tests the restore (recorded as evidence). |

## Installation

Run `/core:init` and `/governance:setup` first.

```bash
claude plugin install devops-selfhosted@ideal-agentic-env --scope project
```

Then run `/devops-selfhosted:setup` in the project.

## What it does not cover

- **Servers other than Ubuntu and Debian,** and several servers behind a load balancer. `server-setup` changes nothing by itself: a person approves each command.
- **Point-in-time recovery** (WAL and log backups) and backups of MySQL: `backup-restore` guides you, the script does not do them.
- **Images for several processors, and signatures for private repositories:** the publish workflow builds for the runner's platform and signs in public repositories only.
- **Monitoring of several servers,** host metrics (disk, memory), long-term storage and on-call schedules. The stack of `observability` is for one
  server, and an outside service must watch its heartbeat.
- **Cloud providers' managed services. Kubernetes** support was never proven on a cluster.
- Container builds and scans need Docker locally. On a machine without Docker the check runs in CI.
- `.trivyignore` exceptions are the repository owner's decision.
