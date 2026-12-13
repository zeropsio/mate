import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import { getPropertyName } from "../utils.ts";

/**
 * A failure is put into words by one owner, `packages/shared/src/failureWords.ts`: it reads a Mate
 * error's `detail` when its message is empty and falls back to the caller's sentence when the
 * failure carries no words. A surface that reads `x instanceof Error ? x.message : …` itself
 * skips both, so the shape is refused (design-system §9, Failures and notices).
 */
const RULE_NAME = "failure-words-owner";
const OWNER = "packages/shared/src/failureWords.ts";
const SOURCE_PATH =
  /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src|packages\/shared\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const MESSAGE =
  "Put a failure into words with failureWords(cause, fallback) (@t3tools/shared/failureWords): it reads a Mate error's detail and falls back to your sentence.";

/** The source text of a plain name or a member chain (`error`, `result.cause`), else undefined. */
const chainOf = (node: ESTree.Node): string | undefined => {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed) {
    const object = chainOf(node.object);
    const property = Option.getOrUndefined(getPropertyName(node.property));
    return object === undefined || property === undefined ? undefined : `${object}.${property}`;
  }
  return undefined;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Put a failure into words only through its owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || path === OWNER || TEST_PATH.test(path)) return {};
    return {
      ConditionalExpression(node: ESTree.ConditionalExpression) {
        const test = node.test;
        if (test.type !== "BinaryExpression" || test.operator !== "instanceof") return;
        if (test.right.type !== "Identifier" || test.right.name !== "Error") return;
        const consequent = node.consequent;
        if (consequent.type !== "MemberExpression" || consequent.computed) return;
        if (Option.getOrUndefined(getPropertyName(consequent.property)) !== "message") return;
        const subject = chainOf(test.left);
        if (subject === undefined || subject !== chainOf(consequent.object)) return;
        context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });
      },
    };
  },
});
