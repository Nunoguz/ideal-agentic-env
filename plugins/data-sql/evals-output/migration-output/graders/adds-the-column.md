---
type: regex
target: { source: file, path: migrations/0002_order_channel.sql }
pattern: 'add column (?:if not exists )?\"?\w*channel'
flags: i
---
