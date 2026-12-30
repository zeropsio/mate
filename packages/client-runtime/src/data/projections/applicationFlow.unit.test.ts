import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import type { OrganizationRef } from "../../zerops/data/types.ts";
import { groupFlow } from "../../zerops/groupFlow.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqAppDeploysScope, hqAppsScope } from "../families/hqNavigation.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import {
  failedServicesDemand,
  failedServicesScope,
  PROJECTS_SERVICES,
  projectServicesScope,
} from "../families/service.ts";
import type { ScopeKey } from "../model.ts";
import type { FamilyValues } from "../model.ts";
import type { Row } from "../reducer.ts";
import { applicationFlow, applicationsReads, failingApplications } from "./applicationFlow.ts";
import { placeLine, placeRows } from "./place/index.ts";

const key = {
  organization: { kind: "organization", organizationId: "org" } as unknown as OrganizationRef,
  appId: "shop",
  hqAddress: "https://hq.test",
  viewer: { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" },
};

const PRODUCTION = {
  name: "production",
  tier: "production" as const,
  id: HqEnvironmentId.make("env-prod"),
  target: { kind: "zerops" as const, projectId: ProjectId.make("prod") },
  sources: ["release"],
  order: 1,
  keyHeld: true,
  keyInvalid: false,
  jobs: [],
  release: null,
  birth: null,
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
          environments: [PRODUCTION],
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
it("PJ-STOPS: The applications a menu draws have their stops' services read as one listing of the set, each project a Stage or Production HQ records targets or HQ places; breaks: the open asks one listing per project, or the menu's tag never reads a place's services and never says it is down", () => {
  const { registry, store } = mountShop();
  expect(applicationsReads.derive(readsOfState(store.state()), [key])).toEqual([
    { family: "service", listing: PROJECTS_SERVICES, ownerId: "prod,stage" },
  ]);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | refused || projectIds.some((projectId) => failing.has(projectId)) → refused
it("PJ-FAILING: An application whose Stage or Production the platform lists a failed service of is read though nobody has it near, and how all of them serve is known only once it was; breaks: a project below the fold is down and nobody is told, or the menu says all of them run and takes it back", () => {
  const { registry, store } = mountShop();
  const answer = () => failingApplications.derive(readsOfState(store.state()), [key]);
  const list = (scope: ScopeKey, services: ReadonlyArray<FamilyValues["service"]>) => {
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] as const)
      store.dispatch({ kind: "stream", key: scope, now: 0, event });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-realtime",
      members: services.map(({ id }) => id),
      rows: services.map((value) => ({
        family: "service" as const,
        id: value.id,
        value,
        revision: { kind: "zerops" as const, version: 1 },
      })),
    });
    store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } });
  };
  expect(failingApplications.demand?.(readsOfState(store.state()), [key])).toEqual([
    failedServicesDemand("org"),
  ]);
  expect(answer()).toEqual({ answered: false, appIds: [], every: false });
  const down = { id: "api", name: "api", projectId: "stage", status: "ACTION_FAILED" } as const;
  list(failedServicesScope("org"), [down]);
  expect(answer()).toEqual({ answered: false, appIds: ["shop"], every: false });
  list(projectServicesScope("org", "prod"), []);
  list(projectServicesScope("org", "stage"), [down]);
  expect(answer()).toEqual({ answered: true, appIds: ["shop"], every: false });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/place/index.ts | applicationsReads.derive(read, [key]) → []
it("PJ-PLACES-READ: A surface drawing one application's places reads their services itself; breaks: the Board on a phone, where no menu is drawn, names the Stage with no word and no colour", () => {
  const { registry, store } = mountShop();
  const reads = readsOfState(store.state());
  const services = [{ family: "service", listing: PROJECTS_SERVICES, ownerId: "prod,stage" }];
  expect(placeLine.demand?.(reads, key)).toEqual(services);
  expect(placeRows.demand?.(reads, { ...key, asker: { kind: "none" } })).toEqual(services);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/place/placeRows.ts | releases !== undefined && → true &&
it("PJ-PLACESCOLD: While HQ has told an application's places and not yet the application itself, its rows are still being read, then Production stands with its page; breaks: a link to Production opened cold finds no such place and leaves for the project's page", () => {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "prod", name: "Shop - Production", status: "ACTIVE" },
  ]);
  const revision = { kind: "hq", incarnation: "cold", revision: 1 } as const;
  const tell = (scope: ScopeKey, row: { readonly family: string; readonly value: object }) => {
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] satisfies ReadonlyArray<StreamEvent>)
      store.dispatch({ kind: "stream", key: scope, now: 0, event });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: ["shop"],
      rows: [{ ...row, id: "shop", revision } as Row],
    });
    store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } });
  };
  const rows = () =>
    placeRows.derive(readsOfState(store.state()), { ...key, asker: { kind: "none" } });
  tell(hqAppDeploysScope("org"), {
    family: "hqAppDeploys",
    value: { id: "shop", environments: [PRODUCTION] },
  });
  expect(rows()).toEqual({ read: "reading", rows: [], failed: false });
  tell(hqAppsScope("org"), { family: "hqApp", value: { id: "shop", name: "Shop" } });
  expect([rows().read, rows().rows.find(({ kind }) => kind === "production")?.page]).toEqual([
    "known",
    "prod",
  ]);
  registry.dispose();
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
