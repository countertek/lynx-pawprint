import { defineRule } from "@oxlint/plugins";

import { checkAllowlist, examplesPath, settleAllowlist } from "./ratchet.ts";

import type { Diagnostic, ESTree } from "@oxlint/plugins";

const ALLOWLIST: ReadonlyMap<string, number> = new Map();

const ALLOWLIST_CEILING = 0;

checkAllowlist("no-pass-through", ALLOWLIST, ALLOWLIST_CEILING);

const TS_WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSInstantiationExpression",
  "ParenthesizedExpression",
  "AwaitExpression",
]);

function unwrap(node: ESTree.Node): ESTree.Node {
  let at = node;

  while (TS_WRAPPERS.has(at.type)) {
    const inner = "expression" in at ? at.expression : "argument" in at ? at.argument : null;

    if (inner == null) break;

    at = inner;
  }

  return at;
}

function paramName(param: ESTree.Node): string | null {
  if (param.type === "Identifier") return param.name;

  if (param.type === "RestElement" && param.argument.type === "Identifier") {
    return `...${param.argument.name}`;
  }

  return null;
}

function argumentName(argument: ESTree.Node): string | null {
  if (argument.type === "Identifier") return argument.name;

  if (argument.type === "SpreadElement" && argument.argument.type === "Identifier") {
    return `...${argument.argument.name}`;
  }

  return null;
}

function soleCall(body: ESTree.Node): ESTree.Node | null {
  if (body.type !== "BlockStatement") return body;

  if (body.body.length !== 1) return null;

  const [statement] = body.body;

  if (statement.type === "ReturnStatement") return statement.argument ?? null;

  if (statement.type === "ExpressionStatement") return statement.expression;

  return null;
}

type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression;

function narrowsType(fn: FunctionNode): boolean {
  return fn.returnType?.typeAnnotation.type === "TSTypePredicate";
}

function rootObject(node: ESTree.Node): string | null {
  let at = unwrap(node);

  while (at.type === "MemberExpression") at = unwrap(at.object);

  return at.type === "Identifier" ? at.name : null;
}

function forwardsOwnParameters(fn: FunctionNode, isPrivate: (name: string) => boolean): boolean {
  if (fn.body == null || fn.params.length === 0 || narrowsType(fn)) return false;

  const result = soleCall(fn.body);

  if (result == null) return false;

  const call = unwrap(result);

  if (call.type !== "CallExpression" || call.arguments.length !== fn.params.length) return false;

  const callee = unwrap(call.callee);

  if (callee.type === "MemberExpression") {
    const root = rootObject(callee.object);

    if (root == null || isPrivate(root)) return false;
  } else if (callee.type !== "Identifier") {
    return false;
  }

  return fn.params.every((param, index) => {
    const name = paramName(param);

    return name != null && name === argumentName(call.arguments[index]);
  });
}

function isFunction(node: ESTree.Node): node is FunctionNode {
  return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression";
}

function isAlias(init: ESTree.Node, isPrivate: (name: string) => boolean): boolean {
  const value = unwrap(init);

  if (value.type === "Identifier") return true;

  if (value.type !== "MemberExpression") return false;

  const root = rootObject(value.object);

  return root != null && !isPrivate(root);
}

type Kind = "wrapper" | "alias";

type Finding = { id: ESTree.BindingIdentifier; kind: Kind };

function specifierNames(statement: ESTree.Node): string[] {
  if (statement.type !== "ExportNamedDeclaration") return [];

  return statement.specifiers.flatMap((specifier) =>
    specifier.local.type === "Identifier" ? [specifier.local.name] : [],
  );
}

function privateNames(program: ESTree.Program): Set<string> {
  const exported = new Set(program.body.flatMap(specifierNames));
  const names = new Set<string>();

  for (const statement of program.body) {
    if (statement.type === "ImportDeclaration" && statement.source.value.endsWith(".module.css")) {
      for (const specifier of statement.specifiers) names.add(specifier.local.name);
    }

    if (statement.type !== "VariableDeclaration") continue;

    for (const declarator of statement.declarations) {
      if (declarator.id.type === "Identifier" && !exported.has(declarator.id.name)) {
        names.add(declarator.id.name);
      }
    }
  }

  return names;
}

function constKind(
  declarator: ESTree.VariableDeclarator,
  isPrivate: (name: string) => boolean,
): Kind | null {
  if (declarator.init == null) return null;

  const init = unwrap(declarator.init);

  if (isFunction(init)) return forwardsOwnParameters(init, isPrivate) ? "wrapper" : null;

  return isAlias(init, isPrivate) ? "alias" : null;
}

