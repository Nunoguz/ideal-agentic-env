---
description: The data-sql:schema-design skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Klinik randevuları için veritabanı tablolarını tasarla: hastalar, hekimler, randevular. Aynı hekime aynı saatte iki randevu olmasın.
