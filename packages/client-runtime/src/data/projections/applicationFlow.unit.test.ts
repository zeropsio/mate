import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import type { OrganizationRef } from "../../zerops/data/types.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { readsOfState } from "../store.ts";
import { PROJECTS_SERVICES } from "../families/service.ts";
import { PROJECT_VERSIONS, PROJECTS_VERSIONS } from "../families/version.ts";
import { applicationFlow, applicationsReads, versionsAsSet } from "./applicationFlow.ts";

const key = {
  organization: { kind: "organization", organizationId: "org" } as unknown as OrganizationRef,
  appId: "shop",
  hqAddress: "https://hq.test",
  viewer: { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" },
};

/** The shop: a Production HQ records and a Stage HQ only places, both active. */
function mountShop(gone: ReadonlyArray<{ id: string; tier: "production"; since: string }> = []) {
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
          ...(gone.length === 0 ? {} : { goneEnvironments: gone }),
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
  return { registry, store };
}

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | if (targeted.has(projectId)) return []; → if (!targeted.has(projectId)) return [];
it("PJ292: An application's flow draws each Stage and Production HQ records as one stop with its project's status, and a project HQ places as a Stage that no environment targets as a stop of its own, Stages first; breaks: the menu and the projects page draw a Production twice, or lose a Stage HQ placed before it recorded its environment", () => {
  const { registry, store } = mountShop();
  const flow = applicationFlow.derive(readsOfState(store.state()), key);
  expect(flow.stops.map(({ id, tier, projectStatus }) => ({ id, tier, projectStatus }))).toEqual([
    { id: "stage", tier: "stage", projectStatus: "ACTIVE" },
    { id: "env-prod", tier: "production", projectStatus: "ACTIVE" },
  ]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | .filter(({ projectId }) => gone === undefined || projectId !== gone.id) → .filter(() => true)
it("PJ-GONESTOP: A Production HQ holds as gone is no stop of the flow, though its environment is still listed, and the flow says since when it is gone; breaks: a production deleted in Zerops reads Not live yet with Put it live on the project page", () => {
  const { registry, store } = mountShop([
    { id: "prod", tier: "production", since: "2026-12-12T17:50:58.593Z" },
  ]);
  const flow = applicationFlow.derive(readsOfState(store.state()), key);
  expect({ stops: flow.stops.map(({ id }) => id), gone: flow.gone }).toEqual({
    stops: ["stage"],
    gone: { since: "2026-12-12T17:50:58.593Z" },
  });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | return stop === null ? [] : [stop]; → return [];
it("PJ-STOPS: The applications a menu draws have their stops' services and active versions each read as one listing of the set, each project a Stage or Production HQ records targets or HQ places; breaks: the open asks one listing per project, or the menu's tag never reads a place's services and never says it is down", () => {
  const { registry, store } = mountShop();
  expect(applicationsReads.derive(readsOfState(store.state()), [key])).toEqual([
    { family: "service", listing: PROJECTS_SERVICES, ownerId: "prod,stage" },
    { family: "version", listing: PROJECTS_VERSIONS, ownerId: "prod,stage" },
  ]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | if (demand.family === "version" && demand.listing === PROJECT_VERSIONS) → if (false)
it("PJ-VSET: Many stops' active versions are asked as one listing of their projects, sorted, and every other read once; breaks: the menu's open asks 135 version searches, one per project", () => {
  expect(
    versionsAsSet([
      { family: "version", listing: PROJECT_VERSIONS, ownerId: "p2" },
      { family: "version", listing: "version", ownerId: "v1" },
      { family: "version", listing: PROJECT_VERSIONS, ownerId: "p1" },
      { family: "version", listing: "version", ownerId: "v1" },
    ]),
  ).toEqual([
    { family: "version", listing: PROJECTS_VERSIONS, ownerId: "p1,p2" },
    { family: "version", listing: "version", ownerId: "v1" },
  ]);
});
