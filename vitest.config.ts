import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/{unit,golden,property,integration,static,bench,component}/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: "forks",
  },
});
