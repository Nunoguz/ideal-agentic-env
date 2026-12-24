// Fixture for stack-web's Nuxt profile (ideal-agentic-env). Kept minimal: setup + verify --full must pass.
export default defineNuxtConfig({
  compatibilityDate: "2026-11-01",
  devtools: { enabled: false },
  runtimeConfig: { public: { appName: "Fixture" } },
  routeRules: {
    "/**": {
      headers: {
        // Pages get a policy with a nonce from server/plugins/csp.ts; this one is for every other answer.
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      },
    },
  },
});
