import type { ServiceStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "vite-plus/test";
import {
  liveScopes,
  liveZerops,
  ORG,
  projectValue,
  zeropsVersion,
} from "../__fixtures__/account.ts";
import { detailScopeOf } from "../demand.ts";
import { ROUTE_PROJECT } from "../families/project.ts";
import {
  PROJECT_SERVICES,
  ROUTE_SERVICES,
  PROJECTS_SERVICES,
  projectsServicesScope,
  servicesScope,
} from "../families/service.ts";
import { emptyAccount, linkKeys, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { projectContainers, projectServices, projectsServices } from "./services.ts";

const apply = (inputs: ReadonlyArray<AccountInput>): AccountState =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, emptyAccount);

// witness: packages/client-runtime/src/data/projections/services.ts | return roster.ids.includes(projectId) || roster.unverified.includes(projectId); → return true;
it("PJ371: A project known only by its own row, which the organization's services were read whole without, has its services unknown, never none; breaks: a birth's new project reads as having no services, so its Mate's screen waits for the platform's socket to list it", () => {
  const scope = detailScopeOf(ORG, { family: "project", listing: ROUTE_PROJECT, ownerId: "p2" });
  const state = apply([
    ...liveZerops({
      running: [],
      projects: [{ id: "p1" }],
      services: [{ id: "s1", projectId: "p1" }],
    }),
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "baseline-begin", scope, generation: 0 },
    {
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "zerops-read",
      members: ["p2"],
      rows: [
        {
          family: "project",
          id: "p2",
          value: projectValue({ id: "p2" }),
          revision: { kind: "zerops", version: null },
        },
      ],
    },
  ]);
  const read = readsOfState(state);
  expect(read.fact("project", "p2").kind).toBe("known");
  expect(projectServices.derive(read, { orgId: ORG, projectId: "p2" }).services).toBeUndefined();
  expect(projectContainers.derive(read, { orgId: ORG, projectId: "p2" }).services).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/services.ts | (complete && servicesListingCovers(read, key.orgId, key.projectId)) || → false ||
it("PJ-CONTAINERS: A project's Mate container is read from the organization's listing, which names containers alone, while the project's own listing is unread; its other services stay unknown, never none; breaks: the sidebar lists no Mate until every project's services are read, or a project reads as running only its Mate", () => {
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: servicesScope(ORG),
        via: "zerops-realtime",
        members: ["zcp1"],
        rows: [
          {
            family: "service",
            id: "zcp1",
            value: {
              id: "zcp1",
              projectId: "p1",
              name: "zcp",
              base: "zcp@1",
              status: "ACTIVE" as const,
            },
            revision: zeropsVersion(1),
          },
        ],
      },
    ]),
  ]);
  const read = readsOfState(state);
  const key = { orgId: ORG, projectId: "p1" };
  expect(projectContainers.derive(read, key).services?.map(({ id }) => id)).toEqual(["zcp1"]);
  expect(projectServices.derive(read, key).services).toBeUndefined();
});

const setService = (id: string, projectId: string) => ({
  family: "service" as const,
  id,
  value: { id, projectId, name: id, status: "ACTIVE" as const },
  revision: zeropsVersion(1),
});

