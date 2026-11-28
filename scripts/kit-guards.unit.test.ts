import { expect, it } from "vite-plus/test";

import type { WebModuleGraph } from "@t3tools/oxlint-plugin-t3code/kitModules";
import { missingKitCoverage } from "@t3tools/oxlint-plugin-t3code/rules/kit-module-shown";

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
