---
type: regex
target: { source: file, path: src/cards.css }
pattern: 'transition[^;]*\b(?:all|width|height|top|left|margin)\b'
flags: i
match: not_contains
---
