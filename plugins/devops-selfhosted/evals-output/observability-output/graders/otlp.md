---
type: regex
target: { source: file, path: src/telemetry.ts }
pattern: 'OTLP|exporter-(?:trace|metrics)-otlp'
flags: i
---
