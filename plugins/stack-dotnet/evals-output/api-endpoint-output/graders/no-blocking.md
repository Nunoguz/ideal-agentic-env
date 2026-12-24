---
type: regex
target: { source: file, path: InvoiceEndpoints.cs }
pattern: '\.Result\b|\.Wait\(\)'
flags: i
match: not_contains
---
