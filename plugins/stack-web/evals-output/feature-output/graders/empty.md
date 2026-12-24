---
type: regex
target: { source: file, path: src/orders-screen.tsx }
pattern: 'no (?:open |sent |\{[^}]*\} )?orders|length === 0|!\w+(?:\.\w+)*\.length'
flags: i
---
