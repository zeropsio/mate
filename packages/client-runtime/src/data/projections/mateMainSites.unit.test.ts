import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { mateMainSitesOf } from "./work/index.ts";

const orgId = "org";
const main = {
  slot: "main",
  repo: "app",
  part: "appstage",
  host: "appstage",
  commit: null,
  address: "https://appstage-1df2-3000.prg1.zerops.app",
  state: "running",
} as const;

// witness: packages/client-runtime/src/data/projections/work/index.ts | reading: parts.kind === "unknown" && read.coverage(matePartsScope(orgId)) !== "complete", → reading: parts.kind === "unknown",
it("PJ-MATEMAINREAD: A Mate's main's previews are reading only while HQ's runs reports may still come; once its list is whole, a Mate it names no main's preview for has none yet; breaks: a Mate's Sites stay loading for good, or say it has no main's preview before HQ's list came", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const of = (mateProjectId: string) => {
    const shown = registry.get(
      store.data.project(mateMainSitesOf, { orgId, appId: "shop", mateProjectId }),
    );
    return [shown.reading, shown.sites?.changed.map((part) => part.address?.host)];
  };
  expect(of("lark")).toEqual([true, undefined]);
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [],
      ungrouped: [
        {
          projectId: "lark",
          name: "Lark",
          mate: { face: "", runs: { at: "2026-12-13T09:00:00Z", runs: [main] } },
        },
      ],
    },
  });
  expect([of("lark"), of("wren")]).toEqual([
    [false, ["appstage-1df2-3000.prg1.zerops.app"]],
    [false, undefined],
  ]);
});
