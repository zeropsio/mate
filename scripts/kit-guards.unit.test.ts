// @effect-diagnostics nodeBuiltinImport:off -- The guard cache's keys are read from a repository on disk.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";

import type { WebModuleGraph } from "@t3tools/oxlint-plugin-t3code/kitModules";
import { flowRenderViolation } from "@t3tools/oxlint-plugin-t3code/rules/flow-renders-only";
import { missingKitCoverage } from "@t3tools/oxlint-plugin-t3code/rules/kit-module-shown";
import { surfacesWithoutFlow } from "@t3tools/oxlint-plugin-t3code/rules/surface-in-flow";
import { repeatedTooltip } from "@t3tools/oxlint-plugin-t3code/rules/no-tooltip-repeat";
import { parseSync, Visitor } from "oxc-parser";
import {
  changedSurfacesWithoutFlow,
  newRootRows,
  retiredTokenSeeds,
} from "./check-guard-exceptions.ts";
import { graphGuardAnswers, guardCacheKey, makeGuardSourceHasher } from "./lib/guard-cache.ts";

function moduleGraph(edges: Readonly<Record<string, ReadonlyArray<string>>>): WebModuleGraph {
  return { paths: Object.keys(edges), importsOf: (path) => edges[path] ?? [] };
}

// witness: oxlint-plugin-t3code/rules/kit-module-shown.ts | const missingSection = !sections.has(path); → const missingSection = sections.has(path);
it("GA7: Every kit module is imported by a section and a playground; breaks: a component ships without a specimen or playground.", () => {
  const shown = "apps/web/src/components/ui/shown.tsx";
  const sectionOnly = "apps/web/src/components/ui/section-only.tsx";
  const playgroundOnly = "apps/web/src/components/ui/playground-only.tsx";
  const neither = "apps/web/src/components/ui/neither.tsx";
  const graph = moduleGraph({
    [shown]: [],
    [sectionOnly]: [],
    [playgroundOnly]: [],
    [neither]: [],
    "apps/web/src/kit/sections/example.tsx": [shown, sectionOnly],
    "apps/web/src/kit/playground/example.tsx": [shown, playgroundOnly],
  });

  expect(missingKitCoverage(graph)).toEqual(
    new Map([
      [sectionOnly, "playground"],
      [playgroundOnly, "section"],
      [neither, "section and playground"],
    ]),
  );
});

// witness: oxlint-plugin-t3code/rules/surface-in-flow.ts | const routeWithoutDirectFlow = routeImports.has(path) && !flowImports.has(path); → const routeWithoutDirectFlow = routeImports.has(path) && flowImports.has(path);
it("GA8: A flow reaches every surface and names every route surface directly; breaks: a page is counted because a flow shows one of its parts.", () => {
  const notReached = "apps/web/src/components/NotReached.tsx";
  const routedThroughAnother = "apps/web/src/components/RoutedThroughAnother.tsx";
  const routedDirectly = "apps/web/src/components/RoutedDirectly.tsx";
  const part = "apps/web/src/components/Part.tsx";
  const legacy = "apps/web/src/components/Legacy.tsx";
  const graph = moduleGraph({
    [notReached]: [],
    [routedThroughAnother]: [],
    [routedDirectly]: [part],
    [part]: [routedDirectly, routedThroughAnother],
    [legacy]: [],
    "apps/web/src/design/example.flow.tsx": [routedDirectly],
    "apps/web/src/design/legacyHarness.tsx": [legacy],
    "apps/web/src/routes/example.tsx": [routedThroughAnother, routedDirectly],
  });

  expect(surfacesWithoutFlow(graph)).toEqual(new Set([notReached, routedThroughAnother]));
});

