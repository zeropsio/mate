import { defineRule, type ESTree } from "@oxlint/plugins";
import { plugin as shadcn, project } from "@shadcn/lint";
import { parseSync } from "oxc-parser";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "./exceptions.ts";

/**
 * Runs one of upstream's `@shadcn/lint` rules as a fork guard: the options upstream configures
 * are baked in, the rule scopes itself by path (the guard driver runs rules on every client
 * root), and each finding goes through the design-system exception ledger, so today's call
 * sites are fingerprinted exceptions rather than a blanket opt-out and a new one fails lint.
 */
export interface ShadcnGuardRuleConfig {
  /** The fork rule's name, which is also its ledger's file name. */
  readonly ruleName: string;
  /** The upstream rule inside `@shadcn/lint`. */
  readonly innerRuleName: keyof typeof shadcn.rules;
  /** Points the rule at a fixture ledger directory in tests. */
  readonly ledgerDirectoryEnv: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly inScope: (normalizedFilename: string) => boolean;
  readonly description: string;
  /** A finding the fork knows is correct where upstream's grammar cannot see why; dropped. */
  readonly accepts?: (data: Readonly<Record<string, unknown>>) => boolean;
}

const SHADCN_SETTINGS = { shadcn: { ui: "~/components/ui" } };

// Every place a JSX element can be named, and more: a comparison only adds a name nobody asks for.
const JSX_NAME = /<\s*([\p{ID_Continue}$]+)(?:\s*\.\s*([\p{ID_Continue}$]+))?/gu;
const SPECIFIER_TYPES = {
  Name: "ImportSpecifier",
  Default: "ImportDefaultSpecifier",
  NamespaceObject: "ImportNamespaceSpecifier",
} as const;

/**
 * The design component each JSX name of a source is, as the upstream rules resolve it. That is all
 * their findings take from the modules a file imports; the rest they read there words the message.
 */
export function shadcnComponentsIn(
  filename: string,
  source: string,
): ReadonlyArray<readonly [name: string, component: string]> {
  if (!/\.[jt]sx$/u.test(filename)) return [];
  const names = new Map(
    [...source.matchAll(JSX_NAME)].map(([, root = "", property]) => [
      property === undefined ? root : `${root}.${property}`,
      property === undefined
        ? { type: "JSXIdentifier", name: root }
        : {
            type: "JSXMemberExpression",
            object: { type: "JSXIdentifier", name: root },
            property: { type: "JSXIdentifier", name: property },
          },
    ]),
  );
  if (names.size === 0) return [];
  const tracker = project.componentTrackerFor(filename, SHADCN_SETTINGS);
  for (const { moduleRequest, entries } of parseSync(filename, source).module.staticImports)
    tracker.collectImport({
      source: { value: moduleRequest.value },
      specifiers: entries.map(({ importName, localName }) => ({
        type: SPECIFIER_TYPES[importName.kind],
        local: { name: localName.value },
        imported: { name: importName.name },
      })),
    });
  return [...names].flatMap(([name, node]) => {
    const component = tracker.resolve(node)?.component;
    return component === undefined ? [] : [[name, component] as const];
  });
}

const PLACEHOLDER = /\{\{\s*([\w$]+)\s*\}\}/gu;

const interpolate = (template: string, data: Readonly<Record<string, unknown>>): string =>
  template.replace(PLACEHOLDER, (match, key: string) =>
    Object.hasOwn(data, key) ? String(data[key] ?? "") : match,
  );

interface InnerDescriptor {
  readonly node?: ESTree.Node;
  readonly message?: string;
  readonly messageId?: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export const WEB_SOURCE_MARKER = "/apps/web/src/";
export const UI_SOURCE_MARKER = "/apps/web/src/components/ui/";

const normalizeGuardFilename = (filename: string): string => `/${filename.replaceAll("\\", "/")}`;

export const createShadcnGuardRule = (config: ShadcnGuardRuleConfig) => {
  const inner = shadcn.rules[config.innerRuleName];
  const innerMessages: Readonly<Record<string, string>> = inner.meta.messages;
  const ledger = loadExceptionLedger(
    config.ruleName,
    globalThis.process.env[config.ledgerDirectoryEnv],
  );

  return defineRule({
    meta: { type: "problem", docs: { description: config.description } },
    create(context) {
      if (!config.inScope(normalizeGuardFilename(context.filename))) return {};

      const report = (descriptor: InnerDescriptor) => {
        const node = descriptor.node;
        if (node === undefined) return;
        const data = descriptor.data ?? {};
        if (config.accepts?.(data) === true) return;
        const summary =
          descriptor.message ??
          (descriptor.messageId === undefined
            ? `${config.innerRuleName} finding`
            : interpolate(innerMessages[descriptor.messageId] ?? descriptor.messageId, data));
        const kind = node.type;
        // The component and the class name the finding, the normalized source pins where it sits.
        const fingerprint = normalizeFingerprint(
          `<${String(data.component ?? "")}> ${String(data.className ?? "")} in ${context.sourceCode.text.slice(node.start, node.end)}`,
        );
        const ledgered = ledger.has({ path: context.filename, kind, fingerprint });
        if (ledgered && !shouldReportLedgered()) return;
        context.report({
          node,
          message: formatFindingMessage({
            ruleName: config.ruleName,
            summary,
            kind,
            fingerprint,
            ledgered,
          }),
        });
      };

      // Exactly the context surface the upstream rules read; oxlint's own context keeps `report`,
      // `options` and `settings` non-configurable, so it cannot be wrapped in place.
      const innerContext = {
        physicalFilename: context.physicalFilename,
        getFilename: () => context.filename,
        cwd: context.cwd,
        sourceCode: context.sourceCode,
        options: [config.options],
        settings: SHADCN_SETTINGS,
        report,
      };
      return inner.create(innerContext);
    },
  });
};
