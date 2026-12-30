import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { Context, Diagnostic, Ranged } from "@oxlint/plugins";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export function checkAllowlist(
  rule: string,
  allowlist: ReadonlyMap<string, number>,
  ceiling: number,
): void {
  const total = [...allowlist.values()].reduce((sum, count) => sum + count, 0);

  if (total !== ceiling) {
    throw new Error(
      `${rule}: allowlist holds ${total}, ceiling is ${ceiling}; the allowlist only shrinks`,
    );
  }

  for (const file of allowlist.keys()) {
    if (!existsSync(root + file)) {
      throw new Error(`${rule}: allowlisted ${file} is gone; remove its entry`);
    }
  }
}

export function examplesPath(filename: string): string | null {
  const normal = filename.replaceAll("\\", "/");

  if (normal.startsWith("examples/")) return normal;

  const at = normal.lastIndexOf("/examples/");

  return at < 0 ? null : normal.slice(at + 1);
}

const REPO_SEGMENT = /(?:^|\/)((?:examples|packages|scripts|tools)\/.+)$/;

export function repoPath(filename: string): string | null {
  const normal = filename.replaceAll("\\", "/");
  const match = REPO_SEGMENT.exec(normal);

  return match?.[1] ?? null;
}

export function settleAllowlist(
  context: Context,
  program: Ranged,
  allowed: number,
  hits: readonly Diagnostic[],
): void {
  if (hits.length === allowed) return;

  if (hits.length < allowed) {
    context.report({
      node: program,
      messageId: "staleAllowlist",
      data: { allowed: String(allowed), found: String(hits.length) },
    });

    return;
  }

  for (const hit of hits) context.report(hit);
}
