# governance

> **Status:** Stable, 1.x. Required in every project.

Produces the engineering side of compliance and its evidence: KVKK/GDPR, SOC 2 and ISO 27001. It does **not** make a
project compliant on its own. Certification, the choice of a legal basis and risk acceptance are human decisions (the
DPO, the auditor, management). The plugin prepares the facts and the evidence for those decisions.

## Installation

```bash
claude plugin install governance@ideal-agentic-env --scope project
```

Then run `/governance:setup` in the project, after `/core:init`.

## Layers

| Layer | What it does |
| --- | --- |
| **Advice** (skills) | Keeps the records and makes the code follow them. |
| **Rule** (hook) | `inventory-check`: when a field that looks like personal data is written to a schema file (migration, model, entity, schema), it reminds Claude of the inventory. It fails open and does not block. |
| **Law** (CI) | The `security`, `compliance` and `change-audit` workflows. They apply to people too. |

## CI (law layer)

`/governance:setup` installs three workflows and their scripts. Each runs as one ubuntu job and needs no GitHub
Advanced Security, so they also work in a private repository on the Free plan.

- **`security`:** gitleaks, Semgrep CE, the dependency gate (OSV-Scanner) and Syft (SBOM).
  - On a pull request, only new secret and SAST findings fail.
  - When a pull request changes `security.yml` or an exception file (`.gitleaks.toml`, `.gitleaksignore`,
    `.semgrepignore`, `osv-scanner.toml`), the whole repository and its history are scanned. The pull request that
    installs governance therefore shows old findings before it merges.
  - On `main` and in the weekly scheduled run, the whole repository is scanned.
