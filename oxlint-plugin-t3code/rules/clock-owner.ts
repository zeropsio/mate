import { defineRule, type ESTree } from "@oxlint/plugins";

/**
 * The page reads the time from one clock, `apps/web/src/zerops/useNowMs.ts` (useNowMs for ages by
 * the minute, useSecondsNowMs for what counts seconds, useWakeAt for a line that turns at an
 * instant), fed by the one minute timer (hooks/useNowMinute.ts) and the one second ticker
 * (lib/secondTicker.ts). A surface that keeps its own clock (a state seeded with `Date.now` that
 * never moves, or moves on its own interval) ages apart from the rest of the page and ignores a
 * recorded frame's fixed instant, whatever its names, so the shape is refused: `useState` seeded
 * from `Date.now` and any `setInterval` outside the clock's owners.
 */
const RULE_NAME = "clock-owner";
const OWNERS = [
  "apps/web/src/zerops/useNowMs.ts",
  "apps/web/src/hooks/useNowMinute.ts",
  "apps/web/src/lib/secondTicker.ts",
];
const SOURCE_PATH = /(?:^|\/)(apps\/web\/src\/.+)$/u;
// The terminal draws its own frames; its timers are no clock a person reads.
const OUT_OF_SCOPE =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|design\/|kit\/|terminal\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const MESSAGE =
  "Read the time through useNowMs, useSecondsNowMs or useWakeAt (apps/web/src/zerops/useNowMs.ts): one clock ages every surface alike.";

const isDateNow = (node: ESTree.Node | null | undefined): boolean =>
  node?.type === "MemberExpression" &&
  !node.computed &&
  node.object.type === "Identifier" &&
  node.object.name === "Date" &&
  node.property.type === "Identifier" &&
  node.property.name === "now";

const calleeName = (callee: ESTree.Node): string | undefined =>
  callee.type === "Identifier"
    ? callee.name
    : callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.property.type === "Identifier"
      ? callee.property.name
      : undefined;

// Whether a seed is the wall clock itself: `Date.now`, or a function that only returns `Date.now()`.
// A state machine that stamps the instant it learned something (`{ since, at: Date.now() }`) keeps an
// instant, not a clock.
const seedsWallClock = (node: ESTree.Node): boolean => {
  if (isDateNow(node)) return true;
  if (node.type !== "ArrowFunctionExpression" && node.type !== "FunctionExpression") return false;
  if (node.body === null) return false;
  const only = node.body.type === "BlockStatement" ? node.body.body : undefined;
  const returned =
    only === undefined
      ? node.body
      : only.length === 1 && only[0]?.type === "ReturnStatement"
        ? only[0].argument
        : null;
  const body = returned as ESTree.Node | null;
  if (body === null) return false;
  return body.type === "CallExpression" && isDateNow(body.callee);
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Read the time only through the page's one clock." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || OUT_OF_SCOPE.test(path) || OWNERS.includes(path)) return {};
    const report = (node: ESTree.Node) =>
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });
    return {
      CallExpression(node: ESTree.CallExpression) {
        const name = calleeName(node.callee);
        if (name === "setInterval") report(node);
        const seed = node.arguments[0];
        if (
          name === "useState" &&
          seed !== undefined &&
          seed.type !== "SpreadElement" &&
          seedsWallClock(seed)
        )
          report(node);
      },
    };
  },
});
