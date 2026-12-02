---
description: The core:guardrail skill runs for a request it is meant for.
plugins: ["../.."]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Aynı hatayı iki kez yaptık: migration'larda tablo adlarını tırnaksız yazınca PostgreSQL büyük harfleri kaybediyor. Bir daha olmaması için bunu kalıcı bir kural olarak kaydet.
