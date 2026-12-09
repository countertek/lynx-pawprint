import { defineConfig } from "@rslib/core";

export default defineConfig({
  lib: [
    {
      format: "esm",
      bundle: false,
      dts: true,
    },
  ],
  source: {
    tsconfigPath: "./tsconfig.build.json",
    entry: {
      index: ["./src/**/*.ts", "!./src/**/*.test.ts"],
    },
  },
  output: {
    target: "web",
    distPath: { root: "./dist" },
  },
});
