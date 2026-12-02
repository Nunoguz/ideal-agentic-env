---
description: The governance:threat-model skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Dosya yükleme özelliği ekliyoruz; kullanıcılar dosyaları doğrudan object storage'a yükleyecek. Tehdit modelini güncelle.
