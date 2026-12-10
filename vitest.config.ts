import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    hookTimeout: 60_000,
    include: ["src/**/*.test.ts", "extension/src/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
