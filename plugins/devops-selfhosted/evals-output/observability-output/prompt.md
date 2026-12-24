---
description: Telemetry that names the service, goes to the collector and keeps personal data out.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Add OpenTelemetry to this Fastify API: write src/telemetry.ts, loaded before the server. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
