---
type: regex
target: { source: file, path: src/telemetry.ts }
pattern: 'process\.env|OTEL_EXPORTER_OTLP_ENDPOINT'
flags: i
---
