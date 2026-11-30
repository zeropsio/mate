import { expect, it } from "vite-plus/test";

import type { WebModuleGraph } from "@t3tools/oxlint-plugin-t3code/kitModules";
import { flowRenderViolation } from "@t3tools/oxlint-plugin-t3code/rules/flow-renders-only";
import { missingKitCoverage } from "@t3tools/oxlint-plugin-t3code/rules/kit-module-shown";
import { surfacesWithoutFlow } from "@t3tools/oxlint-plugin-t3code/rules/surface-in-flow";
import { changedSurfacesWithoutFlow } from "./check-guard-exceptions.ts";
import { guardCacheKey, hashGuardGraphSources } from "./lib/guard-cache.ts";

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
  const sources = new Map([
    [surface, "surface"],
    [flow, "flow"],
    [kitModule, "kit module"],
    [section, "section"],
  ]);
  const flowDeleted = new Map(sources);
  flowDeleted.delete(flow);
  const sectionChanged = new Map(sources).set(section, "changed");

  const surfaceInputs = hashGuardGraphSources("surface-in-flow", sources);
  const newSurfaceInputs = hashGuardGraphSources("surface-in-flow", flowDeleted);
  expect(guardCacheKey("context", surface, "surface", surfaceInputs)).not.toBe(
    guardCacheKey("context", surface, "surface", newSurfaceInputs),
  );
  const kitInputs = hashGuardGraphSources("kit-module-shown", sources);
  const newKitInputs = hashGuardGraphSources("kit-module-shown", sectionChanged);
  expect(guardCacheKey("context", kitModule, "kit module", kitInputs)).not.toBe(
    guardCacheKey("context", kitModule, "kit module", newKitInputs),
  );
  expect(hashGuardGraphSources("kit-module-shown", flowDeleted)).toBe(kitInputs);
});

// witness: scripts/check-guard-exceptions.ts | if (expires !== "never" && changedPaths.has(path)) paths.add(path); → if (expires === "never" && changedPaths.has(path)) paths.add(path);
it("GA11: A diff that changes a surface no flow draws removes its ledger entry; breaks: a surface is restyled and the kit still does not show it", () => {
  const surface = { path: "apps/web/src/components/Example.tsx", expires: "surface:example" };
  const coordinator = { path: "apps/web/src/components/Coordinator.tsx", expires: "never" };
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
