# Adding a cloud plugin

What projects running on their own servers need is in `devops-selfhosted`: containers, Compose, Kubernetes, deploys,
secrets, observability and backups. A cloud provider (AWS, Azure, Google Cloud) comes on top of that with its own
plugin. This guide explains how to add one.

## 1. Generate the skeleton

```bash
node scripts/new-plugin.mjs --kind cloud --name cloud-aws --provider "AWS" --cli aws
```

The command:

- creates `plugins/cloud-aws/` from the `templates/cloud-plugin/` template,
- adds the plugin to `.claude-plugin/marketplace.json`,
- registers the shared setup scripts in `shared/manifest.json` and copies them.

The skeleton starts at version 0.0.1, which validation exempts from the contract. Add `--dry-run` first to see what
would be created.

## 2. Fill in the contract

From 0.1.0 on, `npm run validate` enforces two things:

- the six skills exist: `setup`, `deploy`, `secrets`, `iac`, `observability` and `cost-guard`;
- `stack.json` → `config.guardedCommands` has at least one entry, and every pattern is a valid regex.

| Part | Content |
| --- | --- |
| `rules/cloud.md` | Identity and access (least privilege, no long-lived keys, OIDC from CI), network exposure, encryption, cost tags, region and data residency (KVKK), the provider's silent traps. |
| `stack.json` → `profiles` | The files that load the rules: `infra/**`, `*.tf`, `Pulumi.yaml` or the provider's own files. |
| `stack.json` → `config.guardedCommands` | The provider CLI's destructive commands. Setup adds them to the project's config; core's shell-guard asks before them (`ask`) or refuses them (`deny`). |
| `deploy` (slash command only) | Pre-checks, migrations first, zero-downtime rollout, smoke test, rollback. Every step that touches the account needs a person's approval. |
| `secrets` | The provider's secret store, workload identity instead of keys, OIDC from CI, rotation. |
| `iac` | Plan first, review the diff, locked remote state, no manual changes in the console, drift checks. `apply` only with the user's approval. |
| `observability` | Where telemetry goes, retention aligned with governance's retention policy, symptom-based alerts. |
| `cost-guard` | Budgets and alerts, required tags, a cost estimate before a change, cleanup of idle resources. |

### Example `guardedCommands`

The pattern matches a command segment written as `program arg arg`, case-insensitively.

```json
[
  { "pattern": "^aws s3 (rb|rm)\\b.*--recursive|^aws s3 rb\\b", "decision": "ask", "reason": "deleting S3 data" },
  { "pattern": "^aws (ec2 terminate-instances|rds delete-db-instance|cloudformation delete-stack)\\b", "decision": "ask", "reason": "deleting AWS resources" },
  { "pattern": "^az (group|vm|sql|storage account) delete\\b", "decision": "ask", "reason": "deleting Azure resources" },
  { "pattern": "^gcloud .*\\b(delete|reset)\\b", "decision": "ask", "reason": "deleting or resetting Google Cloud resources" },
  { "pattern": "^(aws|az|gcloud) .*\\b(secretsmanager get-secret-value|keyvault secret show|secrets versions access)\\b", "decision": "ask", "reason": "printing a cloud secret into the session" }
]
```

core already has rules for `terraform destroy`, `apply -auto-approve`, `kubectl delete` and `helm uninstall`; do not
repeat them.

## 3. Signing in from CI (optional)

If CI needs the cloud account, use OIDC instead of long-lived keys. The sign-in step is added as a CI fragment
([ADR-0010](adr/0010-stack-sozlesmesi-v2.md)):

1. Write the step in `plugins/cloud-aws/ci/auth.yml`.
2. Add it under `stack.json` → `ci.steps`.
3. Pin the action you use to a full commit SHA and add it to `.github/workflows/action-pins.yml`, so Dependabot
   updates it too.
4. The workflow needs `permissions: id-token: write`. Grant it in the project's `ci.yml`, with the user's approval.

## 4. Admission policy

A new tool or action (for example `aws-actions/configure-aws-credentials` or `infracost`) is never added directly:

- review it first,
- pin it by version and sha256, or by commit SHA,
- record the reason in an ADR (CLAUDE.md, "Admission policy").

Prefer a CLI to an MCP server when the CLI does the job.

## 5. Release

1. `plugin.json` → `"version": "0.1.0"`. Add a `## 0.1.0` section to `CHANGELOG.md`.
2. Fill in `README.md` in English, and change its status line to `> **Status:** Experimental, 0.1.0.` (`npm run
   validate` checks that it names the version).
3. `npm run check` must be green. CI also runs `claude plugin validate . --strict`.
4. Try it in a sample project in a real Claude session; `claude -p "/cloud-aws:setup" --plugin-dir plugins/cloud-aws`
   is enough. Skills that change the project run only as slash commands.
5. Open a PR. It merges when every check is green and the repository owner says yes.
