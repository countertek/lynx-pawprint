import { describe, expect, it } from "vitest";

import { countBlockComments, countHashComments, countJsoncComments } from "./comment-ratchet.mjs";

describe("comment-ratchet counters", () => {
  it("counts hash comments while ignoring shebangs and tool directives", () => {
    const text = [
      "#!/usr/bin/env bash",
      "# shellcheck disable=SC2034",
      "# yaml-language-server: $schema=example.json",
      "# real comment",
      "echo ok",
    ].join("\n");

    expect(countHashComments(text)).toBe(1);
  });

  it("counts CSS block comments while ignoring fallow directives", () => {
    const text = [
      "/* fallow-ignore-file */",
      "/* real comment */",
      ".a { color: red; }",
      "/* another */",
    ].join("\n");

    expect(countBlockComments(text)).toBe(2);
  });

  it("counts line comments in JSON/JSONC", () => {
    expect(countJsoncComments('{\n  // note\n  "a": 1\n}\n')).toBe(1);
  });
});
