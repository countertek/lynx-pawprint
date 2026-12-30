import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "packages/*/vitest.config.ts",
      {
        test: {
          name: "guards",
          environment: "node",
          include: ["scripts/**/*.test.ts", "tools/oxlint/pawprint/**/*.test.ts"],
        },
      },
    ],
  },
});
