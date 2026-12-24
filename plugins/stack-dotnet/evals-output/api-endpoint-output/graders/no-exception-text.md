---
type: regex
target: { source: file, path: InvoiceEndpoints.cs }
pattern: 'ex(?:ception)?\.Message'
flags: i
match: not_contains
---
