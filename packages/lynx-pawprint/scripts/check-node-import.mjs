// lynx-pawprint/core must stay importable from plain Node, with no bundler, as a headless
// dependency. Run after the build: it loads the built subpath through the package's own exports.
import { initialTourState, tourReducer } from "lynx-pawprint/core";

const state = tourReducer(initialTourState([{ id: "welcome" }]), { type: "START" });

if (state.value !== "resolving" || state.status !== "started") {
  console.error(`lynx-pawprint/core loaded, but START gave ${state.value}/${state.status}`);
  process.exit(1);
}

console.log("lynx-pawprint/core imports and runs in plain Node");
