import type { ServiceStatus } from "../zerops/platformStatus.ts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { deriveZeropsCandidates } from "../zerops/candidates.ts";
import { graceOver, liveZerops, ORG, processValue, zeropsVersion } from "./__fixtures__/account.ts";
import { seedHqNavigation, seedMateComputers } from "./__fixtures__/hqNavigation.ts";
import type { DetailDemand } from "./demand.ts";
import { hqMateComputersScope } from "./families/hqMateComputers.ts";
import { runningScope } from "./families/process.ts";
import { projectServicesDemand, projectServicesScope } from "./families/service.ts";
import { holdMateComputers } from "./mateComputers.ts";
import { hqMateLinks, mateContainerVerbs, mateRow } from "./projections/mate/index.ts";
import { mateState } from "./projections/mate/mateState.ts";
import { hqToldComputers } from "./projections/mate/mateComputer.ts";
import { ownListingNeeded, projectContainers } from "./projections/mate/mateContainers.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "./store.ts";

const CONTAINER = {
  id: "zcp-m",
  projectId: "m",
  base: "zcp@1",
  ports: [{ port: 8080, scheme: "http" }],
};

/** An organization whose HQ places the Mate `m`; it and the project `other` are opened. */
function account(subdomainAccess = true): AccountStore {
  const store = placed();
  for (const input of listing(subdomainAccess)) store.dispatch(input);
  return store;
}

type Served = NonNullable<Parameters<typeof seedHqNavigation>[2]["served"]>[string];
type Person = Parameters<typeof seedHqNavigation>[2]["person"];
const place = (store: AccountStore, served?: Served, person?: Person) =>
  seedHqNavigation(store, ORG, {
    ...(person === undefined ? {} : { person }),
    structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
    ...(served === undefined ? {} : { served: { m: served } }),
  });

function placed(served?: Served): AccountStore {
  const store = makeAccountStore(AtomRegistry.make());
  place(store, served);
  return store;
}

const listing = (subdomainAccess = true) =>
  liveZerops({
    running: [],
    projects: [
      { id: "m", publicZone: "f00d.prg1-zerops.zone", zeropsSubdomainHost: "7f49" },
      { id: "other" },
    ],
    services: [{ ...CONTAINER, subdomainAccess }],
  });

const computers = (
  store: AccountStore,
  states: Readonly<Record<string, string>>,
  project = "ACTIVE",
) => seedMateComputers(store, ORG, states, project);

