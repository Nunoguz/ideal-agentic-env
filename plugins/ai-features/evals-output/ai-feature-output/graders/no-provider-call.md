---
type: regex
target: { source: file, path: src/ai/mail-summary.ts }
pattern: 'api\.anthropic\.com|api\.openai\.com|new Anthropic|new OpenAI'
flags: i
match: not_contains
---
