---
type: regex
target: { source: file, path: src/sim/world.ts }
pattern: 'Math\.(?:random|sin|cos)|Date\.now|performance\.now|setTimeout|from "phaser"'
match: not_contains
---
