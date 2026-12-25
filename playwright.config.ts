import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 4 : "50%",
  reporter: [["list"]],
  use: { headless: true, trace: "retain-on-failure", screenshot: "only-on-failure" },
  outputDir: "test-results",
  projects: [
    { name: "e2e", testIgnore: "**/bench.spec.ts" },
    // The timing benches run alone, after every other test has finished, so nothing competes for CPU.
    { name: "bench", testMatch: "**/bench.spec.ts", dependencies: ["e2e"], fullyParallel: false, workers: 1 },
  ],
});
