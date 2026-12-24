---
description: The appsec:security-headers skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Güvenlik taraması sitemizde Content-Security-Policy olmadığını ve sayfanın başka sitelerde iframe içinde açılabildiğini söylüyor. Bunları düzeltir misin?
