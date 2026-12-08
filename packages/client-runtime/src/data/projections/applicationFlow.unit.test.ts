import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import type { OrganizationRef } from "../../zerops/data/types.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { readsOfState } from "../store.ts";
import { applicationFlow } from "./applicationFlow.ts";

const key = {
  organization: { kind: "organization", organizationId: "org" } as unknown as OrganizationRef,
  appId: "shop",
  hqAddress: "https://hq.test",
  viewer: { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" },
};

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | if (targeted.has(projectId)) return []; → if (!targeted.has(projectId)) return [];
it("PJ292: An application's flow draws each Stage and Production HQ records as one stop with its project's status, and a project HQ places as a Stage that no environment targets as a stop of its own, Stages first; breaks: the menu and the projects page draw a Production twice, or lose a Stage HQ placed before it recorded its environment", () => {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "prod", name: "Shop - Production", status: "ACTIVE" },
    { id: "stage", name: "Shop - Stage", status: "ACTIVE" },
  ]);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [
            { projectId: "prod", name: "Production", kind: "production", mate: null },
            { projectId: "stage", name: "Stage", kind: "stage", mate: null },
          ],
          environments: [
            {
              name: "production",
              tier: "production",
              id: HqEnvironmentId.make("env-prod"),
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
      ],
    },
  });
  const flow = applicationFlow.derive(readsOfState(store.state()), key);
  expect(flow.stops.map(({ id, tier, projectStatus }) => ({ id, tier, projectStatus }))).toEqual([
    { id: "stage", tier: "stage", projectStatus: "ACTIVE" },
    { id: "env-prod", tier: "production", projectStatus: "ACTIVE" },
  ]);
  registry.dispose();
});
