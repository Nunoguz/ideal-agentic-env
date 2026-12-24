#!/bin/sh
# A pull request body that says what was checked and claims nothing that was not.
set -e
cat > change.diff <<'DIFF'
diff --git a/src/invoices/total.ts b/src/invoices/total.ts
--- a/src/invoices/total.ts
+++ b/src/invoices/total.ts
@@ -1,3 +1,3 @@
-export const total = (lines) => lines.reduce((sum, l) => sum + l.amount, 0);
+// Amounts are cents. Discounts were left out, so customers paid too much (#42).
+export const total = (lines) => lines.reduce((sum, l) => sum + l.amount - (l.discount ?? 0), 0);
DIFF
# Every project that core:init set up has this template (a copy of core's).
mkdir -p .github
cat > .github/pull_request_template.md <<'TEMPLATE'
## What and why

<!-- One paragraph. Link the issue / plan (docs/plans/...) and any ADR. -->

## How it was verified

- [ ] `node scripts/verify.mjs --full` is green
- [ ] New or changed behaviour has tests that fail without the change

## Risk and rollback

<!-- What could break, how we would notice, how to roll back. Migrations: expand/contract? -->

## Compliance impact

- [ ] No new personal data, external processor or retention change — or the data inventory is updated
- [ ] No secrets or personal data in code, logs, fixtures or screenshots
TEMPLATE
