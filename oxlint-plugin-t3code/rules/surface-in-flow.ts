import { defineRule } from "@oxlint/plugins";

import { formatFindingMessage, loadExceptionLedger, shouldReportLedgered } from "../exceptions.ts";
import {
  DESIGN_SOURCE,
  isSurfaceModule,
  isWorkStateModule,
  WEB_SOURCE,
  webModuleGraph,
  webSourcePath,
  type WebModuleGraph,
} from "../kitModules.ts";

const RULE_NAME = "surface-in-flow";
const ledger = loadExceptionLedger(RULE_NAME);

export function surfacesWithoutFlow(graph: WebModuleGraph): ReadonlySet<string> {
  const flowImports = new Set<string>();
  const routeImports = new Set<string>();
  for (const path of graph.paths) {
    if (
      path.startsWith(DESIGN_SOURCE) &&
      (/(?:\.flow|Harness)\.tsx$/u.test(path) || isWorkStateModule(path))
    )
      for (const target of graph.importsOf(path)) flowImports.add(target);
    if (path.startsWith(`${WEB_SOURCE}routes/`))
      for (const target of graph.importsOf(path)) routeImports.add(target);
  }

  const reached = new Set<string>();
  const pending = [...flowImports];
  for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
    if (reached.has(path)) continue;
    reached.add(path);
    for (const target of graph.importsOf(path)) pending.push(target);
  }

  const missing = new Set<string>();
  for (const path of graph.paths) {
    if (!isSurfaceModule(path)) continue;
    const routeWithoutDirectFlow = routeImports.has(path) && !flowImports.has(path);
    if (!reached.has(path) || routeWithoutDirectFlow) missing.add(path);
  }
  return missing;
}

const findings = new WeakMap<WebModuleGraph, ReadonlySet<string>>();

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reach every surface from a flow, and name route surfaces directly." },
  },
  create(context) {
    const path = webSourcePath(context.filename);
    if (path === undefined || !isSurfaceModule(path)) return {};
    return {
      Program(node) {
        const graph = webModuleGraph(context.filename, path);
        let missing = findings.get(graph);
        if (missing === undefined) {
          missing = surfacesWithoutFlow(graph);
          findings.set(graph, missing);
        }
        if (!missing.has(path)) return;
        const kind = "surface";
        const fingerprint = "missing-flow";
        const ledgered = ledger.has({ path, kind, fingerprint });
        if (ledgered && !shouldReportLedgered()) return;
        context.report({
          node,
          message: formatFindingMessage({
            ruleName: RULE_NAME,
            kind,
            fingerprint,
            summary: `${path} is drawn by no flow: name it in a flow in apps/web/src/design`,
            ledgered,
          }),
        });
      },
    };
  },
});
