---
description: An endpoint with a validated record, the owner in the query and no entity in the answer.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Add PATCH /invoices/{id} to InvoiceController.java: the owner changes the note, at most 500 characters. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
