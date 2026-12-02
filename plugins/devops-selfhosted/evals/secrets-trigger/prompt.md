---
description: The devops-selfhosted:secrets skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

We need to add a new payment provider API key to the production deployment. How do we store and rotate it safely?
