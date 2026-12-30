import { defineRule } from "@oxlint/plugins";

import { checkAllowlist, repoPath, settleAllowlist } from "./ratchet.ts";

import type { Diagnostic, ESTree } from "@oxlint/plugins";

const ALLOWLIST: ReadonlyMap<string, number> = new Map();

const ALLOWLIST_CEILING = 0;

checkAllowlist("no-real-sleep", ALLOWLIST, ALLOWLIST_CEILING);

const TIMERS_PROMISES = new Set(["node:timers/promises", "timers/promises"]);

function isSetTimeoutCallee(node: ESTree.Node): boolean {
  if (node.type === "Identifier") return node.name === "setTimeout";

  return (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    node.property.name === "setTimeout"
  );
}

function isZeroDelay(node: ESTree.Node | undefined): boolean {
  if (node == null) return true;

  return node.type === "Literal" && node.value === 0;
}

function enclosingPromiseExecutor(node: ESTree.Node): boolean {
  for (let at = node.parent; at != null; at = at.parent) {
    if (
      (at.type === "ArrowFunctionExpression" || at.type === "FunctionExpression") &&
      at.parent?.type === "NewExpression" &&
      at.parent.callee.type === "Identifier" &&
      at.parent.callee.name === "Promise" &&
      at.parent.arguments[0] === at
    ) {
      return true;
    }
  }

  return false;
}

export const noRealSleepRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Refuse fixed real sleeps (waitForTimeout, non-zero setTimeout promises, node:timers/promises setTimeout) in tests and e2e specs.",
    },
    messages: {
      waitForTimeout:
        "Fixed sleep `.waitForTimeout()` flakes under load and hides races: wait on the visible state or condition (`expect(...).toBeVisible()`, `expect.poll()`) instead.",
      sleepPromise:
        "Fixed real sleep via `setTimeout` inside `new Promise` flakes under load: use `vi.useFakeTimers()` or wait on the condition (`expect.poll()`) instead. A 0 ms tick yield (`setTimeout(resolve, 0)`) is allowed.",
      timersPromises:
        "Real sleep via `node:timers/promises` `setTimeout` flakes under load: use `vi.useFakeTimers()` or wait on the condition instead.",
      staleAllowlist:
        "no-real-sleep allowlists {{allowed}} sleep(s) here but found {{found}}: lower the entry in tools/oxlint/pawprint/no-real-sleep.ts (shrink-only).",
    },
  },
  create(context) {
    const path = repoPath(context.filename);

    if (path === null) return {};

    const hits: Diagnostic[] = [];

    return {
      ImportDeclaration(node) {
        if (!TIMERS_PROMISES.has(node.source.value)) return;

        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier") {
            if (specifier.importKind === "type") continue;

            const imported =
              specifier.imported.type === "Identifier"
                ? specifier.imported.name
                : specifier.imported.value;

            if (imported === "setTimeout") {
              hits.push({ node: specifier, messageId: "timersPromises" });
            }
          } else {
            hits.push({ node: specifier, messageId: "timersPromises" });
          }
        }
      },
      CallExpression(node) {
        if (
          node.callee.type === "MemberExpression" &&
          !node.callee.computed &&
          node.callee.property.type === "Identifier" &&
          node.callee.property.name === "waitForTimeout"
        ) {
          hits.push({ node, messageId: "waitForTimeout" });

          return;
        }

        if (
          isSetTimeoutCallee(node.callee) &&
          !isZeroDelay(node.arguments[1]) &&
          enclosingPromiseExecutor(node)
        ) {
          hits.push({ node, messageId: "sleepPromise" });
        }
      },
      "Program:exit"(program) {
        settleAllowlist(context, program, ALLOWLIST.get(path) ?? 0, hits);
      },
    };
  },
});
