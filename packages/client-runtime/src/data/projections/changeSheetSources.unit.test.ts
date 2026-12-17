import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { readsOfState } from "../store.ts";
import { changeSheetSourcesOf } from "./work/changeSheet.ts";

const viewer = { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" };

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | ...(appProduction === undefined ? {} : { appProduction }), → ...(appProduction !== undefined ? {} : { appProduction }),
it("PJ-SHEETPRODUCTION: A change's sheet reads its application's Production from the application's environments, as its card in the conversation does; breaks: a merged setup change's sheet says Merged three times and never where it goes", () => {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "prod", name: "Shop - Production", status: "ACTIVE" },
  ]);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [{ projectId: "prod", name: "Production", kind: "production", mate: null }],
          environments: [
            {
              name: "production",
              tier: "production",
              id: HqEnvironmentId.make("prod"),
              target: { kind: "zerops", projectId: ProjectId.make("prod") },
              sources: ["release"],
              order: 1,
              keyHeld: true,
              keyInvalid: false,
              jobs: [],
              release: null,
              birth: null,
            },
          ],
        },
        { id: "other", name: "Other", projects: [], environments: [] },
      ],
    },
  });
  const production = (appId: string) =>
    changeSheetSourcesOf(readsOfState(store.state()), {
      orgId: "org",
      appId,
      mateProjectId: "mate",
      number: 15,
      viewer,
    }).appProduction;
  expect([production("shop"), production("other")]).toEqual(["stands", "none"]);
  store.close();
  registry.dispose();
});
