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
