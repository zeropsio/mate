import { expect, it } from "vite-plus/test";

import type { WebModuleGraph } from "@t3tools/oxlint-plugin-t3code/kitModules";
import { missingKitCoverage } from "@t3tools/oxlint-plugin-t3code/rules/kit-module-shown";
import { surfacesWithoutFlow } from "@t3tools/oxlint-plugin-t3code/rules/surface-in-flow";
import { guardCacheKey, hashGuardGraphSources } from "./lib/guard-cache.ts";

function moduleGraph(edges: Readonly<Record<string, ReadonlyArray<string>>>): WebModuleGraph {
  return { paths: Object.keys(edges), importsOf: (path) => edges[path] ?? [] };
}

// witness: oxlint-plugin-t3code/rules/kit-module-shown.ts | const missingSection = !sections.has(path); → const missingSection = sections.has(path);
it("GA+1: Every kit module is imported by a section and a playground; breaks: a component ships without a specimen or playground.", () => {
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
it("GA+2: A flow reaches every surface and names every route surface directly; breaks: a page is counted because a flow shows one of its parts.", () => {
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

// witness: scripts/lib/guard-cache.ts | .update(JSON.stringify([context, path, content, graphInputs])) → .update(JSON.stringify([context, path, content]))
it("GA+4: a guard whose answer reads other files is not reused when one of them changed; breaks: a flow is deleted and its surface still counts as shown", () => {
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
