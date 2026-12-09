import { vitestTestingLibraryPlugin } from "@lynx-js/react/testing-library/plugins";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        extends: false,
        test: { name: "core", root: import.meta.dirname, include: ["src/core/**/*.test.ts"] },
      },
      {
        // Render tests run ReactLynx's dual-thread runtime on jsdom.
        extends: false,
        plugins: [vitestTestingLibraryPlugin()],
        // ReactLynx's test environment imports builtinEnvironments from vitest/environments,
        // which Vitest 5 moved to vitest/runtime.
        resolve: { alias: { "vitest/environments": "vitest/runtime" } },
        test: {
          name: "react",
          root: import.meta.dirname,
          include: ["src/react/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
