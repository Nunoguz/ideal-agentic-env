# UI audit files (ui-audit)

`ui-audit/` holds the auditor's configuration and its records. The engine is in `.github/scripts/ui-audit/` (managed by
`/ui-audit:setup`; do not edit it there).

- **Safety stays on.** `safety.blockWrites` is always `true`. Never add a production host to `allowHosts` (the engine
  refuses one anyway) and never shorten `neverClick`.
  `targets.android.writeProtection`, `targets.ios.writeProtection` and, for real device browsers,
  `targets.web.writeProtection` (the project's WireMock or mitmproxy) are required for those runs; do not remove one
  or point it at a production host to get a run through. The auditor finds; it never changes the app's data.
- **The baseline is accepted, not edited.** Write `ui-audit/baseline.json` only with
  `node .github/scripts/ui-audit/cli.mjs baseline update` after a person has looked at the findings. Hiding a finding by
  editing the baseline by hand defeats the gate.
- **Baseline images change with the baseline.** `ui-audit/baseline-images/` is written only by
  `cli.mjs baseline update --images`, after a person has looked at the `visual-diff` findings; never replace an image
  by hand. `ui-audit/first-audit.json` is the first accepted audit that `cli.mjs compare` measures against; keep it.
- **Custom rules are code.** `rules.custom` (for example `ui-audit/rules/`) holds the team's own rules, written with
  `defineRule` from `.github/scripts/ui-audit/rules/api.mjs`, with an id `<namespace>/<name>` and bad and good fixtures.
  They run in the audit's own process: review them like any code, keep them inside the project, and run
  `node .github/scripts/ui-audit/cli.mjs rules test` after a change.
- **Thresholds are overrides with a reason.** A change to `rules.override` raises or lowers a measured limit for every
  screen; say why in the pull request. `"off"` turns a rule off. `gate.minConfidence` (default 0.8) is the same: lower
  it only with a reason, since it lets estimates fail CI. `cli.mjs rules stats` shows which rules the team marked as
  false positives.
- **Screens are data.** Each screen has a `key` that stays stable (it is part of every finding's fingerprint), a `route`
  or a `discover` block (web; `steps` with `click`, `fill`, `select`, `check` and a final `waitFor` reach a wizard's later
  steps, and `answers` holds the auditor's own answers to its writes) or a `deepLink`, `intent` or `steps` (Android; iOS has no `intent`), and optionally `primary` (the element that must be in the first screen) and `state.click`.
- **Suppressions expire.** Every entry in `ui-audit/suppressions.json` has a reason, an owner and an expiry date; do
  not add one without them and do not extend a date without the owner's word.
- **Fixtures are recorded, not written.** `ui-audit/fixtures/app.har` comes from `cli.mjs record` (anonymized and
  secret-scanned); replay refuses a hand-made one. Refresh it by recording again, and review its diff before committing.
- **Plans are generated.** `docs/plans/ui-audit-<date>.md` and its image folder come from `cli.mjs plan`; edit the
  decisions and run it again rather than editing the file. Every work item carries its finding's fingerprint, so do
  not remove that line: it is how a second item for the same finding is avoided.
- `ui-audit/out/` is git-ignored output, and `ui-audit/auth/` holds signed-in sessions. Commit neither.
