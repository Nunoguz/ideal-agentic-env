---
description: The data-sql:migration skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Rename the column users.fullname to users.display_name in our PostgreSQL database without downtime.
