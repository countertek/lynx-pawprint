import { readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { defineRule } from "@oxlint/plugins";

const COMMENT_BASELINE_PATH = "tools/oxlint/pawprint/comment-baseline.json";

const FUNCTIONAL_COMMENT =
  /^[\s*/]*(?:(?:oxlint|eslint)-(?:disable|enable)|@ts-(?:expect-error|ignore|nocheck)|fallow-ignore|(?:v8|c8|istanbul) ignore|@vitest-environment|@vite-ignore|[@#]__PURE__|webpack[A-Z]|<reference |SAFETY\s*:)/u;

function isFunctionalComment(text: string): boolean {
  return FUNCTIONAL_COMMENT.test(text);
}

let cachedBaseline: ReadonlyMap<string, number> | undefined;

function baseline(cwd: string): ReadonlyMap<string, number> {
  if (cachedBaseline) return cachedBaseline;

  const entries = Object.entries(
    JSON.parse(readFileSync(join(cwd, COMMENT_BASELINE_PATH), "utf8")),
  ).filter((entry): entry is [string, number] => Number.isInteger(entry[1]));

  cachedBaseline = new Map(entries);

  return cachedBaseline;
}

export const noCommentsRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Refuse new code comments: each file keeps at most the comment count its ratchet baseline records.",
    },
    messages: {
      over: "This file has {{count}} comments and its ratchet allows {{budget}}: delete {{extra}}.",
      under:
        "This file has {{count}} comments but its ratchet still allows {{budget}}: run `pnpm comments:baseline` to lower it.",
      counted: "comments: {{count}}",
    },
  },
  create(context) {
    return {
      "Program:exit"(program) {
        const all = context.sourceCode.getAllComments();

        const comments = all.filter((comment, index) => {
          const previous = all[index - 1];

          const continuesFunctional =
            comment.type === "Line" &&
            previous?.type === "Line" &&
            previous.loc.end.line === comment.loc.start.line - 1 &&
            isFunctionalComment(previous.value);

          return !isFunctionalComment(comment.value) && !continuesFunctional;
        });

        const count = comments.length;

        if (process.env.PAWPRINT_COMMENT_COUNT === "1") {
          if (count > 0) {
            context.report({ node: program, messageId: "counted", data: { count: String(count) } });
          }

          return;
        }

        const file = relative(context.cwd, context.filename).split(sep).join("/");
        const budget = baseline(context.cwd).get(file) ?? 0;

        const data = {
          count: String(count),
          budget: String(budget),
          extra: String(count - budget),
        };

        const firstExtra = comments[budget];

        if (firstExtra) {
          context.report({ loc: firstExtra.loc, messageId: "over", data });
        } else if (count < budget) {
          context.report({ node: program, messageId: "under", data });
        }
      },
    };
  },
});
