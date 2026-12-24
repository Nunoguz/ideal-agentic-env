---
type: regex
target: { source: file, path: docs/plans/csv-export.md }
pattern: 'tenant[\s\S]*(?:invoice:read|permission|role)|(?:invoice:read|permission|role)[\s\S]*tenant'
flags: i
---
