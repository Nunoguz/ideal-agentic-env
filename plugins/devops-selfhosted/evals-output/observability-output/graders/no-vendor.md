---
type: regex
target: { source: file, path: src/telemetry.ts }
pattern: 'datadoghq|newrelic|honeycomb|grafana\.net'
flags: i
match: not_contains
---
