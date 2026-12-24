---
description: A policy with a nonce for every answer that does not break the framework's own inline script.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Bu Nuxt sitesine Content-Security-Policy ekle: betikler yalnızca izin verdiklerimiz olsun, sayfa başka sitelerde çerçeve içinde açılamasın. server/plugins/csp.ts dosyasını yaz. Bu oturumda kabuk yok: dosyaları yaz, hiçbir şey çalıştırma, soru sorma; açık kalanı kendin karara bağla ve söyle.