// witness: packages/client-runtime/src/data/projections/services.ts | read.covering(projectsServicesPrefix(orgId), projectId) !== null → false
it("PJ-SET: Several projects drawn together have their services read as one listing of the set, and each project's services are known from it, also to a reader of that project alone, while its own listing is unread; breaks: the open asks one listing per project of the menu, 66 searches whose answers land over a second, or a project's card waits on a listing nobody asks", () => {
  const set = projectsServicesScope(ORG, ["p1", "p2"]);
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }, { id: "p2" }] }),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: set,
        via: "zerops-realtime",
        members: ["s1", "s2"],
        rows: [setService("s1", "p1"), setService("s2", "p2")],
      },
    ]),
  ]);
  const read = readsOfState(state);
  const key = { orgId: ORG, projectIds: ["p1", "p2"] };
  const answer = projectsServices.derive(read, key);
  expect(answer.p1?.services?.map(({ id }) => id)).toEqual(["s1"]);
  expect(answer.p2?.services?.map(({ id }) => id)).toEqual(["s2"]);
  const alone = projectServices.derive(read, { orgId: ORG, projectId: "p2" });
  expect(alone.services?.map(({ id }) => id)).toEqual(["s2"]);
  expect(projectsServices.demand?.(read, key)).toEqual([
    { family: "service", listing: PROJECTS_SERVICES, ownerId: "p1,p2" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/services.ts | if (projectIds.length === 1 || setRefused(read, orgId, projectIds)) → if (projectIds.length === 1)
it("PJ-SET-REFUSED: A set's listing the platform refuses, its link up, is asked of each project's own listing instead; breaks: a viewer refused the set's search sees no project's services anywhere", () => {
  const set = projectsServicesScope(ORG, ["p1", "p2"]);
  const event = (streamEvent: object): AccountInput =>
    ({ kind: "stream", key: set, now: 0, event: streamEvent }) as AccountInput;
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }, { id: "p2" }] }),
    event({ kind: "demand", demanded: true }),
    event({ kind: "attempt" }),
    event({
      kind: "fault",
      jitter: 0,
      fault: { outcome: "definitive-refusal", message: "HTTP 400" },
    }),
  ]);
  expect(
    projectsServices.demand?.(readsOfState(state), { orgId: ORG, projectIds: ["p1", "p2"] }),
  ).toEqual([
    { family: "service", listing: PROJECT_SERVICES, ownerId: "p1" },
    { family: "service", listing: PROJECT_SERVICES, ownerId: "p2" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/services.ts | if (projectIds.length === 1 || setRefused(read, orgId, projectIds)) → if (setRefused(read, orgId, projectIds))
it("PJ-SETONE: A set of one project asks that project's own listing, the one its other readers ask; breaks: a conversation reads its Mate's project's services twice, as a set of one and as its own listing", () => {
  expect(
    projectsServices.demand?.(readsOfState(emptyAccount), { orgId: ORG, projectIds: ["p1"] }),
  ).toEqual([{ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" }]);
});

const servedAt = (
  id: string,
  status: ServiceStatus,
  lastUpdate: string,
  version: number | null,
) => ({
  family: "service" as const,
  id,
  value: { id, projectId: "p1", name: id, status, lastUpdate },
  revision: { kind: "zerops" as const, version },
});

const listingRead = (
  listing: string,
  rows: ReadonlyArray<ReturnType<typeof servedAt>>,
): ReadonlyArray<AccountInput> => {
  const scope = detailScopeOf(ORG, { family: "service", listing, ownerId: "p1" });
  return [
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "baseline-begin", scope, generation: 0 },
    {
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "zerops-read",
      members: rows.map(({ id }) => id),
      rows,
    },
  ];
};

// witness: packages/client-runtime/src/data/reducer.ts | readIsNewer(row.value, current.content.value) → readIsNewer(current.content.value, row.value)
it("PJ-OLDER-LISTING: A service row a later listing gives older than the project's own read, by the platform's own update time, leaves the newer row; breaks: the turn's report shows, hides and shows a service again as the open's readers answer one after another", () => {
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...listingRead(ROUTE_SERVICES, [servedAt("app", "ACTIVE", "2026-12-11T10:05:00Z", null)]),
    ...listingRead(PROJECT_SERVICES, [
      servedAt("app", "READY_TO_DEPLOY", "2026-12-11T10:00:00Z", 7),
    ]),
  ]);
  const services = projectServices.derive(readsOfState(state), { orgId: ORG, projectId: "p1" });
  expect(services.services?.map(({ id, status }) => [id, status])).toEqual([["app", "ACTIVE"]]);
});

const routeProjectRead = (lastUpdate: string): ReadonlyArray<AccountInput> => {
  const scope = detailScopeOf(ORG, { family: "project", listing: ROUTE_PROJECT, ownerId: "p1" });
  return [
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "baseline-begin", scope, generation: 0 },
    {
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "zerops-read",
      members: ["p1"],
      rows: [
        {
          family: "project",
          id: "p1",
          value: projectValue({ id: "p1", lastUpdate }),
          revision: { kind: "zerops", version: null },
        },
      ],
    },
  ];
};

// witness: packages/client-runtime/src/data/reducer.ts | if (taker?.members.get(id) !== "member") continue; → continue;
it("PJ-AHEAD-KEPT: The route's project the roster lists no newer than its read ahead stays known as the roster lands, and its services with it; breaks: the turn's report draws a service it had dropped, then drops it again once the project's own row is read", () => {
  const at = "2026-10-04T11:02:06Z";
  const state = apply([
    ...routeProjectRead(at),
    ...listingRead(ROUTE_SERVICES, [servedAt("app", "ACTIVE", at, null)]),
    ...liveZerops({ running: [], projects: [{ id: "p1", lastUpdate: at }] }),
  ]);
  const read = readsOfState(state);
  expect(read.fact("project", "p1").kind).toBe("known");
  const services = projectServices.derive(read, { orgId: ORG, projectId: "p1" });
  expect(services.services?.map(({ id }) => id)).toEqual(["app"]);
});

// witness: packages/client-runtime/src/data/families/service.ts | aheadOf: PROJECT_SERVICES, → aheadOf: undefined,
it("PJ-AHEAD-CONTAINERS: The route's project's services read ahead stay known as the organization's listing, which names only Mate containers, lands; breaks: the turn's report draws a service it had dropped as that listing lands, and drops it again once the project's own listing answers", () => {
  const at = "2026-12-09T21:17:12Z";
  const container = {
    id: "zcp1",
    projectId: "p1",
    name: "zcp",
    base: "zcp@1",
    status: "ACTIVE" as const,
  };
  const state = apply([
    ...listingRead(ROUTE_SERVICES, [
      servedAt("app", "ACTIVE", at, null),
      { ...servedAt("zcp1", "ACTIVE", at, null), value: { ...container, lastUpdate: at } },
    ]),
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: servicesScope(ORG),
        via: "zerops-realtime",
        members: ["zcp1"],
        rows: [{ family: "service", id: "zcp1", value: container, revision: zeropsVersion(1) }],
      },
    ]),
  ]);
  const services = projectServices.derive(readsOfState(state), { orgId: ORG, projectId: "p1" });
  expect(services.services?.map(({ id }) => id)).toEqual(["app", "zcp1"]);
});

