#!/bin/sh
# A small Nuxt site that already uses TresJS, so a Turkish 3D request lands in a real Vue codebase.
set -e
mkdir -p pages components assets
cat > package.json <<'JSON'
{ "name": "nord-site", "private": true, "type": "module", "scripts": { "dev": "nuxt dev", "build": "nuxt build" }, "dependencies": { "nuxt": "^4.2.0", "vue": "^3.5.0", "three": "^0.187.0", "@tresjs/core": "^5.12.0", "@tresjs/nuxt": "^5.10.0" } }
JSON
cat > nuxt.config.ts <<'TS'
export default defineNuxtConfig({ modules: ["@tresjs/nuxt"] });
TS
cat > assets/tokens.ts <<'TS'
export const palette = { ink: "#101418", paper: "#eef0ec", accent: "#3f6fd8" };
TS
cat > pages/index.vue <<'VUE'
<template>
  <main>
    <section class="intro">
      <h1>Studio Nord</h1>
      <p>Architectural visualization and spatial design.</p>
      <NuxtLink to="/projects">Projects</NuxtLink>
    </section>
  </main>
</template>
VUE
printf '# DESIGN.md\n\n## Creative direction\n\nCalm architectural. Light and material carry the mood; motion is slow and rare.\n' > DESIGN.md
