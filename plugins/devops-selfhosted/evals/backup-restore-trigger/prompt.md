---
description: The devops-selfhosted:backup-restore skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Set up nightly backups for our self-hosted PostgreSQL and prove that we can restore them.
