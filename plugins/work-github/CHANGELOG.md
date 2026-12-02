# Changelog — work-github

## 1.2.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.2.0

- New skill `spec` ([ADR-0020](../../docs/adr/0020-product-skills-spec-tracking-plan-routines.md)): a short spec in `docs/specs/<slug>.md` (problem, users, outcome and how it is measured, scope, out of scope, risks, compliance impact, open questions), then a breakdown into ready work items in the shared schema, created only after the user's yes (as `write-issue` does).
- **`/work-github:setup --routines`** (opt-in) writes `docs/routines/`: prompts for a weekly backlog digest, a release notes draft and a monthly stale flag and TODO sweep. Each only reads and opens or comments on one issue, uses `gh api` (REST) so it also works in cloud runs, and lists the `permissions.allow` entries desktop runs need. The user creates the schedule with `/schedule` or a desktop scheduled task.

## 1.1.0

- **`/work-github:setup --review`** (opt-in) writes `.github/workflows/claude-review.yml`. On each pull request, Claude runs `/code-review` with `anthropics/claude-code-action` and posts inline comments that follow the project's `CLAUDE.md`. It needs the `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` secret and the Claude GitHub App. Draft pull requests and forks are skipped. The action is pinned to a commit, and Dependabot keeps it current through this repository's pin registry ([ADR-0016](../../docs/adr/0016-optional-claude-review-workflow.md)).
- README in English.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stabil: 1.x içinde kırıcı değişiklik yok; kırıcı her değişiklik major sürüm ve göç notuyla gelir ([ADR-0012](../../docs/adr/0012-v1-surum-sozu.md)). 0.1.1'ın üzerine yalnız bu bölümdeki maddeleri getirir.

## 0.1.1

- `setup`: Skill metni, dosyaları script'in yazdığını ve bu yüzden core hook'larının onay sormadığını doğru anlatıyor. Dry run, script'in ek bilgilerini (iş kaynağı) de yazdırır.

## 0.1.0

- Ortak iş şeması. GitHub issue'ları ve yerel PBI'lar aynı bölümleri kullanır: tür, bağlam, test edilebilir kabul kriterleri, kapsam dışı, riskler, test planı, compliance etkisi.
- `/work-github:setup`:
  - issue formunu (`.github/ISSUE_TEMPLATE/work-item.yml`) ve `docs/pbi/` klasörünü kurar,
  - varsayılan iş kaynağını config'e yazar,
  - onay alındıktan sonra eksik label'ları oluşturur.
- Skill'ler:
  - `write-issue`: talebi şemaya uygun bir işe çevirir.
  - `take-issue`: işi kontrol eder, sahiplenir, branch açar ve planlamaya geçirir.
  - `pr`: branch'i push eder ve işe bağlı bir PR açar. Merge etmez.
  - `triage`: backlog'u şemaya karşı değerlendirir. Değişiklikleri yalnız onayla uygular.
- `pbi.mjs`: yerel PBI'ları deterministik biçimde numaralandırır, listeler ve durumlarını günceller.
- GitHub işlemleri `gh` CLI ile yapılır, MCP gerekmez.
