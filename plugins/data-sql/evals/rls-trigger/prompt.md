---
description: The data-sql:rls skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

We are multi-tenant on PostgreSQL. Make sure one tenant can never read another tenant's invoices at the database level.
