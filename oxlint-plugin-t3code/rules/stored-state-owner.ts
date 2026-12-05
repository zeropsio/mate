import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";
import { getPropertyName, unwrapExpression } from "../utils.ts";

const RULE_NAME = "stored-state-owner";
const OWNER_PATH = "apps/web/src/lib/storedState.ts";
const SOURCE_PATH = /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench)\.[cm]?[jt]sx?$)/u;
const MIDDLEWARE = "zustand/middleware";
const LEGACY_MODULE = /(?:^|\/)useLocalStorage(?:\.[cm]?[jt]sx?)?$/u;
const LEGACY_READERS: ReadonlySet<string> = new Set(["useLocalStorage", "getLocalStorageItem"]);
const STORAGES: ReadonlySet<string> = new Set([
  "localStorage",
  "sessionStorage",
  "accountLocalStorage",
]);
const ledger = loadExceptionLedger(RULE_NAME);

const memberName = (node: ESTree.MemberExpression): string | undefined =>
  node.computed && node.property.type !== "Literal"
    ? undefined
    : Option.getOrUndefined(getPropertyName(node.property));

function isBrowserStorage(node: ESTree.Node): boolean {
  const expression = Option.getOrUndefined(unwrapExpression(node));
  switch (expression?.type) {
    case "Identifier":
      return STORAGES.has(expression.name);
    case "MemberExpression": {
      const name = memberName(expression);
      return name !== undefined && STORAGES.has(name);
    }
    case "ConditionalExpression":
      return isBrowserStorage(expression.consequent) || isBrowserStorage(expression.alternate);
    case "LogicalExpression":
      return isBrowserStorage(expression.left) || isBrowserStorage(expression.right);
    default:
      return false;
  }
}

const isLegacyReader = (name: ESTree.Node): boolean => {
  const imported = Option.getOrUndefined(getPropertyName(name));
  return imported !== undefined && LEGACY_READERS.has(imported);
};

const importsAllReaders = (source: string): boolean =>
  source === MIDDLEWARE || LEGACY_MODULE.test(source);

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Decode browser-stored state through its owner." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || path === OWNER_PATH || TEST_PATH.test(path)) return {};

    const report = (node: ESTree.Node) => {
      const kind = node.type;
      const fingerprint = normalizeFingerprint(context.sourceCode.getText(node));
      const ledgered = ledger.has({ path, kind, fingerprint });
      if (ledgered && !shouldReportLedgered()) return;
      context.report({
        node,
        message: formatFindingMessage(
          {
            ruleName: RULE_NAME,
            summary: "Use storedStore or storedValue from apps/web/src/lib/storedState.ts.",
            kind,
            fingerprint,
            ledgered,
          },
          { suggestException: false },
        ),
      });
    };

    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (
          source === MIDDLEWARE ||
          node.specifiers.some((specifier) =>
            specifier.type === "ImportSpecifier"
              ? isLegacyReader(specifier.imported)
              : specifier.type === "ImportNamespaceSpecifier" && LEGACY_MODULE.test(source),
          )
        ) {
          report(node);
        }
      },
      ImportExpression(node) {
        const source = node.source;
        if (
          source.type === "Literal" &&
          typeof source.value === "string" &&
          importsAllReaders(source.value)
        ) {
          report(node);
        }
      },
      ExportAllDeclaration(node) {
        if (importsAllReaders(node.source.value)) report(node);
      },
      ExportNamedDeclaration(node) {
        if (
          node.source !== null &&
          (node.source.value === MIDDLEWARE ||
            node.specifiers.some((specifier) => isLegacyReader(specifier.local)))
        ) {
          report(node);
        }
      },
      MemberExpression(node) {
        if (memberName(node) !== "getItem" || !isBrowserStorage(node.object)) return;
        const parent = node.parent;
        report(parent?.type === "CallExpression" && parent.callee === node ? parent : node);
      },
    };
  },
});
