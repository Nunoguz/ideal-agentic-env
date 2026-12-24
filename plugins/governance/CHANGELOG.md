# Changelog — governance

## 1.4.1

- **`data-inventory`:** data that reveals health by its context, such as a patient's phone number, is marked for the DPO, and the skill no longer concludes that no DPIA is needed. Found by reading the results of the first run of the output evals.

## 1.4.0

- **Optional part `dast`** (`/governance:setup --parts dast`): a workflow that starts the application on the CI runner and looks at it with OWASP
  ZAP's baseline scan. Medium and high findings that ZAP is sure about fail, and technical
  errors shown on a page; the rest is reported. Exceptions need a reason and a date.
  It sends no attacks, and it never looks at a remote host: the address must be this machine, and ZAP leaves out every other one, also when the
  application links or redirects there. CI proves that with a second server that must not be asked.
- Without `--parts dast` nothing changes for a project.

## 1.3.0

- **New skill `privacy-notice`:** drafts the privacy notice from the data inventory, with what KVKK and GDPR ask for and what the KVKK
  Board objected to (decision 2026/347), and builds consent for cookies, statistics and marketing without a paid service. Legal approves
  the text.
- **`notice-check.mjs`** in the compliance workflow: an approved notice fails when the inventory changed afterwards, when an activity is in
  no notice, or when the text asks for consent, holds a placeholder or leaves out a transfer abroad. Without
  `docs/compliance/privacy-notice.md` it checks nothing and passes.
- `tracking-plan` and `compliance-auditor` have shorter descriptions, so the always-on cost stays under the limit.

Run `/governance:setup --refresh` to get the script and the updated `compliance.yml`.

## 1.2.3

- The managed CI workflows set up Node 24 (npm 11) instead of Node 22.

## 1.2.2

- The personal-data rules that `compliance-gate.mjs` embeds no longer trip oxlint's default `unicorn/no-new-array`
  warning in projects that lint `.github/scripts/`: `new Array(n).fill(false)` became `Array.from`. A test keeps the
  managed scripts free of that pattern. Run `/governance:setup --refresh` to update the managed script.

## 1.2.1

- `dependency-gate.mjs` no longer trips ESLint's `no-control-regex` rule in projects that lint `.github/scripts/`: its
  glob helper used a NUL character as a placeholder and now uses a private-use character. Run `/governance:setup
  --refresh` to update the managed script.

## 1.2.0

- `OFL-1.1` (the SIL Open Font License, used by most open fonts, also when installed from npm as `@fontsource/*`)
  joins the default licence allowlist (`DEFAULT_LICENSES`) that setup writes to `governance.licenses.allow`. Setup is
  add-only, so an existing project keeps its list: add `"OFL-1.1"` there by hand if you want it. GSAP's own licence is
  not an SPDX id and stays a per-project exception in `osv-scanner.toml` that the project owner accepts (ADR-0025, C7
  amendment); creative's setup prints a note when `gsap` is installed.

## 1.1.2

- `change-audit`: a squash or merge commit is no longer reported as "not from a merged pull request" when GitHub links it to its pull request late. The lookup now waits up to about two minutes (5, 15, 30 and 60 seconds) for the first unlinked commit of a push, and while the link lags it accepts the pull request named in the commit subject (`title (#12)` or `Merge pull request #12 from …`) only if GitHub reports that pull request as merged into the audited branch with exactly this commit as its merge commit. Update it in a project with `/governance:setup --refresh`.

## 1.1.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.1.0

- New skill `tracking-plan` ([ADR-0020](../../docs/adr/0020-product-skills-spec-tracking-plan-routines.md)): `docs/analytics/tracking-plan.md` with one row per event (`object_action` name, when and where it fires, typed properties, personal data flag, consent), pseudonymous ids, no personal data in properties by default; a personal property needs a purpose, a legal basis to confirm and a retention period, and goes into the data inventory. Analytics tools (PostHog, Plausible, Umami) are optional recommendations.
- `data-inventory` triggers earlier: its description now says to use it first, before code is written, when a planned change adds personal data fields or a new recipient such as an SMS or analytics provider.
- The README is now in English.

## 1.0.2

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.1

