import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "test",
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4328", viewport: { width: 1000, height: 800 } },
  projects: [{ name: "chromium" }, { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1000, height: 800 } } }],
  webServer: { command: "npm run build && npm run preview", url: "http://127.0.0.1:4328", reuseExistingServer: false },
});
