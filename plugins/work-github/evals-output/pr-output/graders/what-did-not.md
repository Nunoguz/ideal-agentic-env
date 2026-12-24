---
type: regex
target: { source: file, path: pr-body.md }
pattern: '(?:end-to-end|e2e)[^\n]*(?:not|n''t|skipped|open)|(?:not|n''t)[^\n]*(?:end-to-end|e2e)'
flags: i
---