// witness: oxlint-plugin-t3code/rules/flow-renders-only.ts | const forbidden = module.imports.find((entry) => !allowedImport(module.path, entry)); → const forbidden = module.imports.find((entry) => allowedImport(module.path, entry));
it("GA9: A flow names a component and its fixtures without importing decisions, mounting or reading the browser; breaks: a new flow duplicates product wiring.", () => {
  const flow = {
    path: "apps/web/src/design/example.flow.tsx",
    imports: [
      { source: "~/components/Example", target: "apps/web/src/components/Example.tsx" },
      { source: "./example.states", target: "apps/web/src/design/example.states.ts" },
    ],
    createsRoot: false,
    globalReads: [],
  };
  const logic = {
    source: "~/components/Example.logic",
    target: "apps/web/src/components/Example.logic.ts",
  };

  expect(flowRenderViolation(flow)).toBeUndefined();
  expect(
    flowRenderViolation({ ...flow, path: "apps/web/src/design/exampleHarness.tsx" })?.kind,
  ).toBe("module");
  expect(flowRenderViolation({ ...flow, imports: [...flow.imports, logic] })?.kind).toBe(
    "value-import",
  );
  expect(flowRenderViolation({ ...flow, createsRoot: true })?.kind).toBe("create-root");
  expect(flowRenderViolation({ ...flow, globalReads: ["location"] })?.kind).toBe("browser-global");
  expect(flowRenderViolation({ ...flow, globalReads: ["window"] })?.kind).toBe("browser-global");
  expect(
    flowRenderViolation({
      ...flow,
      imports: [
        { source: "@t3tools/contracts", names: ["EnvironmentId"] },
        { source: "@t3tools/shared/__fixtures__/examples" },
      ],
    }),
  ).toBeUndefined();
  expect(
    flowRenderViolation({
      ...flow,
      imports: [{ source: "@t3tools/contracts", names: ["MATE_ATTENTION_IDS_MAX"] }],
    })?.kind,
  ).toBe("value-import");
});

// witness: scripts/lib/guard-cache.ts | .update(JSON.stringify([context, path, content, graphInputs])) → .update(JSON.stringify([context, path, content]))
it("GA10: a guard whose answer reads other files is not reused when one of them changed; breaks: a flow is deleted and its surface still counts as shown", () => {
  const surface = "apps/web/src/components/Example.tsx";
  const flow = "apps/web/src/design/example.flow.tsx";
  const kitModule = "apps/web/src/components/ui/example.tsx";
  const section = "apps/web/src/kit/sections/example.tsx";
  const playground = "apps/web/src/kit/playground/example.tsx";
  const edges = {
    [surface]: [],
    [flow]: [surface],
    [kitModule]: [],
    [section]: [kitModule],
    [playground]: [kitModule],
  };
  const { [flow]: _flow, ...flowDeleted } = edges;
  const sectionDropsModule = { ...edges, [section]: [] };
  const key = (
    rule: "surface-in-flow" | "kit-module-shown",
    path: string,
    graph: typeof edges | typeof flowDeleted,
  ) => guardCacheKey("context", path, "source", graphGuardAnswers(rule, moduleGraph(graph))(path));

  expect(key("surface-in-flow", surface, flowDeleted)).not.toBe(
    key("surface-in-flow", surface, edges),
  );
  expect(key("kit-module-shown", kitModule, sectionDropsModule)).not.toBe(
    key("kit-module-shown", kitModule, edges),
  );
});

// witness: scripts/lib/guard-cache.ts | return (path) => JSON.stringify([rule, missing.has(path)]); → return () => JSON.stringify([rule, [...missing]]);
it("GA-GRAPHANSWER: a surface keeps its cached guard answer when only another surface's flow changes; breaks: every web edit relints all 1,127 kit and surface files, 27 s of a ship", () => {
  const shown = "apps/web/src/components/Shown.tsx";
  const other = "apps/web/src/components/Other.tsx";
  const flow = "apps/web/src/design/shown.flow.tsx";
  const otherFlow = "apps/web/src/design/other.flow.tsx";
  const edges = { [shown]: [], [other]: [], [flow]: [shown], [otherFlow]: [other] };
  const { [otherFlow]: _otherFlow, ...otherFlowDeleted } = edges;
  const answer = (graph: typeof edges | typeof otherFlowDeleted, path: string) =>
    graphGuardAnswers("surface-in-flow", moduleGraph(graph))(path);

  expect(answer(otherFlowDeleted, shown)).toBe(answer(edges, shown));
  expect(answer(otherFlowDeleted, other)).not.toBe(answer(edges, other));
});

