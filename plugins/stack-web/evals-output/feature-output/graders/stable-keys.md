---
type: regex
target: { source: file, path: src/orders-screen.tsx }
pattern: 'key=\{(?:i|index|idx)\}'
flags: i
match: not_contains
---
