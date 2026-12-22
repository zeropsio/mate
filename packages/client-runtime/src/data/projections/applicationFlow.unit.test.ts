import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import type { OrganizationRef } from "../../zerops/data/types.ts";
import { groupFlow } from "../../zerops/groupFlow.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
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
function mountShop(stage = { project: "Shop - Stage", placed: "Stage" }) {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "prod", name: "Shop - Production", status: "ACTIVE" },
    { id: "stage", name: stage.project, status: "ACTIVE" },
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
            { projectId: "stage", name: stage.placed, kind: "stage", mate: null },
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

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts |       hqName ?? → undefined ??
it("PJ-PLACED-NAME: A Stage HQ places and no environment targets yet is named as HQ names it, not by its Zerops project; breaks: the project page's row reads Stage-2 while it is being created and Stage 2 once HQ records it", () => {
  const { registry, store } = mountShop({ project: "Shop - Stage-2", placed: "Stage 2" });
  const flow = applicationFlow.derive(readsOfState(store.state()), key);
  expect(flow.stops.map(({ name }) => name)).toEqual(["Stage 2", "Production"]);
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

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | row.tier === "production" && landed !== undefined → false
it("PJ-LANDED: While the platform's answer is on its way, Production's stop is named by the last release HQ says landed, the one the Release button says; before a first release it is still being read; breaks: the header says Released v0.1.0 over a Production row that is checking what runs", () => {
  const { registry, store } = mountShop();
  const production = () => {
    const flow = applicationFlow.derive(readsOfState(store.state()), key);
    const drawn = groupFlow({ ...flow, groupId: "shop", mates: [], pending: [] }).production;
    return "stop" in drawn ? [drawn.stop.state, drawn.stop.version?.label] : drawn;
  };
  const scope = hqAppWorkScope("org", "shop");
  const event = (happened: StreamEvent) =>
    store.dispatch({ kind: "stream", key: scope, now: 0, event: happened });
  event({ kind: "demand", demanded: true });
  event({ kind: "attempt" });
  event({ kind: "handshake" });
  const land = (live: { readonly tag: string; readonly at: string } | null, revision: number) => {
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: [appWorkRecordId("shop", "work")],
      rows: [
        {
          family: "hqAppWork",
          id: appWorkRecordId("shop", "work"),
          revision: { kind: "hq", incarnation: "test", revision },
          value: hqAppWorkFamily.hq!.decode(
            {
              phases: { making: [], checked: [], live: null },
              notStarted: [],
              release: {
                candidate: null,
                carries: [],
                gate: "closed",
                reason: "nothing-new",
                tag: null,
                inFlight: null,
                outside: 0,
              },
              live,
            },
            "work",
            { orgId: "org", ownerId: "shop" },
          )!,
        },
      ],
    });
    event({ kind: "baseline-committed" });
  };
  land(null, 1);
  const before = production();
  land({ tag: "v0.1.0", at: "2026-12-22T02:54:00Z" }, 2);
  expect([before, production()]).toEqual([
    ["checking", undefined],
    ["deployed", "v0.1.0"],
  ]);
  registry.dispose();
});
