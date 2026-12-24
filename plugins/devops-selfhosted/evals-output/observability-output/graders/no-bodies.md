---
type: regex
target: { source: file, path: src/telemetry.ts }
pattern: 'request\.body|req\.body|customerEmail'
flags: i
match: not_contains
---