// witness: packages/client-runtime/src/data/store.ts | (demanded(scope) === demanded(found) ? scope < found : demanded(scope)) → scope < found
it("PJ-SET-NOW: A project two sets' listings name is as fresh as the one demanded now says, not the one let go; breaks: a project's card reads as offline for good once the menu's set of applications changes", () => {
  const listed = (projectIds: ReadonlyArray<string>) => ({
    scope: projectsServicesScope(ORG, projectIds),
    via: "zerops-realtime" as const,
    members: ["s1"],
    rows: [setService("s1", "p1")],
  });
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...liveScopes(linkKeys.zerops(ORG), [listed(["p1", "p2"]), listed(["p1", "p3"])]),
    {
      kind: "stream",
      key: projectsServicesScope(ORG, ["p1", "p2"]),
      now: 0,
      event: { kind: "demand", demanded: false },
    },
  ]);
  const services = projectServices.derive(readsOfState(state), { orgId: ORG, projectId: "p1" });
  expect(services.live).toBe(true);
});

// witness: packages/client-runtime/src/data/reducer.ts | taker === scope || listsAllOf(scope, taker) → taker === scope
it("PJ-AHEAD-SET: A set's listing naming the route's project takes over its services read ahead as the project's own would; breaks: a service deleted meanwhile stays drawn, since the project's own listing is not asked beside the set", () => {
  const at = "2026-12-22T06:33:00Z";
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...listingRead(ROUTE_SERVICES, [servedAt("gone", "ACTIVE", at, null)]),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: projectsServicesScope(ORG, ["p1", "p2"]),
        via: "zerops-realtime",
        members: ["s1"],
        rows: [setService("s1", "p1")],
      },
    ]),
  ]);
  const services = projectServices.derive(readsOfState(state), { orgId: ORG, projectId: "p1" });
  expect(services.services?.map(({ id }) => id)).toEqual(["s1"]);
});
