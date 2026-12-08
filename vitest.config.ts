import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/*.test.ts"],
    testTimeout: 20000,
    coverage: {
      provider: "v8",
      reportsDirectory: ".data/coverage",
      include: ["server/**/*.ts", "web/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "html"],
    },
  },
});
