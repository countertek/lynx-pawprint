import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { checkText } from "./check-doc-refs.mjs";

const ROOT = resolve(import.meta.dirname, "..");

describe("check-doc-refs", () => {
  it("flags broken markdown links, bad anchors, and missing repo paths", () => {
    expect(checkText(join(ROOT, "probe.md"), "See [missing](docs/nope.md).\n")).toEqual([
      "probe.md:1: path docs/nope.md does not exist",
      "probe.md:1: link to missing file docs/nope.md",
    ]);
    expect(
      checkText(join(ROOT, "probe.md"), "See [bad anchor](README.md#no-such-heading).\n"),
    ).toHaveLength(1);
    expect(
      checkText(join(ROOT, "probe.md"), "Check packages/lynx-pawprint/src/missing.ts.\n"),
    ).toHaveLength(1);
    expect(checkText(join(ROOT, "probe.md"), "See README.md § No Such Heading.\n")).toHaveLength(1);
  });

  it("accepts real links, valid anchors, existing paths, and build output examples", () => {
    expect(checkText(join(ROOT, "probe.md"), "See [dev](README.md#development).\n")).toEqual([]);
    expect(checkText(join(ROOT, "probe.md"), "See README.md § Development.\n")).toEqual([]);
    expect(
      checkText(join(ROOT, "probe.md"), "Source lives in packages/lynx-pawprint/src/index.ts.\n"),
    ).toEqual([]);
    expect(
      checkText(join(ROOT, "probe.md"), "Output lands in packages/lynx-pawprint/dist/index.js.\n"),
    ).toEqual([]);
  });
});
