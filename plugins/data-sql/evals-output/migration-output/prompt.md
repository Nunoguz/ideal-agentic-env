---
description: A required column on a large live table arrives in steps that take no long lock.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

PostgreSQL 17. orders has 40 million rows and is written all day. Every order needs a sales channel from now on (web, app, phone). Write the migration for this release to migrations/0002_order_channel.sql and the later steps to docs/order-channel.md. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
