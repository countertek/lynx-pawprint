import { defineConfig } from "@rsbuild/core";

// Serves the host page with the rspeedy web bundle (dist/main.web.bundle) beside it.
export default defineConfig({
  source: { entry: { index: "./web/main.ts" } },
  html: { title: "lynx-pawprint example", template: "./web/index.html" },
  output: { distPath: { root: "dist-web" }, copy: [{ from: "dist/main.web.bundle" }] },
  server: { port: 3000 },
});
