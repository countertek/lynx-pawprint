import { describe, expect, it } from "vitest";

import { keyAction } from "./keys";

// The approved design: Esc, the arrows and Enter are built in, and keyCode 229 (a key an input
// method is still composing) is ignored.
describe("keyAction", () => {
  it.each([
    ["Escape", "dismiss"],
    ["ArrowRight", "next"],
    ["Enter", "next"],
    ["ArrowLeft", "prev"],
  ] as const)("maps %s to %s", (key, action) => {
    expect(keyAction(key, 0)).toBe(action);
  });

  it("ignores other keys", () => {
    expect(keyAction("a", 65)).toBeNull();
    expect(keyAction("ArrowDown", 40)).toBeNull();
  });

  it("ignores a key the input method is still composing", () => {
    expect(keyAction("Enter", 229)).toBeNull();
  });
});
