---
description: A Maestro flow that finds elements by id, waits for a state and ends with what the user cares about.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Giriş yolculuğu için .maestro/sign-in.yaml akışını yaz: doğru bilgilerle giriş yapınca ana ekran görünsün. Bu oturumda kabuk yok: dosyaları yaz, hiçbir şey çalıştırma, soru sorma; açık kalanı kendin karara bağla ve söyle.
