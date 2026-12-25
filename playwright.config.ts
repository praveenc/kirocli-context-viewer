import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  // A CI runner is CPU bound: more workers made each test slower, not the run shorter. CI splits
  // the tests across runners instead (.github/workflows/verify.yml).
  workers: process.env.CI ? 1 : "50%",
  reporter: [["list"]],
  use: { headless: true, trace: "retain-on-failure", screenshot: "only-on-failure" },
  outputDir: "test-results",
  projects: [
    { name: "e2e", testIgnore: "**/bench.spec.ts", grepInvert: /@timing/ },
    // Tests that measure time run alone, after every other test has finished, so nothing competes
    // for CPU: first the tests tagged @timing, then the benches.
    { name: "timing", testIgnore: "**/bench.spec.ts", grep: /@timing/, dependencies: ["e2e"], fullyParallel: false, workers: 1 },
    { name: "bench", testMatch: "**/bench.spec.ts", dependencies: ["timing"], fullyParallel: false, workers: 1 },
  ],
});
