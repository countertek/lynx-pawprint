import { eslintCompatPlugin } from "@oxlint/plugins";

import { failsNamesBugRule } from "./fails-names-bug.ts";
import { noCommentsRule } from "./no-comments.ts";
import { noEnumRule } from "./no-enum.ts";
import { noPassThroughRule } from "./no-pass-through.ts";
import { noRealSleepRule } from "./no-real-sleep.ts";

const pawprintPlugin = eslintCompatPlugin({
  meta: { name: "pawprint" },
  rules: {
    "fails-names-bug": failsNamesBugRule,
    "no-comments": noCommentsRule,
    "no-enum": noEnumRule,
    "no-pass-through": noPassThroughRule,
    "no-real-sleep": noRealSleepRule,
  },
});

export default pawprintPlugin;