// witness: scripts/lib/guard-cache.ts | const walksImports = (path: string) => PROTECTED_ROOTS.has(path) || isPureZone(path); → const walksImports = (_path: string) => true;
it("GA-IMPORTANSWER: An edit of an imported module keeps the importing file's guard key unless a rule walks its imports; breaks: one edit in a shared module has thousands of files linted again", () => {
  const cwd = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-key-"));
  const surface = "apps/web/src/components/Example.tsx";
  const row = "apps/web/src/components/Row.tsx";
  const words = "apps/web/src/words.ts";
  const projection = "packages/client-runtime/src/zerops/projections/example.ts";
  const fact = "packages/client-runtime/src/zerops/fact.ts";
  const write = (path: string, source: string) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(cwd, path)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(cwd, path), source);
  };
  try {
    write("apps/web/package.json", "{}");
    write("packages/client-runtime/package.json", "{}");
    write(
      surface,
      `import { word } from "../words"; import { Row } from "./Row";
      export const Example = () => <Row className="p-1">{word}</Row>;`,
    );
    write(row, `export const Row = (props) => <div {...props} />;`);
    write(words, `export const word = "one";`);
    write(projection, `import { fact } from "../fact"; export const example = fact;`);
    write(fact, `export const fact = 1;`);
    const keys = () => {
      const key = makeGuardSourceHasher(cwd, [surface, projection]);
      return { surface: key(surface).inputs, projection: key(projection).inputs };
    };
    const before = keys();
    write(words, `export const word = "two";`);
    write(row, `export const Row = (props) => <section {...props} />;`);
    write(fact, `export const fact = 2;`);
    const after = keys();
    expect(after.surface).toBe(before.surface);
    expect(after.projection).not.toBe(before.projection);
  } finally {
    NodeFS.rmSync(cwd, { recursive: true, force: true });
  }
});

// witness: scripts/check-guard-exceptions.ts | if (expires.startsWith("surface:") && changedPaths.has(path)) paths.add(path); → if (!expires.startsWith("surface:") && changedPaths.has(path)) paths.add(path);
it("GA11: A diff that changes a surface no flow draws removes its ledger entry; breaks: a surface is restyled and the kit still does not show it", () => {
  const surface = { path: "apps/web/src/components/Example.tsx", expires: "surface:example" };
  const coordinator = {
    path: "apps/web/src/components/Coordinator.tsx",
    expires: "surface-in-flow",
  };
  const entries = [surface, coordinator];

  expect(changedSurfacesWithoutFlow([...entries, surface], new Set([surface.path]))).toEqual([
    surface.path,
  ]);
  expect(changedSurfacesWithoutFlow([coordinator], new Set([surface.path]))).toEqual([]);
  expect(changedSurfacesWithoutFlow(entries, new Set([coordinator.path]))).toEqual([]);
  expect(
    changedSurfacesWithoutFlow(entries, new Set(["apps/web/src/components/Shown.tsx"])),
  ).toEqual([]);
});

// witness: scripts/check-guard-exceptions.ts | return entries.filter((entry) => !retired.has(entry.fingerprint)); → return entries.filter((entry) => retired.has(entry.fingerprint));
it("GA50: The retired-mechanism ledger admits new exceptions only for a token its base list does not retire yet; breaks: a new chat surface draws the retired work card and buys a ledger entry", () => {
  const entry = (fingerprint: string) => ({
    path: "apps/web/src/components/chat/Example.tsx",
    kind: "retired-token",
    fingerprint,
    owner: "design: work card",
    reason: "Existing use of the retired anatomy.",
    expires: "no-retired-mechanism",
  });
  const baseList = `[
    { token: "useOldReader", family: "work", reason: "the data layer reads it" },
    { token: '"mate:account"', family: "sign-in/session", reason: "no caller" },
  ]`;
  expect(
    retiredTokenSeeds(
      [entry("useOldReader"), entry('"mate:account"'), entry("<WorkCard")],
      baseList,
    ),
  ).toEqual([entry("<WorkCard")]);
});

