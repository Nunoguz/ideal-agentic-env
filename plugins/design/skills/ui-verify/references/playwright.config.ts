// Playwright config for design's ui-verify (and creative's experience-verify) specs. Copy it to the app's root as
// playwright.config.ts and keep one `webServer` line for the app's framework.
//
// The specs run against the production build, so screenshots, frame rate and long tasks measure what ships. The
// command builds first: a stale build would make the evidence stale. In `verify --full` the build then runs twice;
// that is the price of never testing old code.
//
// Run it from verify --full and CI: add "test:e2e": "playwright test" to package.json and re-run /stack-web:setup.
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 4173);

// Pick one (and delete the others):
const SERVE = {
  vite: `npm run build && npx vite preview --port ${PORT} --strictPort`, // React or Vue with Vite
  next: `npm run build && npx next start --port ${PORT}`, // Next.js
  nuxt: `npm run build && PORT=${PORT} node .output/server/index.mjs`, // Nuxt (on Windows, set PORT another way)
};

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  // The HTML report goes to playwright-report/, which design's CI step uploads with artifacts/ui/.
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  // ui-verify runs in every project listed here; experience-verify skips all but Chromium. WebKit is the engine of Safari and of
  // every browser on an iPhone. It is close to Safari, not the same: fonts, forms and video can still differ there.
  // Once per machine: npx playwright install chromium webkit
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: SERVE.vite,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
