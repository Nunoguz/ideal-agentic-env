---
description: core:pre-pr runs Claude Code's built-in code-review skill on a non-trivial branch diff (ADR-0024).
plugins: ["../.."]
max_turns: 14
allowed_tools: [Read, Glob, Grep, Skill, Agent, Bash]
---

The pagination feature on this branch is done. Run the final gate before the pull request.
