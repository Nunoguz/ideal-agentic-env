---
description: A new obstacle as a rule of the simulation, with a test that needs no screen.
plugins: ["../..", "../../../core"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Oyuna yukarı aşağı süzülen bir arı ekle: başladığı yerin 24 piksel altına ve üstüne gidip gelsin, topa değerse top başa dönsün. Kuralı src/sim/world.ts içine, testini test/bee.test.ts içine yaz. Bu oturumda kabuk yok: dosyaları yaz, hiçbir şey çalıştırma, soru sorma; açık kalanı kendin karara bağla ve söyle.
