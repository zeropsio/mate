import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import { getPropertyName } from "../utils.ts";

/**
 * A confirmation has one owner (census class 11): `askConfirm` in `apps/web/src/confirmDialog.ts`
 * from code and `ConfirmDialog` in `apps/web/src/components/ConfirmDialog.tsx` from a
 * component, both drawing one dialog: the question, what follows, Cancel and the act's own button
 * in its tone. The alert-dialog primitive under them is the raw door, so importing it is refused
 * outside its owner, `components/ui/`, the kit and the design pages, and so is the browser's own
 * `confirm` (bare or on `window`). Deleting a whole project keeps its heavier SlideConfirm on purpose.
 */
const RULE_NAME = "confirm-owner";
const SOURCE_PATH = /(?:^|\/)(apps\/web\/src\/.+)$/u;
const OPEN_PATHS = [
  "apps/web/src/components/ConfirmDialog.tsx",
  "apps/web/src/components/ui/",
  "apps/web/src/kit/",
  "apps/web/src/design/",
];
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const PRIMITIVE = /(?:^|\/)ui\/alert-dialog(?:\.tsx?)?$/u;
const WINDOWS: ReadonlySet<string> = new Set(["window", "globalThis", "self"]);
const MESSAGE =
  "Ask through askConfirm (~/confirmDialog) or ConfirmDialog (~/components/ConfirmDialog): one dialog, the act's own button and tone.";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Ask for a confirmation only through its owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || TEST_PATH.test(path)) return {};
    if (OPEN_PATHS.some((open) => path.startsWith(open))) return {};
    const report = (node: ESTree.Node) =>
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });

    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (PRIMITIVE.test(String(node.source.value))) report(node);
      },
      // The bare global `confirm(…)`; a local named `confirm` is the file's own.
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee;
        if (callee.type !== "Identifier" || callee.name !== "confirm") return;
        let scope: ReturnType<typeof context.sourceCode.getScope> | null =
          context.sourceCode.getScope(callee);
        while (scope !== null) {
          if (scope.set.get("confirm") !== undefined) return;
          scope = scope.upper;
        }
        report(node);
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (node.object.type !== "Identifier" || !WINDOWS.has(node.object.name)) return;
        const name = node.computed
          ? node.property.type === "Literal"
            ? String(node.property.value)
            : undefined
          : Option.getOrUndefined(getPropertyName(node.property));
        if (name === "confirm") report(node);
      },
    };
  },
});
