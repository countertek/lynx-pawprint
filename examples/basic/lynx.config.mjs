// An .mjs config: rspeedy loads a .ts config through the TypeScript compiler API, which
// TypeScript 7 no longer ships.

import { pluginReactLynx } from "@lynx-js/react-rsbuild-plugin";
import { defineConfig } from "@lynx-js/rspeedy";

export default defineConfig({
  environments: { lynx: {}, web: {} },
  source: { entry: { main: "./src/index.tsx" } },
  plugins: [pluginReactLynx()],
});
