---
description: The governance:access-matrix skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

We are adding an 'auditor' role that can view invoices but not edit them. Update the permissions for it.
