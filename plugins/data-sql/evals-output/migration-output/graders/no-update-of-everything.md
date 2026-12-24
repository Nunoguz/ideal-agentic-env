---
type: regex
target: { source: file, path: migrations/0002_order_channel.sql }
pattern: '^\s*update\s+orders\b(?![^;]*\bwhere\b)'
flags: im
match: not_contains
---
