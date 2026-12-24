import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "home-search.spec.ts",
  workers: 1,
  timeout: 60000,
  use: { baseURL: "http://localhost:3100", ...devices["Desktop Chrome"] },
});
