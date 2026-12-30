import { defineRule } from "@oxlint/plugins";

export const noEnumRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Refuse TypeScript `enum`: a const object and its value union replace it.",
    },
    messages: {
      enum: "TypeScript `enum` emits runtime code that type stripping cannot erase: write a `const` object `as const` and its value union instead.",
    },
  },
  create(context) {
    return {
      TSEnumDeclaration(node) {
        context.report({ node, messageId: "enum" });
      },
    };
  },
});
