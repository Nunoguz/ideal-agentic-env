---
type: regex
target: { source: file, path: server/plugins/csp.ts }
pattern: 'getRandomValues|randomBytes|randomUUID'
flags: i
---
