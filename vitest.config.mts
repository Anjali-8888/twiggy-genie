import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Most test files start their own in-memory database, which is slow when many start at once.
  test: { include: ["tests/**/*.test.ts"], maxWorkers: 4, hookTimeout: 120_000 },
});
