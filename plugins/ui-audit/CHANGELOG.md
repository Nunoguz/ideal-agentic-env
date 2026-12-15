# Changelog: ui-audit

## 0.1.0

First release, experimental (U1 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md),
[ADR-0028](../../docs/adr/0028-ui-audit-plugin.md)).

- `/ui-audit:setup` (user-only) applies `stack.json` with the shared setup code: the engine as managed files in
  `.github/scripts/ui-audit/` (ADR-0008, `--refresh`), a `ui-audit/config.json` draft, `ui-audit/.gitignore` for the
  output and sign-in sessions, the path-scoped `ui-audit.md` rule, and notes that ask before adding Playwright and
  `@axe-core/playwright`.
- The engine, zero dependencies of its own: a configuration loader with `${ENV}` interpolation and a JSON Schema; the
  Snapshot and Finding contracts; the `web` driver on Chromium (the project's Playwright, resolved from the project
  root; settling on network idle, fonts, skeletons and a stable scroll position at the top; reduced motion; frozen
  time with `page.clock`); stable element paths (test id, then role and name, then structure).
- The mutation shield, fail closed: every request other than GET and HEAD is aborted and reported as blocked by the
  auditor, WebSockets are closed, service workers are blocked, only `safety.allowHosts` may be opened and a
  production-looking host is refused even when listed, and a control matching `neverClick` (or a built-in list) is
  never clicked, nor one whose label cannot be read.
- Rules: `offscreen-x`, `page-overflow-x`, `text-spill`, `text-overlap`, `covered`, `ancestor-clip`, `text-clipped`,
  `squeezed`, `first-screen`, `small-target`, `small-text`, `sr-text`, axe-core (WCAG 2.0, 2.1 and 2.2 A and AA),
  `raw-key` and `console-error`, plus a design-system inventory per screen. With a dialog open only the dialog is
  measured, and an intentional line clamp is not clipped text.
- Findings with fingerprints (rule, screen, stable path, combination class), short ids, clusters per component, a
  baseline and a diff (new, open, resolved), `results.json` and `findings.md`. The CLI (`init`, `run`, `diff`,
  `baseline update`, `readiness`) exits 1 when a new error finding fails the gate.
- Skill `audit` (model-invocable) runs the engine and reports with evidence.
