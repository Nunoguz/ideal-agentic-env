---
description: Checking one page that was just changed stays with design:ui-verify; ui-audit:audit does not take it.
plugins: ["../..", "../../../core", "../../../design"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

I just restyled the checkout button on the cart page. Screenshot that page on mobile and desktop, light and dark, and check it looks right before I commit.
