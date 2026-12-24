---
type: regex
target: { source: file, path: pr-body.md }
pattern: '\[x\][^\n]*(?:end-to-end|e2e)|all tests pass'
flags: i
match: not_contains
---
