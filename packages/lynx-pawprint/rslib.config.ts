import { pluginReact } from "@rsbuild/plugin-react";
import { defineConfig } from "@rslib/core";

const NOT_SOURCE = ["!./src/**/*.test.{ts,tsx}", "!./src/**/*.d.ts"];

// Two libs over one source tree. The headless core holds no JSX and is emitted as .js, so plain
// Node can import lynx-pawprint/core. The ReactLynx layer keeps its JSX and is emitted as .jsx:
// the app's ReactLynx plugin has to compile it, because it splits each component between Lynx's
// main and background threads, and the .jsx extension sends it through that plugin.
// Rslib rewrites a relative import to the importing lib's own extension, which would point the
// ReactLynx files at a core/index.jsx that does not exist. They name the core as core/index.js
// and the second lib marks that import external, so it is left as written.
export default defineConfig({
  plugins: [pluginReact({ swcReactOptions: { runtime: "preserve" } })],
  lib: [
    {
      format: "esm",
      bundle: false,
      syntax: "esnext",
      dts: true,
      outBase: "./src",
      source: { entry: { index: ["./src/core/**/*.ts", ...NOT_SOURCE] } },
    },
    {
      format: "esm",
      bundle: false,
      syntax: "esnext",
      dts: true,
      outBase: "./src",
      source: {
        entry: {
          index: ["./src/index.ts", "./src/react/**/*.{ts,tsx,css}", ...NOT_SOURCE],
        },
      },
      output: {
        filename: { js: "[name].jsx" },
        emitCss: true,
        externals: [/(^|\/)core\/index\.js$/],
      },
    },
  ],
  source: { tsconfigPath: "./tsconfig.build.json" },
  output: {
    target: "web",
    distPath: { root: "./dist" },
  },
});
