---
description: The core:adr skill runs for a request it is meant for.
plugins: ["../.."]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

We decided to move order events from REST polling to a RabbitMQ queue. Write an ADR for this decision.
