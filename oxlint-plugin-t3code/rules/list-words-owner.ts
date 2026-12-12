import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import { getPropertyName } from "../utils.ts";

/**
 * Lists and counts are put into words by one owner, `packages/shared/src/listWords.ts`: a prose
 * list (listWords), the word a count takes (oneOrMany) and a count with its noun (countWords). A
 * surface that picks its own plural or joins its own list says it in its own way (an Oxford
 * comma here and none there, "1 files"), whatever its names, so the shape is refused: a conditional
 * on a count against 1 (or 2) whose branches are both words, any use of `Intl.ListFormat` or
 * `Intl.PluralRules`, a `join` on " and " or " or ", and a template that follows a `join` with
 * " and " or " or ".
 */
const RULE_NAME = "list-words-owner";
const OWNERS = ["packages/shared/src/listWords.ts"];
const SOURCE_PATH =
  /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src|packages\/shared\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|design\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const INTL_LISTS: ReadonlySet<string> = new Set(["ListFormat", "PluralRules"]);
// A count against one: equal to 1 or not, more than 1 or not, fewer than 2 or not.
const COUNT_BOUNDS: ReadonlyMap<string, number> = new Map([
  ["===", 1],
  ["!==", 1],
  ["==", 1],
  ["!=", 1],
  [">", 1],
  ["<=", 1],
  ["<", 2],
  [">=", 2],
]);
const LIST_JOINS = /^,? ?(?:and|or) $|^ (?:and|or) $/u;
const LIST_TAILS = /^,? (?:and|or) /u;
const MESSAGE =
  "Say a list or a count through listWords, oneOrMany or countWords (packages/shared/src/listWords.ts): one owner words every list and plural alike.";

const nameOf = (node: ESTree.Node, computed: boolean): string | undefined =>
  computed && node.type !== "Literal" ? undefined : Option.getOrUndefined(getPropertyName(node));

const isJoin = (node: ESTree.Node): boolean =>
  node.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  nameOf(node.callee.property, node.callee.computed) === "join";

const words = (node: ESTree.Node): boolean =>
  (node.type === "Literal" && typeof node.value === "string") || node.type === "TemplateLiteral";

const countBound = (operator: string, node: ESTree.Node): boolean =>
  node.type === "Literal" && node.value === COUNT_BOUNDS.get(operator);

// A class name picked by position is no plural.
const inClassName = (node: ESTree.Node): boolean => {
  for (
    let at: ESTree.Node | null | undefined = node;
    at;
    at = (at as { parent?: ESTree.Node }).parent
  )
    if (at.type === "JSXAttribute")
      return at.name.type === "JSXIdentifier" && at.name.name === "className";
  return false;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Put lists and counts into words only through their owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || TEST_PATH.test(path) || OWNERS.includes(path)) return {};
    const report = (node: ESTree.Node) =>
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });

    return {
      ConditionalExpression(node: ESTree.ConditionalExpression) {
        const test = node.test;
        if (
          test.type === "BinaryExpression" &&
          (countBound(test.operator, test.right) || countBound(test.operator, test.left)) &&
          words(node.consequent) &&
          words(node.alternate) &&
          !inClassName(node)
        )
          report(node);
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "Intl" &&
          INTL_LISTS.has(nameOf(node.property, node.computed) ?? "")
        )
          report(node);
      },
      TemplateLiteral(node: ESTree.TemplateLiteral) {
        node.expressions.forEach((expression, index) => {
          const after = node.quasis[index + 1]?.value.cooked ?? "";
          if (isJoin(expression) && LIST_TAILS.test(after)) report(expression);
        });
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          nameOf(callee.property, callee.computed) !== "join"
        )
          return;
        const joiner = node.arguments[0];
        if (
          joiner?.type === "Literal" &&
          typeof joiner.value === "string" &&
          LIST_JOINS.test(joiner.value)
        )
          report(node);
      },
    };
  },
});
