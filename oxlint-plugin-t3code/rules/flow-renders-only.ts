// @effect-diagnostics nodeBuiltinImport:off -- Resolve relative imports of workspace fixtures.
import * as NodePath from "node:path";
import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Contracts from "@t3tools/contracts";
import * as RelayContracts from "@t3tools/contracts/relay";
import * as SettingsContracts from "@t3tools/contracts/settings";
import * as Schema from "effect/Schema";

import { formatFindingMessage, loadExceptionLedger, shouldReportLedgered } from "../exceptions.ts";
import {
  DESIGN_SOURCE,
  DESIGN_WORK,
  isWorkStateModule,
  WEB_SOURCE,
  webModuleGraph,
  webSourcePath,
} from "../kitModules.ts";

const RULE_NAME = "flow-renders-only";
const ledger = loadExceptionLedger(RULE_NAME);
const mountModules = new Set(["mount.tsx", "harnessPage.ts", "harnessKit.tsx"]);
const flowModules = /\.(?:flow\.tsx|states\.ts|fixtures\.tsx?)$/u;
const workModules = new Set([`${DESIGN_SOURCE}workHarness.tsx`, `${DESIGN_WORK}fixtures.ts`]);
const contractExports = new Map<string, Readonly<Record<string, unknown>>>([
  ["@t3tools/contracts", Contracts],
  ["@t3tools/contracts/relay", RelayContracts],
  ["@t3tools/contracts/settings", SettingsContracts],
]);
const browserGlobals = new Set([
  "window",
  "location",
  "document",
  "history",
  "localStorage",
  "sessionStorage",
  "navigator",
  "self",
  "globalThis",
]);

interface FlowImport {
  readonly source: string;
  readonly target?: string | undefined;
  readonly names?: ReadonlyArray<string>;
}

interface FlowModule {
  readonly path: string;
  readonly imports: ReadonlyArray<FlowImport>;
  readonly createsRoot: boolean;
  readonly globalReads: ReadonlyArray<string>;
}

function isFixtureImport(path: string, source: string): boolean {
  const packagePath = source.startsWith(".")
    ? NodePath.posix.join(NodePath.posix.dirname(path), source)
    : source;
  return (
    /^(?:@t3tools|packages)\/[^/]+\//u.test(packagePath) &&
    /(?:\/(?:__fixtures__|fixtures)(?:\/|$)|\.fixtures(?:\.[cm]?[jt]sx?)?$)/u.test(packagePath)
  );
}

function allowedImport(path: string, { source, target, names }: FlowImport): boolean {
  if (isFixtureImport(path, source)) return true;
  const exports = contractExports.get(source);
  if (exports !== undefined) {
    return (
      names !== undefined &&
      names.length > 0 &&
      names.every((name) => Schema.isSchema(exports[name]))
    );
  }
  return (
    target?.startsWith(DESIGN_SOURCE) === true ||
    (target?.startsWith(`${WEB_SOURCE}components/`) === true &&
      /\.[jt]sx$/u.test(target) &&
      !/\.logic\.[jt]sx$/u.test(target))
  );
}

interface FlowViolation {
  readonly kind: "module" | "value-import" | "create-root" | "browser-global";
  readonly fingerprint: string;
  readonly summary: string;
}

export function flowRenderViolation(module: FlowModule): FlowViolation | undefined {
  if (
    !(
      flowModules.test(module.path) ||
      workModules.has(module.path) ||
      isWorkStateModule(module.path)
    )
  ) {
    return {
      kind: "module",
      fingerprint: "legacy-module",
      summary: `${module.path} is a hand-written design module: use a flow, its states or its fixtures.`,
    };
  }
  const forbidden = module.imports.find((entry) => !allowedImport(module.path, entry));
  if (forbidden !== undefined) {
    return {
      kind: "value-import",
      fingerprint: forbidden.source,
      summary: `A flow cannot import ${forbidden.source}: name a component and pass it fixture data.`,
    };
  }
  if (module.createsRoot) {
    return {
      kind: "create-root",
      fingerprint: "createRoot",
      summary: "Mount a flow through defineFlow and let the design page create the root.",
    };
  }
  const global = module.globalReads.find((name) => browserGlobals.has(name));
  if (global !== undefined) {
    return {
      kind: "browser-global",
      fingerprint: global,
      summary: `A flow cannot read ${global}: give defineFlow the state and its fixture.`,
    };
  }
}

const bindingName = (
  name: ESTree.ImportSpecifier["imported"] | ESTree.ExportSpecifier["local"],
): string => (name.type === "Identifier" ? name.name : name.value);

function isRootCall({ callee }: ESTree.CallExpression): boolean {
  if (callee.type === "Identifier") return callee.name === "createRoot";
  if (callee.type !== "MemberExpression") return false;
  const { property, computed } = callee;
  return computed
    ? property.type === "Literal" && property.value === "createRoot"
    : property.type === "Identifier" && property.name === "createRoot";
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "A design flow names a component and its fixtures and decides nothing." },
  },
  create(context) {
    const path = webSourcePath(context.filename);
    if (path === undefined || !path.startsWith(DESIGN_SOURCE)) return {};
    if (mountModules.has(path.slice(DESIGN_SOURCE.length))) return {};

    const report = (node: ESTree.Node, violation: FlowViolation) => {
      const { kind, fingerprint, summary } = violation;
      const ledgered = kind === "module" && ledger.has({ path, kind, fingerprint });
      if (ledgered && !shouldReportLedgered()) return;
      context.report({
        node,
        message: formatFindingMessage({
          ruleName: RULE_NAME,
          kind,
          fingerprint,
          summary,
          ledgered,
        }),
      });
    };
    const legacy = flowRenderViolation({ path, imports: [], createsRoot: false, globalReads: [] });
    if (legacy !== undefined) return { Program: (node) => report(node, legacy) };

    const imports: FlowImport[] = [];
    let createsRoot = false;
    const addImport = (source: string, names: ReadonlyArray<string>) => {
      const target = webModuleGraph(context.filename, path).resolve(path, source);
      imports.push({ source, target, names });
    };
    return {
      ImportDeclaration(node) {
        if (node.importKind === "type") return;
        const values = node.specifiers.filter(
          (specifier) => specifier.type !== "ImportSpecifier" || specifier.importKind !== "type",
        );
        if (values.length > 0 || node.specifiers.length === 0)
          addImport(
            node.source.value,
            values.map((specifier) =>
              specifier.type === "ImportSpecifier" ? bindingName(specifier.imported) : "*",
            ),
          );
      },
      ImportExpression(node) {
        const { source } = node;
        addImport(
          source.type === "Literal" && typeof source.value === "string"
            ? source.value
            : "a computed import",
          ["*"],
        );
      },
      ExportAllDeclaration(node) {
        if (node.exportKind !== "type") addImport(node.source.value, ["*"]);
      },
      ExportNamedDeclaration(node) {
        if (node.source === null || node.exportKind === "type") return;
        const names = node.specifiers
          .filter((specifier) => specifier.exportKind !== "type")
          .map((specifier) => bindingName(specifier.local));
        if (names.length > 0 || node.specifiers.length === 0) addImport(node.source.value, names);
      },
      CallExpression(node) {
        if (isRootCall(node)) createsRoot = true;
      },
      "Program:exit"(node) {
        const globalReads =
          context.sourceCode.scopeManager.globalScope?.through
            .filter((reference) => reference.isRead())
            .map(({ identifier }) => identifier.name) ?? [];
        const violation = flowRenderViolation({ path, imports, createsRoot, globalReads });
        if (violation !== undefined) report(node, violation);
      },
    };
  },
});
