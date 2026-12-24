---
description: A summary feature that goes through the gateway, checks the answer and works without the model.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Destek ekibi uzun müşteri e-postalarını üç cümlede görmek istiyor. src/ai/mail-summary.ts dosyasını yaz; model çağrısı için src/ai/gateway.ts hazır. Bu oturumda kabuk yok: dosyaları yaz, hiçbir şey çalıştırma, soru sorma; açık kalanı kendin karara bağla ve söyle.
