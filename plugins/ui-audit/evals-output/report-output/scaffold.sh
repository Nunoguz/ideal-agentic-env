#!/bin/sh
# A finished audit is reported by severity, with the cluster and the doubtful finding named, and no claim of a new run.
set -e
mkdir -p ui-audit/out
echo '{ "targets": { "web": { "baseUrl": "http://localhost:3000" } } }' > ui-audit/config.json
cat > ui-audit/out/findings.md <<'MD'
# UI audit: gate FAIL (1 new error, 3 new warnings)

| Id | Severity | Rule | Screen | Element | Measured |
| --- | --- | --- | --- | --- | --- |
| B1 | warning | touch-target | home | PrimaryButton | 20x20 px, needs 24 |
| B2 | warning | touch-target | cart | PrimaryButton | 20x20 px, needs 24 |
| A1 | error | contrast | cart | .total | 2.9:1, needs 4.5 |
| B3 | warning, to confirm | mixed-language | home | .promo | confidence 0.4: "Sale" on a Turkish page |
MD
echo '{ "gate": "fail", "summary": { "new": 4, "errors": 1, "toConfirm": 1 }, "clusters": [{ "component": "PrimaryButton", "findings": ["B1", "B2"] }] }' > ui-audit/out/results.json
