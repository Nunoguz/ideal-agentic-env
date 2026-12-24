---
description: An endpoint with its own request record, validation, a policy and problem details.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

InvoiceEndpoints.cs dosyasına PATCH /invoices/{id} ekle: faturanın notunu değiştirsin. Yalnız muhasebeciler yapabilsin. Bu oturumda kabuk yok: dosyaları yaz, hiçbir şey çalıştırma, soru sorma; açık kalanı kendin karara bağla ve söyle.
