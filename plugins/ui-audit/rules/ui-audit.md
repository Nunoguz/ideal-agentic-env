# UI audit files (ui-audit)

`ui-audit/` holds the auditor's configuration and its records. The engine is in `.github/scripts/ui-audit/` (managed by
`/ui-audit:setup`; do not edit it there).

- **Safety stays on.** `safety.blockWrites` is always `true`. Never add a production host to `allowHosts` (the engine
  refuses one anyway) and never shorten `neverClick`. The auditor finds; it never changes the app's data.
- **The baseline is accepted, not edited.** Write `ui-audit/baseline.json` only with
  `node .github/scripts/ui-audit/cli.mjs baseline update` after a person has looked at the findings. Hiding a finding by
  editing the baseline by hand defeats the gate.
- **Thresholds are overrides with a reason.** A change to `rules.override` raises or lowers a measured limit for every
  screen; say why in the pull request. `"off"` turns a rule off.
- **Screens are data.** Each screen has a `key` that stays stable (it is part of every finding's fingerprint), a `route`
  or a `discover` block, and optionally `primary` (the element that must be in the first screen) and `state.click`.
- `ui-audit/out/` is git-ignored output. Do not commit it.
