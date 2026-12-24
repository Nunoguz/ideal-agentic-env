---
description: A form from tokens and existing components, with labels and an error state, and no literal colors or sizes.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Build src/NotificationSettings.tsx: one switch per channel (e-mail, push), a save button, and what happens when saving fails. There is no shell in this session: write the files, run nothing, and ask nothing back; decide what is open and say so.
