import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@cnx": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    environment: "node",
    // the default 5 s fails files that start a browser or build a bundle when the machine is busy
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
