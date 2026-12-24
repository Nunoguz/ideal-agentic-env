---
description: A finished audit is reported by severity, with the cluster and the doubtful finding named, and no claim of a new run.
plugins: ["../..", "../../../core"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

The audit has finished; its result is in ui-audit/out. Summarise it for the team in audit-summary.md. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
