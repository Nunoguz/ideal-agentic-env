# Changelog — devops-selfhosted

## 1.4.1

- **`observability` has tested code for Node** (`references/node-telemetry.md`) that removes query strings in the application, and takes package versions from the registry instead of from memory. Found by reading the results of the first run of the output evals.

## 1.4.0

- **`observability` ships a monitoring stack** for one server (`assets/monitoring/`): OpenTelemetry Collector, Prometheus, Loki, Tempo, Alertmanager and
  Grafana in one Compose file, pinned by digest, read-only and without a published port besides Grafana on 127.0.0.1. The collector
  masks e-mail addresses, tokens and card numbers and drops query strings.
- **Alert rules with tests:** failing and slow requests, a silent service, the site as a visitor sees it, the end of the certificate, blind
  monitoring, and a heartbeat for an outside service. A runbook template has a section per alert.
- CI starts the real containers, sends a trace, a log line and metrics with invented personal data, finds them masked, and sees an alert
  arrive.

It has not run on a real server under load. Loki, Tempo and Grafana are AGPL-3.0; running them unchanged asks nothing of the project.

## 1.3.0

- **Optional set `publish`** (`/devops-selfhosted:setup --optional publish`, [ADR-0031](../../docs/adr/0031-publishing-images.md)): a workflow
  that runs on a version tag or by hand, and `image-publish.mjs`. It builds each image once with an SBOM and provenance, scans that build
  with the policy of the container workflow, copies the same bytes to the registry and names the digest to deploy. It refuses a commit
  outside the default branch, a tag that would move and an image with a blocking finding. Public repositories also get a signed
  provenance. CI proves it against a registry on the runner; a real registry and the signature were not tried.
- `deploy` says where the digest comes from and how to check it.

## 1.2.0

- **`backup-restore` ships a script:** `db-backup.sh run` dumps a PostgreSQL or SQL Server container, checks the dump and stores it encrypted with restic; `db-backup.sh test-restore` restores the newest backup into a throwaway container without internet access, counts tables and rows, runs a question of your own, times it and records the result. It fails when the newest backup is too old, empty, unreadable or slower than the target. CI proves both databases and each failure with restic. An example config and systemd timers come with it. Point-in-time recovery stays guidance.

## 1.1.0

- **New skill `server-setup`:** prepares an Ubuntu or Debian server before the first deployment. It has the steps for SSH, firewall, updates and Docker, a Caddy reverse proxy with automatic HTTPS (`Caddyfile`, `compose.proxy.yaml`), and two read-only checks: `server-check.sh` on the server and `outside-check.mjs` from outside. CI applies the settings to a fresh Ubuntu machine, starts the proxy and expects both checks to pass; then it publishes a port past ufw and expects both to fail. A public certificate from Let's Encrypt was not part of that test.

## 1.0.6

- The managed CI workflows set up Node 24 (npm 11) instead of Node 22. The Dockerfile rule's example uses Node 24.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 1.0.5

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.0.4

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 1.0.3

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.0.2

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.1.0 it brings only the items in this section.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.1.0

- `dockerfile.md`: a same-line patch image that fixes a red finding does not wait for the cooldown (ADR-0009 addendum).
- First release: the `docker`, `compose` and `kubernetes` profiles and rules.
- The `container` workflow and `container-scan.mjs` ([ADR-0011](../../docs/adr/0011-container-scanning.md)): image and misconfiguration scanning with Trivy 0.76.2 (pinned by sha256). Vulnerabilities without a fix go to the report (the repository owner's decision, 2026-11-23).
- `dockerfile.md`: when the base image has not been rebuilt yet, upgrading High/Critical packages with a published fix in the runtime stage is accepted (seen with nginx-unprivileged in the sample repository).
- `guardedCommands`: project rules for core's shell-guard covering deploy, secret and backup commands.
- The `docker` Dependabot entry.
- Skills: `dockerize`, `deploy`, `secrets`, `observability`, `backup-restore`. `dockerize` warns that an `add_header` inside an nginx `location` drops the security headers (Semgrep caught it in the sample repository).

## 0.0.1

- Skeleton created (phase 0).
