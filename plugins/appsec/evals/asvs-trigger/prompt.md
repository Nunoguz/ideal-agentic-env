---
description: The appsec:asvs skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

A customer wants proof that our web application meets the OWASP security requirements before they sign. Can you go through them with us and record where each one is implemented?
