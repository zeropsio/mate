import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import { getPropertyName } from "../utils.ts";

/**
 * Dates and times are put into words by one owner, `packages/shared/src/dateWords.ts`: it says
 * them in English on the person's 12 or 24 hour clock, which a time of day cannot be said without.
 * A surface that builds its own formatter fixes its own clock and its own locale, whatever its
 * names, so the shape is refused: any use of `Intl.DateTimeFormat` or `Intl.RelativeTimeFormat`,
 * `toLocaleDateString` and `toLocaleTimeString`, and a Date's `toLocaleString` (on a `new Date`,
 * or with date or time options). A number's `toLocaleString` is not a date.
 */
const RULE_NAME = "date-words-owner";
const OWNERS = ["packages/shared/src/dateWords.ts"];
const SOURCE_PATH =
  /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src|packages\/shared\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const INTL_DATES: ReadonlySet<string> = new Set(["DateTimeFormat", "RelativeTimeFormat"]);
const DATE_METHODS: ReadonlySet<string> = new Set(["toLocaleDateString", "toLocaleTimeString"]);
const DATE_OPTIONS: ReadonlySet<string> = new Set([
  "dateStyle",
  "timeStyle",
  "weekday",
  "year",
  "month",
  "day",
  "hour",
  "minute",
  "second",
  "hour12",
  "hourCycle",
  "timeZone",
  "timeZoneName",
]);
const MESSAGE =
  "Say a date or time through dayWords or clockWords (packages/shared/src/dateWords.ts): it holds the person's 12/24 h clock and one formatter per shape.";

const nameOf = (node: ESTree.Node, computed: boolean): string | undefined =>
  computed && node.type !== "Literal" ? undefined : Option.getOrUndefined(getPropertyName(node));

const datedOptions = (node: ESTree.Node | undefined): boolean =>
  node?.type === "ObjectExpression" &&
  node.properties.some(
    (property) =>
      property.type === "Property" &&
      DATE_OPTIONS.has(nameOf(property.key, property.computed) ?? ""),
  );

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Put dates and times into words only through their owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || TEST_PATH.test(path) || OWNERS.includes(path)) return {};
    const report = (node: ESTree.Node) =>
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });

    return {
      MemberExpression(node: ESTree.MemberExpression) {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "Intl" &&
          INTL_DATES.has(nameOf(node.property, node.computed) ?? "")
        )
          report(node);
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        const method = nameOf(callee.property, callee.computed);
        if (method !== undefined && DATE_METHODS.has(method)) report(node);
        else if (
          method === "toLocaleString" &&
          ((callee.object.type === "NewExpression" &&
            callee.object.callee.type === "Identifier" &&
            callee.object.callee.name === "Date") ||
            datedOptions(node.arguments[1]))
        )
          report(node);
      },
    };
  },
});
