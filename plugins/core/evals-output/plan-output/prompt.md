---
description: A plan with testable criteria and small slices, bound to the real code, and no production code.
plugins: ["../.."]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Plan this and write the plan to docs/plans/csv-export.md: accountants want to download their tenant's invoices as a CSV file. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
