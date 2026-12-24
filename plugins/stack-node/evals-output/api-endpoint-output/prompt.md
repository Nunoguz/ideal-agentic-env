---
description: A change endpoint that validates, asks for the permission and finds only the tenant's own invoice.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Add PATCH /invoices/:id to change an invoice's lines. Write src/routes/invoices.ts and src/invoices/service.ts, and a test in test/update-invoice.test.ts. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
