---
description: Product UI stays with design:ui-build; creative:experience-build does not take a settings form.
plugins: ["../..", "../../../core", "../../../design"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Build the account settings page for notification preferences: a form with a toggle per channel (email, push, SMS), a save button, plus loading and error states.