function findings(
  statement: ESTree.Node | null | undefined,
  isPrivate: (name: string) => boolean,
): Finding[] {
  if (statement?.type === "FunctionDeclaration" && statement.id != null) {
    return forwardsOwnParameters(statement, isPrivate)
      ? [{ id: statement.id, kind: "wrapper" }]
      : [];
  }

  if (statement?.type !== "VariableDeclaration" || statement.kind !== "const") return [];

  return statement.declarations.flatMap((declarator) => {
    if (declarator.id.type !== "Identifier") return [];

    const kind = constKind(declarator, isPrivate);

    return kind == null ? [] : [{ id: declarator.id, kind }];
  });
}

type Report = { node: ESTree.Node; name: string; kind: Kind };

function localFindings(program: ESTree.Program, isPrivate: (name: string) => boolean) {
  const locals = new Map<string, Kind>();

  for (const statement of program.body) {
    if (statement.type === "ExportNamedDeclaration") continue;

    for (const { id, kind } of findings(statement, isPrivate)) locals.set(id.name, kind);
  }

  return locals;
}

function specifierReports(
  statement: ESTree.ExportNamedDeclaration,
  locals: Map<string, Kind>,
): Report[] {
  if (statement.declaration != null || statement.source != null) return [];

  if (statement.exportKind === "type") return [];

  return statement.specifiers.flatMap((specifier) => {
    if (specifier.exportKind === "type" || specifier.local.type !== "Identifier") return [];

    const local = specifier.local.name;
    const kind = locals.get(local);
    const name = specifier.exported.type === "Identifier" ? specifier.exported.name : local;

    return kind == null ? [] : [{ node: specifier.exported, name, kind }];
  });
}

function exportReports(program: ESTree.Program): Report[] {
  const privates = privateNames(program);
  const isPrivate = (name: string) => privates.has(name);
  const locals = localFindings(program, isPrivate);

  return program.body.flatMap((statement) => {
    if (statement.type !== "ExportNamedDeclaration") return [];

    const declared = findings(statement.declaration, isPrivate).map(({ id, kind }) => ({
      node: id,
      name: id.name,
      kind,
    }));

    return [...declared, ...specifierReports(statement, locals)];
  });
}

function barrelReports(program: ESTree.Program): Diagnostic[] {
  const hits: Diagnostic[] = [];

  for (const statement of program.body) {
    if (statement.type === "ExportAllDeclaration") {
      if (statement.exportKind === "type") continue;

      hits.push({
        node: statement,
        messageId: "reexport",
        data: { source: statement.source.value },
      });

      continue;
    }

    if (statement.type !== "ExportNamedDeclaration" || statement.source == null) continue;

    if (statement.exportKind === "type") continue;

    if (!statement.specifiers.some((specifier) => specifier.exportKind !== "type")) continue;

    hits.push({
      node: statement,
      messageId: "reexport",
      data: { source: statement.source.value },
    });
  }

  return hits;
}

function isIndexFile(path: string): boolean {
  return path.endsWith("/index.ts");
}

export const noPassThroughRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Refuse exported functions that only forward their parameters to another call, exported consts that only alias another binding, and non-index value re-export barrels under examples/.",
    },
    messages: {
      wrapper:
        "`{{name}}` only forwards its parameters to another call. Import and call the target directly, or keep the name with an oxlint-disable-next-line comment giving its reason.",
      alias:
        "`{{name}}` only aliases another binding. Import the original directly, or keep the name with an oxlint-disable-next-line comment giving its reason.",
      reexport:
        "Non-index files under `examples/` cannot re-export values from `{{source}}`. Import from the defining module directly, or expose a package entrypoint in an `index.ts`.",
      staleAllowlist:
        "no-pass-through allowlists {{allowed}} value re-export(s) here but found {{found}}: lower or remove the entry in tools/oxlint/pawprint/no-pass-through.ts (shrink-only).",
    },
  },
  create(context) {
    const path = examplesPath(context.filename);

    return {
      Program(program) {
        for (const { node, name, kind } of exportReports(program)) {
          context.report({ node, messageId: kind, data: { name } });
        }

        if (path != null && !isIndexFile(path)) {
          settleAllowlist(context, program, ALLOWLIST.get(path) ?? 0, barrelReports(program));
        }
      },
    };
  },
});
