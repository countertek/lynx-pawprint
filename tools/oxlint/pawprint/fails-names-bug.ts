import { defineRule } from "@oxlint/plugins";

import type { ESTree } from "@oxlint/plugins";

const BUG_REF = /#\d+|\b[A-Z]\d{2}\b|\b[A-Z]+-\d{2}\b/;

const TEST_FNS = new Set(["it", "test"]);

const SUITE_FNS = new Set(["describe", "suite"]);

function baseName(node: ESTree.Node): string | null {
  if (node.type === "Identifier") return node.name;

  if (node.type === "MemberExpression") return baseName(node.object);

  if (node.type === "CallExpression") return baseName(node.callee);

  return null;
}

function viaFails(node: ESTree.Node): boolean {
  if (node.type === "MemberExpression") {
    if (!node.computed && node.property.type === "Identifier" && node.property.name === "fails") {
      return true;
    }

    return viaFails(node.object);
  }

  return node.type === "CallExpression" && viaFails(node.callee);
}

function titleText(node: ESTree.Node | undefined): string {
  if (node?.type === "Literal") return String(node.value);

  if (node?.type === "TemplateLiteral") {
    return node.quasis.map((quasi) => quasi.value.cooked ?? "").join(" ");
  }

  return "";
}

function suiteNamesBug(node: ESTree.Node): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === "CallExpression" &&
      SUITE_FNS.has(baseName(current.callee) ?? "") &&
      BUG_REF.test(titleText(current.arguments[0]))
    ) {
      return true;
    }
  }

  return false;
}

export const failsNamesBugRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Refuse an `it.fails` / `test.fails` whose title, or an enclosing `describe`, names neither an issue nor a register id.",
    },
    messages: {
      unnamed:
        "An `it.fails` pins a live bug and goes red the day the bug is fixed: name the bug in its title or its `describe`, as an issue (`#123`) or a register id (`F07`, `CORE-01`), so the fixer knows which test to turn back into `it`.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!TEST_FNS.has(baseName(node.callee) ?? "") || !viaFails(node.callee)) return;

        if (node.parent.type === "CallExpression" && node.parent.callee === node) return;

        if (BUG_REF.test(titleText(node.arguments[0])) || suiteNamesBug(node)) return;

        context.report({ node, messageId: "unnamed" });
      },
    };
  },
});