let revision = 1;
const row = (store: AccountStore, projectId: string) =>
  mateRow.derive(readsOfState(store.state()), { orgId: ORG, projectId });

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | if (!read.derived(hqComputersCurrent, key.orgId)) return listed; → return listed;
it("ST-COMPUTERS-DRAWN: A Mate's computer reads as HQ says while HQ's states are current, and as its opened project's own listing says once they are not; breaks: the menu keeps showing a stopped Mate as running until that listing catches up", () => {
  const store = account();
  expect(row(store, "m")).toMatchObject({ up: true, stop: undefined });
  computers(store, { m: "STOPPED" });
  expect(row(store, "m")).toMatchObject({ up: false, stop: "stopped" });
  computers(store, { m: "ACTIVE" }, "DELETING");
  expect(row(store, "m")).toMatchObject({ up: false, deleting: true });
  computers(store, { m: "STOPPED" });
  store.dispatch({
    kind: "stream",
    key: hqMateComputersScope(ORG),
    now: 0,
    event: { kind: "fault", jitter: 0, fault: { outcome: "transient", message: "unanswered" } },
  });
  for (const input of graceOver(store.state())) store.dispatch(input);
  expect(row(store, "m")).toMatchObject({ up: true, stop: undefined });
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined; →
it("ST-COMPUTERS-PLACED: HQ's state is drawn only for a project the reader's menu places; breaks: a person sees the state of a Mate HQ took from them", () => {
  const store = account();
  computers(store, { m: "STOPPED", other: "STOPPED" });
  expect(row(store, "other").stop).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | return lacksAddress(listed) ? { ...told, group: listed.group } : told; → return told;
it("ST-COMPUTERS-ADDRESS: A container Zerops lists without a public address does not run, whatever HQ says; breaks: a Mate nobody can open reads as running", () => {
  const store = account(false);
  computers(store, { m: "ACTIVE" });
  expect(row(store, "m").up).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | if (!read.derived(hqComputersCurrent, orgId)) return NONE_TOLD; →
it("ST-COMPUTERS-TOLD: A Mate's link takes its container's states from HQ while they are current and of a Mate the menu places; breaks: a Mate restarts and its page holds HQ's last word from before HQ was lost", () => {
  const store = account();
  const told = () => hqToldComputers.derive(readsOfState(store.state()), ORG);
  expect(told()).toEqual({});
  computers(store, { m: "RESTARTING", other: "ACTIVE" });
  expect(told()).toEqual({
    m: { project: "ACTIVE", containers: [{ id: "zcp-m", status: "RESTARTING" }] },
  });
  store.dispatch({
    kind: "stream",
    key: hqMateComputersScope(ORG),
    now: 0,
    event: { kind: "fault", jitter: 0, fault: { outcome: "transient", message: "unanswered" } },
  });
  for (const input of graceOver(store.state())) store.dispatch(input);
  expect(told()).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | row.kind !== "known" || serviceStands(row.value.status) === serviceStands(hq); → true;
it("ST-COMPUTERS-VERBS: The verbs on a placed Mate's container are HQ's own, and none while Zerops' row of it stands elsewhere than HQ's word; breaks: a page offers a Restart HQ refuses, or one HQ meant for the state before", () => {
  const store = account();
  const verbs = () => mateContainerVerbs.derive(readsOfState(store.state()), ORG);
  expect(verbs()).toEqual({});
  seedMateComputers(store, ORG, { m: "ACTIVE", other: "ACTIVE" }, "ACTIVE", ["restart", "stop"]);
  expect(verbs()).toEqual({ m: ["restart", "stop"] });
  seedMateComputers(store, ORG, { m: "SCALING" }, "ACTIVE", ["restart", "stop"]);
  expect(verbs()).toEqual({ m: ["restart", "stop"] });
  // Zerops' row of it is still ACTIVE.
  seedMateComputers(store, ORG, { m: "FAILED" }, "ACTIVE", ["restart", "stop"]);
  expect(verbs()).toEqual({ m: [] });
  computers(store, { m: "ACTIVE" });
  expect(verbs()).toEqual({ m: [] });
});

const NOW = Date.parse("2026-12-23T12:00:00Z");

function held(store: AccountStore) {
  let asks = 0;
  const listings = new Map<DetailDemand["ownerId"], number>();
  const release = holdMateComputers({
    store,
    orgId: ORG,
    demandDetail: (demand) => {
      if (demand.family !== "service") return () => {};
      expect(demand).toEqual(projectServicesDemand(demand.ownerId));
      listings.set(demand.ownerId, 1);
      return () => void listings.delete(demand.ownerId);
    },
    askAgain: () => void asks++,
    wallNow: () => NOW,
  });
  return { asks: () => asks, listed: () => [...listings.keys()], release };
}

function runs(store: AccountStore, id: string, patch: object) {
  const scope = runningScope(ORG);
  store.dispatch({
    kind: "delivery",
    scopes: [{ scope, generation: store.state().streams.get(scope)?.generation ?? 0 }],
    via: "zerops-realtime",
    reset: false,
    rows: [
      {
        family: "process",
        id,
        value: processValue({ id, projectId: "m", serviceStackIds: ["zcp-m"], ...patch }),
        revision: zeropsVersion(++revision),
      },
    ],
    removals: [],
  });
}

// witness: packages/client-runtime/src/data/mateComputers.ts | if (before === word) continue; → if (before !== undefined) continue;
it("ST-COMPUTERS-ASKED: HQ is asked again as a process on a Mate's computer starts and as it ends, never for a process beside it or one long ended; breaks: a stopped Mate stays running in the menu, or every deploy in the organization asks HQ", () => {
  const store = account();
  computers(store, { m: "ACTIVE" });
  const { asks, release } = held(store);
  runs(store, "old", { status: "FINISHED", finished: "2026-12-23T11:00:00Z" });
  runs(store, "beside", { serviceStackIds: ["api"] });
  runs(store, "elsewhere", { projectId: "other" });
  expect(asks()).toBe(0);
  runs(store, "stop", { actionName: "stack.stop" });
  expect(asks()).toBe(1);
  runs(store, "stop", {
    actionName: "stack.stop",
    status: "FINISHED",
    finished: "2026-12-23T12:00:00Z",
  });
  expect(asks()).toBe(2);
  runs(store, "project", { actionName: "project.stop", serviceStackIds: [] });
  expect(asks()).toBe(3);
  release();
});

function rowSays(store: AccountStore, status: ServiceStatus, version: number) {
  const scope = projectServicesScope(ORG, "m");
  store.dispatch({
    kind: "rows",
    scope,
    generation: store.state().streams.get(scope)?.generation ?? 0,
    method: "push",
    via: "zerops-realtime",
    rows: [
      {
        family: "service",
        id: CONTAINER.id,
        value: { ...CONTAINER, name: "zcp", status, subdomainAccess: true },
        revision: zeropsVersion(version),
      },
    ],
  });
}

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | computerPower(candidate, facts.link) → computerPower(candidate, null)
it("ST-LIVE-START: A Mate listed as stopped offers Start only while HQ has no live link, whichever answer arrives first", () => {
  for (const liveFirst of [true, false]) {
    const store = account();
    const link = (online: boolean) =>
      seedHqNavigation(store, ORG, {
        structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
        mates: { m: { presence: { online, since: "2026-11-20T20:04:30Z", overview: "none" } } },
      });
    const read = () => {
      const facts = readsOfState(store.state());
      const key = { orgId: ORG, projectId: "m" };
      const project = facts.fact("project", "m");
      if (project.kind !== "known") throw new Error("Missing project m");
      const [candidate] = deriveZeropsCandidates(
        { ...project.value, hq: { appId: null, appName: null, kind: "mate", mate: {} } },
        projectContainers.derive(facts, key).services!,
        new Map(),
      );
      const state = mateState({
        candidate: candidate!,
        link: hqMateLinks.derive(facts, ORG).m ?? null,
        level: undefined,
        coming: undefined,
        deletionGoing: false,
        placementKnown: true,
        taken: [],
        viewer: { role: "OWNER", visibility: "open", offers: undefined, handsOver: true },
      });
      return { stop: row(store, "m").stop, start: state.verbs.start };
    };
    if (liveFirst) link(true);
    rowSays(store, "STOPPED", 2);
    if (!liveFirst) link(true);
    expect(read()).toEqual({ stop: undefined, start: false });
    link(false);
    expect(read()).toEqual({ stop: "stopped", start: true });
  }
});

// witness: packages/client-runtime/src/data/mateComputers.ts | if (before !== undefined && before !== row && row !== hq) moved = true; → if (before !== row && row !== hq) moved = true;
it("ST-COMPUTERS-ONCE: A project's own listing arriving asks HQ nothing, and its container's row changing away from HQ asks once; breaks: every place opened costs HQ and Zerops a second question, or a Mate stopped in Zerops' own app stays running in the menu", () => {
  const store = placed();
  computers(store, { m: "STOPPED" });
  const { asks, release } = held(store);
  for (const input of listing()) store.dispatch(input);
  expect(row(store, "m").stop).toBe("stopped");
  expect(asks()).toBe(0);
  rowSays(store, "STOPPED", 2);
  expect(asks()).toBe(0);
  rowSays(store, "ACTIVE", 3);
  expect(asks()).toBe(1);
  release();
});

const LINKED = { serviceId: "zcp-m", origin: "https://mate.example.test" };
const containers = (store: AccountStore, projectId: string) =>
  projectContainers.derive(readsOfState(store.state()), { orgId: ORG, projectId });

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | told: own && origin ? { origin } : {}, → told: {},
it("ST-CONTAINERS-TOLD: A Mate HQ places has its container from HQ, at the address HQ names, with nothing asked of Zerops, and a project no Mate is placed in stays unasked; breaks: opening the menu asks Zerops for every project's services, or a running Mate has no address to open", () => {
  const store = placed(LINKED);
  for (const input of liveZerops({ running: [], projects: [{ id: "m" }, { id: "other" }] }))
    store.dispatch(input);
  computers(store, { m: "ACTIVE", other: "ACTIVE" });
  expect(containers(store, "m")).toMatchObject({
    services: [{ id: "zcp-m", status: "ACTIVE", told: { origin: LINKED.origin } }],
  });
  expect(containers(store, "other")).toMatchObject({ services: undefined, unasked: true });
});

// witness: packages/client-runtime/src/data/mateComputers.ts | if (!view.neverLinked.includes(projectId)) { → if (false) {
it("ST-NEVER-LINKED: A Mate that never connected has its project's own listing held until HQ names its address; breaks: a Mate being made never opens, since HQ knows no address of it, or its listing is read for good", () => {
  const store = placed({ serviceId: "zcp-m", state: "being_born" });
  computers(store, { m: "ACTIVE" });
  const { listed, release } = held(store);
  expect(listed()).toEqual(["m"]);
  expect(containers(store, "m").services).toBeUndefined();
  place(store, { ...LINKED, state: "being_born" });
  expect(listed()).toEqual([]);
  release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | placement.value.person?.entry === "none" → false
it("ST-NEVER-LINKED-OUTSIDER: A Mate HQ does not let the reader into has its container's state from HQ and no listing held, though HQ names no address; breaks: every opening of a colleague of a Chief reads its services for nothing", () => {
  const store = makeAccountStore(AtomRegistry.make());
  place(
    store,
    { serviceId: "zcp-m", state: "online" },
    { mine: false, ownerUserId: "owner", entry: "none" },
  );
  computers(store, { m: "ACTIVE" });
  const { listed, release } = held(store);
  expect(listed()).toEqual([]);
  expect(containers(store, "m").services).toMatchObject([{ id: "zcp-m", status: "ACTIVE" }]);
  release();
});

const needsOwnListing = (store: AccountStore) =>
  ownListingNeeded.derive(readsOfState(store.state()), { orgId: ORG, projectId: "m" });

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | || hqComputerOf(read, key)?.group !== "ready"; → || true;
it("ST-OWN-LISTING-RUNS: An opened Mate HQ says runs needs no listing of its own, and one HQ says is stopped does; breaks: opening a running Mate's project searches Zerops twice for what HQ said, or a stopped one's page misses the row that starts it", () => {
  const store = placed(LINKED);
  computers(store, { m: "ACTIVE" });
  expect(needsOwnListing(store)).toBe(false);
  computers(store, { m: "STOPPED" });
  expect(needsOwnListing(store)).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | if (!read.derived(hqComputersCurrent, key.orgId)) return !due(computers); →
it("ST-OWN-LISTING-DUE: While HQ's first answer is due an opened project's own listing waits, and HQ lost asks for it; breaks: every opening asks Zerops ahead of HQ, or a Mate opened while HQ is away says nothing of its computer", () => {
  const store = placed(LINKED);
  expect(needsOwnListing(store)).toBe(false);
  computers(store, { m: "ACTIVE" });
  store.dispatch({
    kind: "stream",
    key: hqMateComputersScope(ORG),
    now: 0,
    event: { kind: "fault", jitter: 0, fault: { outcome: "transient", message: "unanswered" } },
  });
  for (const input of graceOver(store.state())) store.dispatch(input);
  expect(needsOwnListing(store)).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | return read.coverage(placements) === "complete" || !due(placements); → return false;
it("ST-OWN-LISTING-UNPLACED: An opened project HQ places no Mate in is told by its own listing; breaks: a project made outside Mate opens without its services", () => {
  const store = placed(LINKED);
  computers(store, { m: "ACTIVE" });
  expect(
    ownListingNeeded.derive(readsOfState(store.state()), { orgId: ORG, projectId: "other" }),
  ).toBe(true);
});
