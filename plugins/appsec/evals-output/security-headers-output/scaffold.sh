#!/bin/sh
# A small Nuxt site without a content security policy.
set -e
mkdir -p app server/api
cat > nuxt.config.ts <<'TS'
export default defineNuxtConfig({
  compatibilityDate: "2026-11-01",
  routeRules: { "/**": { headers: { "X-Content-Type-Options": "nosniff" } } },
});
TS
echo '<template><main><h1>Orders</h1></main></template>' > app/app.vue
echo 'export default defineEventHandler(() => ({ ok: true }));' > server/api/health.get.ts
echo '{ "name": "shop", "private": true, "type": "module", "dependencies": { "nuxt": "4.6.4", "vue": "3.5.45" } }' > package.json
