---
description: The ui-audit:audit skill runs when the user wants the whole app's UI checked.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Run a full UI audit of the shop: every screen in light and dark mode. Tell me what's broken, with evidence, and what changed since the last audit.
