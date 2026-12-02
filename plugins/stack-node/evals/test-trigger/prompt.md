---
description: The stack-node:test skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Write tests for the Node payment webhook handler, including route tests with app.inject.
