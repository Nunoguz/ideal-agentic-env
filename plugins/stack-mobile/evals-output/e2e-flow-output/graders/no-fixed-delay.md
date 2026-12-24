---
type: regex
target: { source: file, path: .maestro/sign-in.yaml }
pattern: 'sleep|wait: *\d|\bdelay'
flags: i
match: not_contains
---
