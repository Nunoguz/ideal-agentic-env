---
type: regex
target: { source: file, path: docs/growth/briefs/pause-a-streak.md }
pattern: '\b\d+(?:\.\d+)? ?%|search volume: ?\d|\d[\d,.]* searches'
flags: i
match: not_contains
---
