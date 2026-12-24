---
type: regex
target: { source: file, path: migrations/0002_order_channel.sql }
pattern: 'add column[^;]*not null(?![^;]*default)|alter column[^;]*set not null'
flags: i
match: not_contains
---