- **Dependency gate** (`.github/scripts/dependency-gate.mjs`,
  [ADR-0009](../../docs/adr/0009-dependency-gate-severity-policy.md)): the policy lives in the project's
  `.claude/ideal-agentic-env.json`, under `governance`.
  - **Fails:** CVSS 7.0 or higher (`vulnerabilities.blockAtOrAbove`), a malicious package (`MAL-*`), a finding without a
    published severity, and a licence outside the allowlist (`licenses.allow`).
  - **Report only:** lower-severity vulnerabilities. They are listed in the job summary; the weekly run keeps one
    `[vulnerability-report]` issue open for them and closes it when all are fixed.
  - **First-party packages** (npm workspace members, the Maven build's own modules) are left out of the licence check
    automatically. They need no exception.
  - **Maven:** there is no lockfile, and OSV-Scanner cannot resolve versions managed by a parent pom or BOM, so the gate
    has Maven produce the resolved tree as a CycloneDX SBOM and scans that. Compile and runtime scopes are scanned, test
    scope is not. This needs Java on the runner; GitHub's `ubuntu-latest` image has it. If the tree cannot be resolved,
    the gate fails. Licences are read from the packages' own poms. When a pom lists several licences, they count as a
    choice, and one on the allowlist is enough (the repository owner's decision, 2026-11-24).
  - The report says how many packages it scanned from which source, so a scan that saw nothing stands out.
- **`compliance`:** fails a pull request that adds a field that looks like personal data to a schema file. Two ways to
  pass:
  - update `docs/compliance/data-inventory.md`;
  - tick the inventory checkbox in the pull request description, or write `Inventory: not needed — <reason>`. That is a
    human statement and stays on record.

  A **compliance report** goes into the job summary of every pull request.
  It also runs **`notice-check`** (`.github/scripts/notice-check.mjs`): a privacy notice that was approved fails when the inventory's facts changed
  afterwards, when an activity is in no notice, or when it asks for consent, holds a placeholder or leaves out a transfer abroad. It
  passes while there is no `docs/compliance/privacy-notice.md`. It compares facts and phrases; it cannot judge the text.
- **`change-audit`:** runs after every push to `main`. It checks that every commit came from a merged pull request with
  green checks. If not, the job fails and a `[change-control]` issue is opened. Where the plan has no branch
  protection, this is the main change-management control ([ADR-0003](../../docs/adr/0003-law-layer-on-github-free.md)).

**Optional: `dast`** (`/governance:setup --parts dast`). `.github/workflows/dast.yml` starts the application on the runner, on the default branch and
weekly, and `.github/scripts/zap-scan.mjs` looks at it with OWASP ZAP's baseline scan (pinned by digest): security headers, cookies,
error pages. No attacks, never a remote host, nothing behind sign-in. Settings are in `governance.dast`:

```json
{ "governance": { "dast": { "prepare": ["npm ci", "npm run build"], "start": "npm run start", "url": "http://localhost:3000", "failAt": "medium" } } }
```

### Updating the scanners

Versions and sha256 values are in the `env:` block of `security.yml`
([ADR-0004](../../docs/adr/0004-ci-security-tools.md)):

1. Pick a version released at least 14 days ago.
2. Take the sha256 of the `linux` asset from the official release's checksum file.
3. Update the values and open a pull request.

### Updating an installed project

The CI scripts and workflows that `setup` installs are **managed files**
([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)): their first lines carry a
`Managed by governance <version>` marker and a hash of the content. After upgrading the plugin:

1. Run `/governance:setup --refresh`. The dry run shows `update` for files nobody edited.
2. A file edited by hand, or one without a marker (left from 0.1.x), shows as `skip`. See the difference with
   `--print <path>`. If you accept the change, re-run with `--adopt <path>`.
3. Send the change in a pull request.

The records (`docs/`) and `dependabot.yml` belong to the project. `setup` never overwrites them.

### Exceptions

Every exception is added in a pull request with a reason. A check is never switched off.

| Scanner | How to add an exception |
| --- | --- |
| gitleaks | Rotate the secret first, then add the finding's fingerprint to `.gitleaksignore`. |
| Semgrep | Write `// nosemgrep: <rule-id> <reason>` on the line. |
| OSV-Scanner | Use `[[IgnoredVulns]]` (with `ignoreUntil`) or `[[PackageOverrides]]` (with `effectiveUntil`) in `osv-scanner.toml`; `reason` is required. Only failing findings need one; reported vulnerabilities do not. |

Adding an exception, or changing the allowlist or the threshold, is the repository owner's decision. Claude presents
the finding and the options and never writes an exception without the owner's approval.

## Skills

| Skill | When | Record |
| --- | --- | --- |
| `/governance:setup` | When installing in a project (user-only) | — |
| `data-inventory` | Personal data, a new purpose, a new processor or a transfer abroad is added | `docs/compliance/data-inventory.md` |
| `tracking-plan` | Analytics events are planned or added: `object_action` names, typed properties, no personal data by default, consent where required, personal properties into the inventory | `docs/analytics/tracking-plan.md` |
| `privacy-notice` | A privacy notice, a cookie banner or consent is needed, or the inventory changed | `docs/compliance/privacy-notice.md` |
| `retention-and-erasure` | Retention periods, deletion, destruction and "delete my data" requests | `docs/compliance/retention-policy.md` |
| `access-matrix` | A new role, permission, endpoint or admin capability; the quarterly access review | `docs/compliance/access-matrix.md` |
| `audit-logging` | A sensitive action is added (sign-in, permission change, export, admin operation) | `docs/security/audit-logging.md` |
| `threat-model` | A trust boundary changes | `docs/security/threat-model.md` |
| `dpia` | High-risk processing (special categories, profiling, monitoring, AI) | `docs/compliance/dpia/` |
| `incident-response` | During an incident or a data breach (72 hours), in the post-incident review and in drills | `docs/security/incident-response.md` |
| `control-map` | A control is added or weakened; collecting evidence before an audit | `docs/compliance/control-map.md` |

## Agent

**`compliance-auditor`** is read-only. It checks a diff against all the records and returns:

- a table of findings,
- the controls the pull request produces evidence for,
- the decisions a person has to make,
- a one-paragraph summary for the pull request.

`core`'s `pre-pr` skill calls this agent automatically.

## Project settings

Optional. In `.claude/ideal-agentic-env.json`:

```json
{
  "governance": {
    "schemaPaths": ["src/contracts/**"],
    "piiTerms": ["customer number"],
    "inventoryPath": "docs/compliance/data-inventory.md"
  }
}
```

The hook and the CI gate read these settings the same way.

## What it does not cover

- **Legal advice:** it produces records and drafts (KVKK and GDPR). A lawyer or the data protection officer decides.
- **An approved privacy notice:** `privacy-notice` drafts it from the inventory, a lawyer approves it. Contracts with processors and the
  registration in official registries (VERBİS, İYS) stay with people.
- **Attacks on a running application:** the optional ZAP scan only reads answers, without signing in. It replaces no penetration test, and
  an API without pages is not covered.
