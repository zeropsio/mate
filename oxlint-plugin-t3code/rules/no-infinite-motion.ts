import { defineRule, type ESTree, type Variable } from "@oxlint/plugins";
import * as Option from "effect/Option";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";
import {
  classAttributeName,
  createClassLikeMatcher,
  getPropertyName,
  resolveVariable,
  unwrapExpression,
} from "../utils.ts";

const RULE_NAME = "no-infinite-motion";
const LEDGER_DIRECTORY_ENV = "T3CODE_INFINITE_MOTION_LEDGER_DIRECTORY";
const WEB_SOURCE_MARKER = "/apps/web/src/";
const TEST_FILE_PATTERN = /\.(?:spec|test)\.[^/]+$/u;
const INFINITE_TOKEN_PATTERN = /(?:^|[^-_a-z0-9])infinite(?=$|[^-_a-z0-9])/iu;
const ARBITRARY_ANIMATION_PATTERN = /^animate-\[([^\]]+)\]$/iu;
const INFINITE_ANIMATION_CLASSES = new Set([
  "animate-spin",
  "animate-pulse",
  "animate-ping",
  "animate-bounce",
]);
export const PROTECTED_ROOTS = new Set([
  "apps/web/src/components/chat/AgentAdmissionExplanation.tsx",
  "apps/web/src/components/zerops/ZeropsOperationCard.tsx",
]);

const ledgerDirectory = globalThis.process.env[LEDGER_DIRECTORY_ENV];
const ledger = loadExceptionLedger(RULE_NAME, ledgerDirectory);

const sourcePath = (filename: string): string | undefined => {
  const normalized = `/${filename.replaceAll("\\", "/")}`;
  const markerIndex = normalized.lastIndexOf(WEB_SOURCE_MARKER);
  if (markerIndex !== -1)
    return `apps/web/src/${normalized.slice(markerIndex + WEB_SOURCE_MARKER.length)}`;
  return undefined;
};

const importedModuleEndsWith = (source: string, suffix: string): boolean =>
  source.replace(/\.[cm]?[jt]sx?$/u, "").endsWith(suffix);

const containsInfiniteAnimationClass = (value: string): boolean =>
  value.split(/\s+/u).some((token) => {
    const utility = token.split(":").at(-1)?.toLowerCase() ?? "";
    if (INFINITE_ANIMATION_CLASSES.has(utility)) return true;

    const arbitrary = ARBITRARY_ANIMATION_PATTERN.exec(utility);
    return arbitrary?.[1]?.split("_").some((part) => /^infinite$/iu.test(part)) ?? false;
  });

const staticStringValue = (node: unknown): string | undefined => {
  const expression = unwrapExpression(node);
  if (Option.isNone(expression)) return undefined;
  if (expression.value.type === "Literal" && typeof expression.value.value === "string") {
    return expression.value.value;
  }
  if (expression.value.type === "TemplateLiteral" && expression.value.expressions.length === 0) {
    return expression.value.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join("");
  }
  return undefined;
};

/**
 * Guards literal infinite-motion primitives at their semantic use sites. Without type or inter-file
 * data flow, class values that arrive through props and string composition such as
 * `className={"animate-" + "spin"}` remain gaps. Supported bindings intentionally exclude
 * default/barrel Spinner imports because that form is outside the component import contract.
 */
export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Reject continuous animation primitives unless an exact reviewed exception covers them.",
    },
  },
  create(context) {
    const path = sourcePath(context.filename);
    if (path === undefined || TEST_FILE_PATTERN.test(path)) return {};

    const spinnerComponents = new Set<Variable>();
    const reportedNodes = new WeakSet<ESTree.Node>();
    const isClassLike = createClassLikeMatcher(context);

    const isInsideJsxStyle = (node: ESTree.Node): boolean => {
      let current: ESTree.Node | null = node.parent;
      while (current !== null) {
        if (classAttributeName(current) === "style") return true;
        current = current.parent;
      }
      return false;
    };

    const report = (node: ESTree.Node, summary: string) => {
      if (reportedNodes.has(node)) return;
      reportedNodes.add(node);
      const kind = node.type;
      const fingerprint = normalizeFingerprint(context.sourceCode.text.slice(node.start, node.end));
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

    const checkClassLiteral = (node: ESTree.Node, value: string) => {
      if (!isClassLike(node) || !containsInfiniteAnimationClass(value)) return;
      report(node, "Use a finite or reviewed stepped animation instead of an infinite utility.");
    };

    return {
      ImportDeclaration(node) {
        if (node.importKind === "type") return;
        const declaredVariables = context.sourceCode.getDeclaredVariables(node);

        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier" && specifier.importKind === "type") continue;
          const variable = declaredVariables.find(
            (candidate) => candidate.name === specifier.local.name,
          );
          if (variable === undefined) continue;

          const importedName =
            specifier.type === "ImportSpecifier"
              ? Option.getOrUndefined(getPropertyName(specifier.imported))
              : undefined;

          if (
            specifier.type === "ImportSpecifier" &&
            importedName === "Spinner" &&
            importedModuleEndsWith(node.source.value, "/ui/spinner")
          ) {
            spinnerComponents.add(variable);
          }
        }
      },
      VariableDeclarator(node) {
        if (
          node.parent.type !== "VariableDeclaration" ||
          node.parent.kind !== "const" ||
          node.id.type !== "Identifier"
        ) {
          return;
        }
        const initializer = unwrapExpression(node.init);
        if (
          Option.isNone(initializer) ||
          initializer.value.type !== "Literal" ||
          typeof initializer.value.value !== "string" ||
          !containsInfiniteAnimationClass(initializer.value.value)
        ) {
          return;
        }
        const bindingName = node.id.name;
        const variable = context.sourceCode
          .getDeclaredVariables(node)
          .find((candidate) => candidate.name === bindingName);
        if (variable?.references.some((reference) => isClassLike(reference.identifier)) === true) {
          report(
            initializer.value,
            "Use a finite or reviewed stepped animation instead of an infinite utility.",
          );
        }
      },
      JSXOpeningElement(node) {
        if (!PROTECTED_ROOTS.has(path) || node.name.type !== "JSXIdentifier") return;
        const variable = resolveVariable(context, node.name);
        if (variable === undefined || !spinnerComponents.has(variable)) return;
        report(
          node,
          "Protected Zerops roots must render a finite status phrase instead of Spinner.",
        );
      },
      Property(node) {
        if (!isInsideJsxStyle(node)) return;
        const key = Option.getOrUndefined(getPropertyName(node.key));
        const value = staticStringValue(node.value);
        if (value === undefined) return;
        const infinite =
          (key === "animationIterationCount" && /^infinite$/iu.test(value.trim())) ||
          (key === "animation" && INFINITE_TOKEN_PATTERN.test(value));
        if (infinite) {
          report(
            node,
            "Replace an infinite inline animation with finite or reviewed stepped motion.",
          );
        }
      },
      Literal(node) {
        if (typeof node.value === "string") checkClassLiteral(node, node.value);
      },
      TemplateElement(node) {
        checkClassLiteral(node, node.value.cooked ?? node.value.raw);
      },
    };
  },
});
