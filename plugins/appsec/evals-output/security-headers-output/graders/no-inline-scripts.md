---
type: regex
target: { source: file, path: server/plugins/csp.ts }
pattern: 'script-src[^;`]*''unsafe-inline'''
flags: i
match: not_contains
---
