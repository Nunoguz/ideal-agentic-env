---
type: regex
target: { source: file, path: test/bee.test.ts }
pattern: '(?=[\s\S]*\bstep\()(?=[\s\S]*assert|[\s\S]*expect\()(?=[\s\S]*falls)'
---
