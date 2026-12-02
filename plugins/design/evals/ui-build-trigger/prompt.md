---
description: The design:ui-build skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Build the settings page for notification preferences: a form with a toggle per channel, plus loading and error states.
