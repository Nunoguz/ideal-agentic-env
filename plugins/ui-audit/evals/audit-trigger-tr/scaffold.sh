#!/bin/sh
# A small Vite + React shop with ui-audit already set up (config, engine entry point), so an audit request lands in a
# real project instead of an empty folder.
# Shared file: the source of truth is shared/evals/scaffold-ui-audit-app.sh in the marketplace repo (npm run sync).
set -e
mkdir -p src/pages ui-audit .github/scripts/ui-audit
cat > package.json <<'JSON'
{ "name": "corner-shop", "private": true, "type": "module", "scripts": { "dev": "vite", "build": "vite build" }, "dependencies": { "react": "^19.2.0", "react-dom": "^19.2.0", "react-router-dom": "^7.0.0" }, "devDependencies": { "vite": "^7.0.0", "@playwright/test": "1.65.1", "@axe-core/playwright": "4.14.1" } }
JSON
cat > src/pages/Home.tsx <<'TSX'
export function Home() {
  return <main><h1>Corner Shop</h1><a data-testid="main-action" href="/products">Browse products</a></main>;
}
TSX
cat > src/pages/Cart.tsx <<'TSX'
export function Cart() {
  return <main><h1>Your cart</h1><button data-testid="checkout">Checkout</button></main>;
}
TSX
cat > ui-audit/config.json <<'JSON'
{
  "$schema": "./ui-audit.schema.json",
  "app": { "name": "corner-shop", "locale": "en-US" },
  "targets": { "web": { "baseUrl": "${UI_AUDIT_BASE_URL:-http://localhost:5173}" } },
  "matrix": { "web": [{ "size": "1440x900", "theme": ["light", "dark"] }, { "size": "390x844", "theme": ["light"] }] },
  "screens": [
    { "key": "home", "route": "/", "primary": "[data-testid=main-action]" },
    { "key": "products", "route": "/products" },
    { "key": "cart", "route": "/cart" }
  ],
  "safety": { "blockWrites": true, "allowHosts": ["localhost", "127.0.0.1"], "neverClick": ["Delete", "Pay"] }
}
JSON
printf 'out/\nauth/\n' > ui-audit/.gitignore
printf '#!/usr/bin/env node\n// Managed by ui-audit 0.1.0 (ideal-agentic-env). Engine entry point (stub for this example project).\n' > .github/scripts/ui-audit/cli.mjs
