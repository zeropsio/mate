import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import { getPropertyName } from "../utils.ts";

/**
 * The clipboard has one owner, `apps/web/src/hooks/useCopyToClipboard.ts`: it falls back to
 * `execCommand` where the Clipboard API is missing (a page served over plain HTTP), names the
 * failure and says Copied once the write took. A copy that reaches the clipboard itself skips all
 * three, whatever its names, so the shape is refused: a `.clipboard` member, a destructured
 * `clipboard` and `execCommand("copy" | "cut" | "paste")`. The terminal keeps its own
 * clipboard (OSC 52, selection), and `clipboardData` of a copy event is the event's own.
 */
const RULE_NAME = "clipboard-owner";
const OWNERS = ["apps/web/src/hooks/useCopyToClipboard.ts", "apps/web/src/terminal/"];
const SOURCE_PATH = /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const CLIPBOARD_COMMANDS: ReadonlySet<string> = new Set(["copy", "cut", "paste"]);
const MESSAGE =
  "Copy through useCopyToClipboard or writeTextToClipboard (apps/web/src/hooks/useCopyToClipboard.ts): it falls back on plain HTTP and says the outcome.";

const nameOf = (node: ESTree.Node, computed: boolean): string | undefined =>
  computed && node.type !== "Literal" ? undefined : Option.getOrUndefined(getPropertyName(node));

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reach the clipboard only through its owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || TEST_PATH.test(path)) return {};
    if (OWNERS.some((owner) => path === owner || (owner.endsWith("/") && path.startsWith(owner))))
      return {};
    const report = (node: ESTree.Node) =>
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });

    return {
      MemberExpression(node: ESTree.MemberExpression) {
        if (nameOf(node.property, node.computed) === "clipboard") report(node);
      },
      ObjectPattern(node: ESTree.ObjectPattern) {
        for (const property of node.properties) {
          if (
            property.type === "Property" &&
            nameOf(property.key, property.computed) === "clipboard"
          )
            report(property);
        }
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        if (nameOf(callee.property, callee.computed) !== "execCommand") return;
        const command = node.arguments[0];
        if (command?.type === "Literal" && typeof command.value === "string") {
          if (CLIPBOARD_COMMANDS.has(command.value)) report(node);
        } else report(node);
      },
    };
  },
});