- `change-audit`: check runs that start after the merge (a PR marked "ready" or edited while it is being merged) are no longer counted as "not finished at merge time". It produced a false positive on the phase 5 PR (#13). Projects update with `/governance:setup --refresh`.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.2.0 it brings only the items in this section.
- The dependency gate (`dependency-gate.mjs`): OSV-Scanner runs with `--all-packages`, and the report says how many packages it scanned from which sources. A green gate where the scanner saw nothing (an unsupported manifest) is now visible in the report (found in the Java fixture). Projects update with `/governance:setup --refresh`.
- **Maven:** OSV-Scanner cannot resolve dependencies whose version comes from a parent pom or a BOM, so in every Spring Boot project the gate passed green without scanning anything. For each outermost `pom.xml` the gate now has Maven produce the resolved tree as a CycloneDX SBOM (`cyclonedx-maven-plugin` 2.9.3, compile and runtime scope, not test) and scans that. If the tree cannot be resolved, the gate is red (fail closed). The build's own modules are exempt from the license check. OSV-Scanner's license lookup returns nothing for Maven packages, so licenses are read from the SBOM (the packages' own poms). Several licenses listed in one pom are a choice; one on the allowlist is enough (dual licensing; the repository owner's decision, 2026-11-24). A package without a license is UNKNOWN and turns the gate red. `[[PackageOverrides]]` + `license.ignore` exceptions in `osv-scanner.toml` apply to these packages too, until their `effectiveUntil` date.

## 0.2.0

- Cooldown and security patches: an official patch in the same release line that fixes a red finding can be taken without waiting 14 days (the repository owner's decision, ADR-0009 addendum).
- `MIT-0` (CSS tools) and `PostgreSQL` (Npgsql) joined the default license allowlist. Both are OSI-approved permissive licenses; the repository owner's decision of 2026-11-23. Installed projects' lists do not change (add-only); a project that wants them adds them itself.
- The dependency gate can skip directories given in `governance.dependencyScan.exclude` (OSV-Scanner `--x-exclude`), for example fixture projects that are not shipped.
- **Managed files and `--refresh`** ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)). The `.github/scripts/*` and `.github/workflows/*` files `setup` installs now carry a `Managed by governance <version>` mark and a content hash. `--refresh` updates them only if they were not changed by hand. `--print <path>` shows what setup would write. `--adopt <path>` replaces an unmarked or hand-changed copy with the user's approval. Records and `dependabot.yml` stay the project's files.
- **The dependency gate: a severity policy** ([ADR-0009](../../docs/adr/0009-dependency-gate-severity-policy.md), changes ADR-0004). The new `.github/scripts/dependency-gate.mjs` replaces two separate OSV-Scanner steps.
  - Red: CVSS 7.0 and above, `MAL-*`, findings with no published severity, and licenses outside the allowlist.
  - Lower-severity vulnerabilities are reported in the job summary and do not interrupt the flow. The weekly run keeps one `[vulnerability-report]` issue open for them (only this job gets `issues: write`).
  - OSV-Scanner error codes (for example a network error) turn the gate red (fail closed).
- **First-party packages are excluded from the license check.** Workspace packages in a monorepo no longer stop the gate with an `UNKNOWN` license. The gate counts as first-party the packages OSV-Scanner marks `LOCAL` that a `package.json` in the repository declares. No exception in `osv-scanner.toml` is needed.
- **The policy moved to the project config.** The license allowlist and the threshold are `.claude/ideal-agentic-env.json` → `governance.licenses.allow` and `governance.vulnerabilities.blockAtOrAbove`. `setup` adds them add-only and carries over the `LICENSE_ALLOWLIST` value from the old `security.yml` unchanged.

**Migration (from 0.1.x):** run `/governance:setup --refresh`. `security.yml` and the `change-audit.mjs` left from 0.1.2 are unmarked, so they show as `skip`; review the difference with `--print` and replace them with `--adopt .github/workflows/security.yml,.github/scripts/change-audit.mjs`. In projects that do not update, the old workflow keeps running.

## 0.1.3

- `change-audit`: evaluates only the latest run of each check. Before, an older compliance run that `concurrency` cancelled when the PR description was edited counted as "failing" even though a green run replaced it. This opened a false-positive `[change-control]` issue (#9) for #8 in the marketplace repository.

## 0.1.2

- The glob matcher in the hook library supports `{a,b}` alternation (`shared/hooks-lib/paths.mjs`, shared with core).

## 0.1.1

- The action pins in the workflow templates were aligned with this repository's workflows (`actions/checkout` v7.0.1, `actions/setup-node` v7.1.0, `actions/upload-artifact` v7.0.2).
- `setup`: the dry run now also prints the detected default branch and the parts it will install. The skill text now says correctly that the script writes the files, which is why core's hooks do not ask.

## 0.1.0

- `/governance:setup`: installs the compliance and security records and the Law layer CI into the project. It never overwrites an existing file.
  - Records: `docs/compliance/` (data inventory, retention and erasure policy, access matrix, control map, DPIA folder) and `docs/security/` (threat model, audit log catalogue, incident response runbook).
  - The `security` workflow: gitleaks, Semgrep CE, OSV-Scanner (vulnerabilities and the license allowlist) and a Syft SBOM, all pinned by version and sha256, no GHAS needed ([ADR-0004](../../docs/adr/0004-ci-security-tools.md)).
  - The `compliance` workflow: the personal-data inventory gate and a compliance report per PR.
  - The `change-audit` workflow: checks that every commit reaching `main` came from a merged PR with green checks, and opens a `[change-control]` issue when not ([ADR-0003](../../docs/adr/0003-law-layer-on-github-free.md)).
  - `dependabot.yml`: GitHub Actions updates with a 14-day cooldown.
  - Every action in the workflows is pinned to a full commit SHA.
  - On a PR the scan normally looks only at new findings. If the PR changes `security.yml` or the exception files, the whole repository is scanned.
- Skills: `data-inventory` (with a discovery script), `threat-model`, `dpia`, `access-matrix`, `audit-logging`, `retention-and-erasure`, `incident-response`, `control-map`.
- Agent: `compliance-auditor`. Read-only; produces a compliance report for a PR.
- Hook: `inventory-check` (PostToolUse, fail open). Reminds about the inventory when a field that looks like personal data is written to a schema file. Warns once per file and set of fields.
- Container image scanning was deferred to `devops-selfhosted` (phase 4).
