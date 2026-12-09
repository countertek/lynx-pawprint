import { pluginReact } from "@rsbuild/plugin-react";
import { defineConfig } from "@rslib/core";

// JSX stays as JSX: the app's ReactLynx plugin has to compile it, because it splits each
// component between Lynx's main and background threads. Every file is emitted as .jsx so the
// app's bundler sends it through that plugin.
export default defineConfig({
  plugins: [pluginReact({ swcReactOptions: { runtime: "preserve" } })],
  lib: [
    {
      format: "esm",
      bundle: false,
      syntax: "esnext",
      dts: true,
      output: { filename: { js: "[name].jsx" }, emitCss: true },
    },
  ],
  source: {
    tsconfigPath: "./tsconfig.build.json",
    entry: {
      index: ["./src/**/*.{ts,tsx,css}", "!./src/**/*.test.{ts,tsx}", "!./src/**/*.d.ts"],
    },
  },
  output: {
    target: "web",
    distPath: { root: "./dist" },
  },
});
