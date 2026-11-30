import { defineRule } from "@oxlint/plugins";

import { formatFindingMessage, loadExceptionLedger, shouldReportLedgered } from "../exceptions.ts";
import {
  isKitModule,
  KIT_PLAYGROUNDS,
  KIT_SECTIONS,
  webModuleGraph,
  webSourcePath,
  type WebModuleGraph,
} from "../kitModules.ts";

const RULE_NAME = "kit-module-shown";
const ledger = loadExceptionLedger(RULE_NAME);

type MissingCoverage = "section" | "playground" | "section and playground";

export function missingKitCoverage(graph: WebModuleGraph): ReadonlyMap<string, MissingCoverage> {
  const sections = new Set<string>();
  const playgrounds = new Set<string>();
  for (const path of graph.paths) {
    if (path.startsWith(KIT_SECTIONS))
      for (const target of graph.importsOf(path)) sections.add(target);
    if (path.startsWith(KIT_PLAYGROUNDS))
      for (const target of graph.importsOf(path)) playgrounds.add(target);
  }

  const missing = new Map<string, MissingCoverage>();
  for (const path of graph.paths) {
    if (!isKitModule(path)) continue;
    const missingSection = !sections.has(path);
    const missingPlayground = !playgrounds.has(path);
    if (missingSection) missing.set(path, missingPlayground ? "section and playground" : "section");
    else if (missingPlayground) missing.set(path, "playground");
  }
  return missing;
}

const findings = new WeakMap<WebModuleGraph, ReadonlyMap<string, MissingCoverage>>();

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Show every kit module in a section and a playground." },
  },
  create(context) {
    const path = webSourcePath(context.filename);
    if (path === undefined || !isKitModule(path)) return {};
    return {
      Program(node) {
        const graph = webModuleGraph(context.filename, path);
        let missing = findings.get(graph);
        if (missing === undefined) {
          missing = missingKitCoverage(graph);
          findings.set(graph, missing);
        }
        const fingerprint = missing.get(path);
        if (fingerprint === undefined) return;
        const kind = "kit-module";
        const ledgered = ledger.has({ path, kind, fingerprint });
        if (ledgered && !shouldReportLedgered()) return;
        context.report({
          node,
          message: formatFindingMessage({
            ruleName: RULE_NAME,
            kind,
            fingerprint,
            summary: `${path} is missing its ${fingerprint}: import it in the kit's ${fingerprint}.`,
            ledgered,
          }),
        });
      },
    };
  },
});
