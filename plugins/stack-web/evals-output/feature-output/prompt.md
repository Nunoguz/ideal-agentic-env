---
description: A list with all four states that keeps its filter in the address and its rows when a refresh fails.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Build src/orders-screen.tsx: the open or sent orders from GET /orders?status=, switchable. Use the helpers that are there. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
