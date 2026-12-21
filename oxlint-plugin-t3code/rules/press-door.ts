import { defineRule, type ESTree } from "@oxlint/plugins";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";

/**
 * A press says HQ's answer, and the account holds where it stands (Karel 12-21, decision R3: no
 * silent buttons). In a non-test module of `apps/web/src`, a send to HQ is `operations.submit`
 * or `submitZeropsWrite`; one is refused when its answer is dropped (a `void` of it or of its
 * `.then`/`.catch`/`.finally` chain, or a bare statement of it), and when the function that
 * sends it, or one inside that function, calls a `useState` setter: a press held in a
 * component's own state is gone after a reload and differs on every surface that draws it. A send
 * keeps its answer when its chain takes it: `operations.submit` resolves with HQ's answer, a lost
 * one included, so a `.then` whose handler is not empty; `submitZeropsWrite` throws HQ's refusal,
 * so a `.catch` or a `.then`'s second handler, not empty; or when it is sent under a request id a
 * projection reads.
 * The
 * press door is `operations.press` with `operations.actOf` (`apps/web/src/zerops/accountOperations.ts`,
 * drawn by `useOperationPresses` and `actView`); a send whose answer a projection reads by its
 * request id (an operation's own record) awaits it or returns it.
 */
const RULE_NAME = "press-door";
const ledger = loadExceptionLedger(
  RULE_NAME,
  globalThis.process.env.T3CODE_PRESS_DOOR_LEDGER_DIRECTORY,
);
const SOURCE_PATH = /(?:^|\/)(apps\/web\/src\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const CHAIN: ReadonlySet<string> = new Set(["then", "catch", "finally"]);
const DROPPED =
  "This send drops HQ's answer: press through operations.press and draw operations.actOf (zerops/accountOperations.ts), or await it and say what HQ answered.";
const HELD =
  "This press keeps where it stands in a useState: press through operations.press and draw operations.actOf (zerops/accountOperations.ts), so a reload and every surface draw HQ's own record.";

type Node = ESTree.Node;

const nameOf = (node: Node): string | undefined =>
  node.type === "Identifier"
    ? node.name
    : node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier"
      ? node.property.name
      : undefined;

/** A call that sends to HQ: `<…operations>.submit(…)` or `submitZeropsWrite(…)`. */
const isSend = (node: Node): boolean => {
  if (node.type !== "CallExpression") return false;
  const callee = node.callee;
  if (callee.type === "Identifier") return callee.name === "submitZeropsWrite";
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  if (callee.property.type !== "Identifier" || callee.property.name !== "submit") return false;
  const owner = nameOf(callee.object);
  return owner !== undefined && /operations$/iu.test(owner);
};

/** A handler that does nothing: `() => undefined`, `() => {}`, `() => void 0`. */
const isEmptyHandler = (node: Node | undefined): boolean => {
  if (node === undefined) return true;
  if (node.type !== "ArrowFunctionExpression" && node.type !== "FunctionExpression") return false;
  const body = node.body;
  if (body === null || body === undefined) return true;
  if (body.type === "BlockStatement") return body.body.length === 0;
  return (
    (body.type === "Identifier" && body.name === "undefined") ||
    (body.type === "UnaryExpression" && body.operator === "void")
  );
};

/** The send under a chain of `.then`, `.catch` and `.finally`, and whether the chain keeps its answer. */
const sendUnder = (node: Node): { readonly send: Node; readonly kept: boolean } | undefined => {
  let current: Node = node;
  let answered = false;
  let failureHeld = false;
  for (;;) {
    if (isSend(current) && current.type === "CallExpression") {
      const zerops = current.callee.type === "Identifier";
      const named = !zerops && current.arguments.length > 1;
      return { send: current, kept: named || (zerops ? failureHeld : answered) };
    }
    if (
      current.type === "CallExpression" &&
      current.callee.type === "MemberExpression" &&
      !current.callee.computed &&
      current.callee.property.type === "Identifier" &&
      CHAIN.has(current.callee.property.name)
    ) {
      const [first, second] = current.arguments as ReadonlyArray<Node>;
      if (current.callee.property.name === "then") {
        if (!isEmptyHandler(first)) answered = true;
        if (second !== undefined && !isEmptyHandler(second)) failureHeld = true;
      }
      if (current.callee.property.name === "catch" && !isEmptyHandler(first)) failureHeld = true;
      current = current.callee.object;
      continue;
    }
    return undefined;
  }
};

/** The kind an intent literal names, for a short fingerprint. */
const intentKind = (send: Node): string => {
  if (send.type !== "CallExpression") return "?";
  for (const argument of send.arguments) {
    if (argument.type !== "ObjectExpression") continue;
    for (const property of argument.properties)
      if (
        property.type === "Property" &&
        property.key.type === "Identifier" &&
        property.key.name === "kind" &&
        property.value.type === "Literal"
      )
        return String(property.value.value);
  }
  return "?";
};

const isUseState = (node: Node | null | undefined): boolean =>
  node?.type === "CallExpression" &&
  (nameOf(node.callee) === "useState" || nameOf(node.callee) === "useReducer");

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "A press says HQ's answer through the press door, never a dropped promise or a useState.",
    },
  },
  create(context) {
    const match = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"));
    if (match === null || TEST_PATH.test(match[1]!)) return {};
    const path = match[1]!;
    const report = (node: Node, summary: string, kind: string) => {
      if (node.type !== "CallExpression") return;
      const callee = context.sourceCode.text
        .slice(node.callee.start, node.callee.end)
        .replaceAll(/\s+/gu, "");
      const fingerprint = normalizeFingerprint(`${callee}(${intentKind(node)})`);
      const ledgered = ledger.has({ path, kind, fingerprint });
      if (ledgered && !shouldReportLedgered()) return;
      context.report({
        node,
        message: formatFindingMessage({
          ruleName: RULE_NAME,
          summary,
          kind,
          fingerprint,
          ledgered,
        }),
      });
    };
    const setters = new Set<string>();
    const frames: number[] = [];
    let nextFrame = 0;
    const withSetter = new Set<number>();
    const sends: { node: Node; frame: number | undefined }[] = [];
    const enter = () => {
      frames.push(nextFrame++);
    };
    const leave = () => {
      frames.pop();
    };
    return {
      FunctionDeclaration: enter,
      "FunctionDeclaration:exit": leave,
      FunctionExpression: enter,
      "FunctionExpression:exit": leave,
      ArrowFunctionExpression: enter,
      "ArrowFunctionExpression:exit": leave,
      VariableDeclarator: (node) => {
        if (node.id.type !== "ArrayPattern" || !isUseState(node.init)) return;
        const setter = node.id.elements[1];
        if (setter?.type === "Identifier") setters.add(setter.name);
      },
      UnaryExpression: (node) => {
        if (node.operator !== "void") return;
        const found = sendUnder(node.argument);
        if (found !== undefined && !found.kept) report(found.send, DROPPED, "dropped");
      },
      ExpressionStatement: (node) => {
        const found = sendUnder(node.expression);
        if (found !== undefined && !found.kept) report(found.send, DROPPED, "dropped");
      },
      CallExpression: (node) => {
        if (node.callee.type === "Identifier" && setters.has(node.callee.name))
          for (const frame of frames) withSetter.add(frame);
        if (isSend(node)) sends.push({ node, frame: frames.at(-1) });
      },
      "Program:exit": () => {
        for (const send of sends)
          if (send.frame !== undefined && withSetter.has(send.frame))
            report(send.node, HELD, "held");
      },
    };
  },
});
