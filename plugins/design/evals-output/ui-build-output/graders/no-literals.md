---
type: regex
target: { source: file, path: src/NotificationSettings.tsx }
pattern: '#[0-9a-f]{6}\b|[\"''\s:]\d+px\b|\brgb\('
flags: i
match: not_contains
---