// witness: oxlint-plugin-t3code/rules/no-tooltip-repeat.ts | const plain = (text: string) => text.replaceAll(/\s+/gu, " ").trim().toLowerCase(); → const plain = (text: string) => text;
it("GA40: A tooltip that only says its press's visible words again, in any case or spacing, is refused, while one that says where the press leads, adds its key, stands over an icon press whose name only a screen reader reads, or opens on its owner's own condition passes; breaks: the pill's Board press lands a tooltip that says \"board\" over its word Board", () => {
  const repeats = [
    "<Tooltip><TooltipTrigger render={<Button />}>Board</TooltipTrigger><TooltipPopup>board</TooltipPopup></Tooltip>",
    '<Tooltip><TooltipTrigger render={<Button>{label}</Button>} /><TooltipPopup side="top">{label}</TooltipPopup></Tooltip>',
    "<Tooltip><><TooltipTrigger>Open  site</TooltipTrigger><TooltipPopup>Open site</TooltipPopup></></Tooltip>",
  ];
  const passes = [
    "<Tooltip><TooltipTrigger>Board</TooltipTrigger><TooltipPopup>Board: all tasks of this project</TooltipPopup></Tooltip>",
    '<Tooltip><TooltipTrigger>Search</TooltipTrigger><TooltipPopup shortcut="⌘K">Search</TooltipPopup></Tooltip>',
    '<Tooltip><TooltipTrigger render={<Button />}><PlusIcon /><span className="sr-only">Add</span></TooltipTrigger><TooltipPopup>Add</TooltipPopup></Tooltip>',
    "<Tooltip><TooltipTrigger render={children} /><TooltipPopup>{said}</TooltipPopup></Tooltip>",
    "<Tooltip open={cut}><TooltipTrigger>{text}</TooltipTrigger><TooltipPopup>{text}</TooltipPopup></Tooltip>",
  ];
  const refused = (tooltip: string) => {
    const source = `const tooltip = (${tooltip});`;
    const { program, errors } = parseSync("tooltip.tsx", source);
    expect(errors).toEqual([]);
    let found = false;
    new Visitor({
      JSXElement: (node) => {
        found ||= repeatedTooltip(node as never, source) !== undefined;
      },
    }).visit(program);
    return found;
  };

  expect(repeats.map(refused)).toEqual([true, true, true]);
  expect(passes.map(refused)).toEqual([false, false, false, false, false]);
});

// witness: scripts/check-guard-exceptions.ts |   return entries.filter((entry) => !roots.some((root) => entry.path.startsWith(root))); →   return entries.filter((entry) => roots.some((root) => entry.path.startsWith(root)));
it("GA-NEW-ROOT-ROWS: A failure ledger admits rows only under a directory its base's rule does not guard yet, and a root list it cannot read is refused; breaks: a change adds a read that turns unreadable into empty under a scanned root and buys a ledger row", () => {
  const row = (path: string) => ({
    path,
    kind: "failure-to-empty",
    fingerprint: "?? []",
    owner: "reads",
    reason: "Unread resembles none.",
    expires: "no-failure-to-empty",
  });
  const baseRule = [
    'const SERVER_ROOT = "apps/server/src/zerops/";',
    'const GUARDED_ROOTS = ["apps/web/src/", SERVER_ROOT] as const;',
    'for (const root of ["apps/web/src/", "packages/client-runtime/src/"]) {}',
  ].join("\n");
  const scanned = row("apps/web/src/components/List.tsx");
  const server = row("apps/server/src/zerops/reads.ts");
  const enrolled = row("packages/client-runtime/src/data/reads.ts");
  expect(newRootRows(baseRule, [scanned, server, enrolled])).toEqual([enrolled]);
  const unreadable = baseRule.replace('const SERVER_ROOT = "apps/server/src/zerops/";', "");
  expect(() => newRootRows(unreadable, [server])).toThrow("SERVER_ROOT");
  expect(() => newRootRows("const ROOTS = [];", [server])).toThrow("GUARDED_ROOTS");
});
