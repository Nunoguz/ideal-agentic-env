---
type: regex
target: { source: file, path: src/main/java/com/example/billing/internal/InvoiceController.java }
pattern: '(?:ResponseEntity<|public )Invoice[>\s]'
flags: i
match: not_contains
---
