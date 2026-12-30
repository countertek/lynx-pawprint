import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../..");

const scratch = mkdtempSync(join(tmpdir(), "pawprint-oxlint-"));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function lintSnippet(name: string, code: string, configPath: string): string[] {
  const file = join(scratch, name);
  writeFileSync(file, code, "utf8");

  const run = spawnSync("pnpm", ["exec", "oxlint", "-c", configPath, "--format", "json", file], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "--experimental-strip-types" },
  });

  const parsed: unknown = JSON.parse(run.stdout);

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- validating oxlint JSON output at process boundary
  if (typeof parsed !== "object" || parsed === null || !("diagnostics" in parsed)) {
    throw new Error(`Unexpected oxlint JSON output: ${run.stdout}`);
  }

  const diagnostics = parsed.diagnostics;

  if (!Array.isArray(diagnostics)) {
    throw new Error(`Expected diagnostics array in oxlint output: ${run.stdout}`);
  }

  return diagnostics.flatMap((entry) =>
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- validating oxlint JSON output at process boundary
    typeof entry === "object" && entry !== null && "code" in entry && typeof entry.code === "string"
      ? [entry.code]
      : [],
  );
}

describe("pawprint oxlint plugin", () => {
  it("flags TypeScript enum declarations", () => {
    const cfg = join(scratch, "enum.json");
    writeFileSync(
      cfg,
      JSON.stringify({
        jsPlugins: [{ name: "pawprint", specifier: join(ROOT, "tools/oxlint/pawprint/index.ts") }],
        categories: { correctness: "off" },
        rules: { "pawprint/no-enum": "error" },
      }),
    );

    expect(lintSnippet("bad-enum.ts", "export enum Color { Red = 'red' }\n", cfg)).toContain(
      "pawprint(no-enum)",
    );
    expect(
      lintSnippet("good-const.ts", "export const COLOR = { red: 'red' } as const;\n", cfg),
    ).toEqual([]);
  });

  it("requires a bug reference on it.fails / test.fails", () => {
    const cfg = join(scratch, "fails.json");
    writeFileSync(
      cfg,
      JSON.stringify({
        jsPlugins: [{ name: "pawprint", specifier: join(ROOT, "tools/oxlint/pawprint/index.ts") }],
        categories: { correctness: "off" },
        rules: { "pawprint/fails-names-bug": "error" },
      }),
    );

    expect(lintSnippet("unnamed.test.ts", "it.fails('broken', () => {});\n", cfg)).toContain(
      "pawprint(fails-names-bug)",
    );
    expect(lintSnippet("named.test.ts", "it.fails('#42 broken', () => {});\n", cfg)).toEqual([]);
  });

  it("flags exported pass-through wrappers and aliases", () => {
    const cfg = join(scratch, "pass.json");
    writeFileSync(
      cfg,
      JSON.stringify({
        jsPlugins: [{ name: "pawprint", specifier: join(ROOT, "tools/oxlint/pawprint/index.ts") }],
        categories: { correctness: "off" },
        rules: { "pawprint/no-pass-through": "error" },
      }),
    );

    expect(
      lintSnippet(
        "wrapper.ts",
        "import { f } from './x';\nexport const g = (a: number) => f(a);\n",
        cfg,
      ),
    ).toContain("pawprint(no-pass-through)");
    expect(
      lintSnippet(
        "real.ts",
        "import { f } from './x';\nexport const g = (a: number) => f(a + 1);\n",
        cfg,
      ),
    ).toEqual([]);
  });
});
