import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { deriveZeropsCandidates } from "../zerops/candidates.ts";
import type { ServiceStatus } from "../zerops/platformStatus.ts";
import {
  graceOver,
  liveScopes,
  liveZerops,
  ORG,
  processValue,
  serviceValue,
  zeropsVersion,
} from "./__fixtures__/account.ts";
import { seedHqNavigation, type SeededHq } from "./__fixtures__/hqNavigation.ts";
import type { DetailDemand } from "./demand.ts";
import { mateComputersDemand } from "./families/hqMateComputers.ts";
import { placementsScope } from "./families/hqNavigation.ts";
import { runningScope } from "./families/process.ts";
import {
  projectServicesDemand,
  projectServicesScope,
  projectsServicesDemand,
  serviceDemand,
  serviceScope,
} from "./families/service.ts";
import { holdMateComputers } from "./mateComputers.ts";
import { linkKeys } from "./model.ts";
import { hqMateLinks, mateRow } from "./projections/mate/index.ts";
import { ownListingNeeded, projectContainers } from "./projections/mate/mateContainers.ts";
import { mateState } from "./projections/mate/mateState.ts";
import { mateContainerVerbs } from "./projections/mate/mateComputer.ts";
import { mateRestartsAtZerops } from "./projections/mateRestart.ts";
import { pressOn } from "./projections/projectPress.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "./store.ts";

type Served = NonNullable<SeededHq["served"]>[string];
type Link = "live" | "offline" | "restarting";

const ADDRESS = "https://mate.example.test";
const containerOf = (projectId: string) => `zcp-${projectId}`;
const NOW = Date.parse("2026-12-23T12:00:00Z");
let revision = 1;

/** HQ places each of these Mates, its link so. */
function hqSays(
  store: AccountStore,
  links: Readonly<Record<string, Link | undefined>>,
  more: { readonly served?: Served; readonly person?: SeededHq["person"] } = {},
) {
  const ids = Object.keys(links);
  seedHqNavigation(store, ORG, {
    ...(more.person === undefined ? {} : { person: more.person }),
    structure: {
      apps: [],
      ungrouped: ids.map((projectId) => ({ projectId, name: projectId, mate: { face: "" } })),
    },
    served: Object.fromEntries(
      ids.map((id) => [
        id,
        more.served ?? { serviceId: containerOf(id), origin: ADDRESS, link: "up" },
      ]),
    ),
    mates: Object.fromEntries(
      Object.entries(links).flatMap(([id, link]) =>
        link === undefined
          ? []
          : [
              [
                id,
                {
                  presence: {
                    online: link === "live",
                    since: "2026-12-23T11:00:00Z",
                    overview: "none" as const,
                    ...(link === "restarting" ? { restarting: true } : {}),
                  },
                },
              ] as const,
            ],
      ),
    ),
  });
}

function account(
  links: Readonly<Record<string, Link | undefined>>,
  more?: Parameters<typeof hqSays>[2],
) {
  const store = makeAccountStore(AtomRegistry.make());
  hqSays(store, links, more);
  for (const input of liveZerops({
    running: [],
    projects: [...Object.keys(links), "other"].map((id) => ({
      id,
      publicZone: "f00d.prg1-zerops.zone",
      zeropsSubdomainHost: "7f49",
    })),
  }))
    store.dispatch(input);
  return store;
}

const zcp = (id: string, projectId: string, status: ServiceStatus | "ACTIVE", more: object = {}) =>
  serviceValue({
    id,
    projectId,
    name: "zcp",
    base: "zcp@1",
    status: status as ServiceStatus,
    subdomainAccess: true,
    ports: [{ port: 8080, scheme: "http" }],
    ...more,
  } as Parameters<typeof serviceValue>[0]);

/** Zerops answers one read: the container by its id, or a project's whole listing. */
function zeropsSays(
  store: AccountStore,
  scope: ReturnType<typeof serviceScope>,
  services: ReadonlyArray<ReturnType<typeof zcp>>,
) {
  for (const input of liveScopes(linkKeys.zerops(ORG), [
    {
      scope,
      via: "zerops-realtime",
      members: services.map(({ id }) => id),
      rows: services.map((value) => ({
        family: "service" as const,
        id: value.id,
        value,
        revision: zeropsVersion(++revision),
      })),
    },
  ]))
    store.dispatch(
      "generation" in input
        ? { ...input, generation: store.state().streams.get(scope)?.generation ?? 0 }
        : input,
    );
}
const containerReads = (store: AccountStore, status: ServiceStatus | "ACTIVE", more?: object) =>
  zeropsSays(store, serviceScope(ORG, "zcp-m"), [zcp("zcp-m", "m", status, more)]);
const listingReads = (store: AccountStore, services: ReadonlyArray<ReturnType<typeof zcp>>) =>
  zeropsSays(store, projectServicesScope(ORG, "m"), services);

/** HQ stops answering, past every grace. */
function hqLost(store: AccountStore) {
  const { streams } = store.state();
  for (const key of streams.keys())
    if (key === linkKeys.hq(ORG) || key.startsWith("hq:"))
      store.dispatch({
        kind: "stream",
        key,
        now: 0,
        event: { kind: "fault", jitter: 0, fault: { outcome: "transient", message: "unanswered" } },
      });
  for (const input of graceOver(store.state())) store.dispatch(input);
}

function process(store: AccountStore, id: string, patch: object) {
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

/** What the account holds read, and every read it asked. */
function held(store: AccountStore) {
  const asked: DetailDemand[] = [];
  const now = new Set<DetailDemand>();
  const again: DetailDemand[] = [];
  const release = holdMateComputers({
    store,
    orgId: ORG,
    demandDetail: (demand) => {
      asked.push(demand);
      now.add(demand);
      return () => void now.delete(demand);
    },
    revalidate: (demand) => void again.push(demand),
    wallNow: () => NOW,
  });
  return { asked, now: () => [...now], again, release };
}

const M = { orgId: ORG, projectId: "m" };
const row = (store: AccountStore, projectId = "m") =>
  mateRow.derive(readsOfState(store.state()), { orgId: ORG, projectId });
const containers = (store: AccountStore, projectId = "m") =>
  projectContainers.derive(readsOfState(store.state()), { orgId: ORG, projectId });
const needsOwnListing = (store: AccountStore, projectId = "m") =>
  ownListingNeeded.derive(readsOfState(store.state()), { orgId: ORG, projectId });

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | if (linkStands(link) || (link → if ((link
it("ST-COMPUTERS-NAMED: Of 150 Mates the 19 whose link is down have their container read by its id, and a menu of running Mates reads none; breaks: opening the menu asks Zerops for every Mate, or lists every project", () => {
  const links = Object.fromEntries(
    Array.from({ length: 150 }, (_, at) => [`p${at}`, at < 19 ? "offline" : "live"] as const),
  );
  const store = account(links);
  const { asked, release } = held(store);
  expect(asked).toEqual(Array.from({ length: 19 }, (_, at) => serviceDemand(`zcp-p${at}`)));
  release();
  const running = held(account(Object.fromEntries(Object.keys(links).map((id) => [id, "live"]))));
  expect(running.asked).toEqual([]);
  running.release();
});

// witness: packages/client-runtime/src/data/mateComputers.ts | unconnected.length > 1 ? projectsServicesDemand(unconnected) : null → null
it("ST-COMPUTERS-TOGETHER: Mates that never connected are asked for in one listing of them all, one alone by its project's own; breaks: an opening asks Zerops for a list and its changes once per such Mate", () => {
  const served = { link: "never" } as Served;
  const many = held(account({ b: undefined, a: undefined, c: undefined }, { served }));
  expect(many.asked[0]).toEqual(projectsServicesDemand(["a", "b", "c"]));
  many.release();
  expect(many.now()).toEqual([]);
  const one = held(account({ m: undefined }, { served }));
  expect(one.asked).toEqual([projectServicesDemand("m")]);
  one.release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | return listed ? null : serviceDemand(mate.serviceId); → return serviceDemand(mate.serviceId);
it("ST-COMPUTERS-ONCE: A container its project's listing already says is not read beside it; breaks: opening a stopped Mate asks Zerops for the same container twice", () => {
  const store = account({ m: "offline" });
  const { now, release } = held(store);
  expect(now()).toEqual([serviceDemand("zcp-m")]);
  listingReads(store, [zcp("zcp-m", "m", "STOPPED")]);
  expect(now()).toEqual([]);
  expect(row(store)).toMatchObject({ up: false, stop: "stopped" });
  release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | read.derived(navigationLive, key.orgId) || ownComputer(read, key)?.current !== true; → true;
it("ST-COMPUTERS-SILENTHQ: A computer that stops while HQ is silent reads stopped by the person's own reading, over HQ's last live link; breaks: a Mate stopped in Zerops' own app stays running in the menu", () => {
  const store = account({ m: "live" });
  const { now, release } = held(store);
  expect(row(store)).toMatchObject({ up: true, stop: undefined });
  hqLost(store);
  expect(now()).toEqual([]);
  expect(row(store).up).toBe(true);
  const restarts = { ...M, serviceId: "zcp-m" };
  const reads = readsOfState(store.state());
  expect(mateRestartsAtZerops.derive(reads, restarts)).toBe(true);
  // An open dialog's press: Zerops takes the Restart, its Delete waits for HQ and says so.
  expect(pressOn.derive(reads, { ...restarts, act: "mate_restart" })).toEqual({ kind: "offered" });
  expect(pressOn.derive(reads, { ...M, act: "mate_deletion" })).toEqual({
    kind: "held",
    why: "Mate's servers aren't reachable. Try again shortly.",
  });
  process(store, "stop", { actionName: "stack.stop" });
  expect(now()).toEqual([serviceDemand("zcp-m")]);
  containerReads(store, "STOPPED");
  expect(row(store)).toMatchObject({ up: false, stop: "stopped" });
  expect(hqMateLinks.derive(readsOfState(store.state()), ORG).m).toBeNull();
  release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | read.fact("service", mate.serviceId).kind === "deleted" → false
it("ST-COMPUTERS-REPLACED: A container Zerops says is gone has its project's whole listing asked, which alone says that no computer is left or which one stands instead; breaks: a Mate with a new container is offered another setup", () => {
  const store = account({ m: "offline" });
  const { now, release } = held(store);
  store.dispatch({
    kind: "proven-deletion",
    family: "service",
    id: "zcp-m",
    scope: serviceScope(ORG, "zcp-m"),
    evidence: "GET answered 404",
  });
  expect(now()).toEqual([mateComputersDemand(ORG), projectServicesDemand("m")]);
  expect(containers(store).services).toBeUndefined();
  expect(row(store).noContainer).toBe(false);
  listingReads(store, []);
  expect(row(store).noContainer).toBe(true);
  listingReads(store, [zcp("zcp-new", "m", "ACTIVE")]);
  expect(row(store)).toMatchObject({ noContainer: false, up: true });
  // HQ knows only the container that was, so it cannot restart this one.
  const restarts = { ...M, serviceId: "zcp-new" };
  expect(mateRestartsAtZerops.derive(readsOfState(store.state()), restarts)).toBe(true);
  release();
});

// witness: packages/client-runtime/src/data/mateComputers.ts | lookAtGone(view.mates.some(({ gone }) => gone)); → lookAtGone(false);
it("ST-COMPUTERS-GONE: A computer HQ still names that Zerops no longer has makes HQ look once itself, until HQ lets its name go; breaks: a question of a Mate whose computer was deleted while stopped stays in Needs you for good", () => {
  const store = account({ m: "offline" });
  const { asked, now, release } = held(store);
  const hqLooks = mateComputersDemand(ORG);
  expect(now()).not.toContainEqual(hqLooks);
  listingReads(store, []);
  expect(now()).toContainEqual(hqLooks);
  listingReads(store, [zcp("zcp-new", "m", "ACTIVE")]);
  expect(asked.filter(({ family }) => family === "hqMateComputers")).toHaveLength(1);
  hqSays(
    store,
    { m: "offline" },
    { served: { origin: ADDRESS, act: "no_computer", link: "down" } },
  );
  expect(now()).not.toContainEqual(hqLooks);
  release();
});

// witness: packages/client-runtime/src/data/mateComputers.ts | if (!placed.has(projectId)) { → if (false) {
it("ST-COMPUTERS-LETGO: A Mate HQ takes from the reader lets its read go, and the end of the account every read; breaks: the next reader inherits what the one before might see", () => {
  const store = account({ m: "offline", n: "offline" });
  const { now, release } = held(store);
  expect(now()).toHaveLength(2);
  const scope = placementsScope(ORG);
  store.dispatch({
    kind: "membership",
    scope,
    generation: store.state().streams.get(scope)?.generation ?? 0,
    delta: { add: [], remove: ["m"] },
  });
  expect(now()).toEqual([serviceDemand("zcp-n")]);
  release();
  expect(now()).toEqual([]);
});

// witness: packages/client-runtime/src/data/mateComputers.ts | if (before === word) continue; → if (before !== undefined) continue;
it("ST-COMPUTERS-PROCESS: A computer is read as a process on it starts and again as it ends, never for a process beside it or one long ended; breaks: a stopped Mate stays running in the menu, or every deploy reads a computer", () => {
  const store = account({ m: "live" });
  const { now, asked, release } = held(store);
  process(store, "old", { status: "FINISHED", finished: "2026-12-23T11:00:00Z" });
  process(store, "beside", { serviceStackIds: ["api"] });
  process(store, "elsewhere", { projectId: "other" });
  expect(asked).toEqual([]);
  process(store, "stop", { actionName: "stack.stop" });
  expect(now()).toEqual([serviceDemand("zcp-m")]);
  release();

  const down = account({ m: "offline" });
  const reads = held(down);
  process(down, "start", { actionName: "stack.start" });
  expect(reads.again).toHaveLength(1);
  const ended = { status: "FINISHED", finished: "2026-12-23T12:00:00Z" };
  process(down, "start", { actionName: "stack.start", ...ended });
  expect(reads.again).toHaveLength(2);
  expect(reads.asked).toEqual([serviceDemand("zcp-m")]);
  reads.release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateState.ts | computerPower(candidate, facts.link) → computerPower(candidate, null)
it("ST-COMPUTERS-BACK: A Mate read as stopped offers Start only while HQ has no live link, whichever answer arrives first; breaks: a Mate that is back still offers Start", () => {
  for (const liveFirst of [true, false]) {
    const store = account({ m: "offline" });
    const read = () => {
      const facts = readsOfState(store.state());
      const project = facts.fact("project", "m");
      if (project.kind !== "known") throw new Error("Missing project m");
      const [candidate] = deriveZeropsCandidates(
        { ...project.value, hq: { appId: null, appName: null, kind: "mate", mate: {} } },
        projectContainers.derive(facts, M).services!,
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
      return { stop: row(store).stop, start: state.verbs.start };
    };
    if (liveFirst) hqSays(store, { m: "live" });
    listingReads(store, [zcp("zcp-m", "m", "STOPPED")]);
    if (!liveFirst) hqSays(store, { m: "live" });
    expect(read()).toEqual({ stop: undefined, start: false });
    hqSays(store, { m: "offline" });
    expect(read()).toEqual({ stop: "stopped", start: true });
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | ? { origin: parts.value.origin } → ? {}
it("ST-CONTAINERS-TOLD: A Mate whose link stands runs at the address HQ names, with nothing asked of Zerops, and a project no Mate is placed in stays unasked; breaks: a running Mate has no address to open", () => {
  for (const link of ["live", "restarting"] as const) {
    const store = account({ m: link });
    expect(containers(store)).toMatchObject({
      services: [{ id: "zcp-m", status: "ACTIVE", told: { origin: ADDRESS } }],
    });
    expect(containers(store, "other")).toMatchObject({ services: undefined, unasked: true });
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | (stands === "running" || stands === "failed") → true
it("ST-COMPUTERS-VERBS: A Mate's container takes Restart and Stop while it runs or failed, and neither while it stands otherwise or unread; breaks: a page offers a Restart HQ refuses", () => {
  const store = account({ m: "offline" });
  const verbs = () => mateContainerVerbs.derive(readsOfState(store.state()), ORG);
  expect(verbs()).toEqual({ m: [] });
  for (const status of ["ACTIVE", "SCALING", "FAILED"] as const) {
    containerReads(store, status as ServiceStatus);
    expect(verbs()).toEqual({ m: ["restart", "stop"] });
  }
  for (const status of ["STOPPED", "RESTARTING", "READY_TO_DEPLOY"] as const) {
    containerReads(store, status as ServiceStatus);
    expect(verbs()).toEqual({ m: [] });
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | parts.value.origin === undefined && → false &&
it("ST-NEVER-LINKED: A Mate that never connected has its project's own listing held until HQ names its address; breaks: a Mate being made never opens, or its listing is read for good", () => {
  const store = account(
    { m: undefined },
    { served: { serviceId: "zcp-m", act: "being_made", link: "never" } },
  );
  const { now, release } = held(store);
  expect(now()).toEqual([projectServicesDemand("m")]);
  hqSays(store, { m: "live" });
  expect(now()).toEqual([]);
  release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | if (mate === undefined || mate.entry === "none") return false; → if (mate === undefined) return false;
it("ST-NEVER-LINKED-OUTSIDER: A Mate HQ does not let the reader into has its container alone read, though HQ names no address; breaks: every opening of a colleague lists a project for nothing", () => {
  const store = account(
    { m: "offline" },
    {
      served: { serviceId: "zcp-m", link: "down" },
      person: { mine: false, ownerUserId: "owner", entry: "none" },
    },
  );
  const { now, release } = held(store);
  expect(now()).toEqual([serviceDemand("zcp-m")]);
  release();
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | if (!linkStands(read.derived(hqMateLink, key))) return true; →
it("ST-OWN-LISTING-RUNS: An opened Mate whose link stands needs no listing of its own, and one whose link is down does; breaks: opening a running Mate lists its services for nothing, or a stopped one's page misses the row that starts it", () => {
  const store = account({ m: "live" });
  expect(needsOwnListing(store)).toBe(false);
  hqSays(store, { m: "offline" });
  expect(needsOwnListing(store)).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | if (!read.derived(navigationLive, key.orgId)) return !due(placements); →
it("ST-OWN-LISTING-DUE: HQ lost, an opened Mate is told by its project's own listing; breaks: a Mate opened while HQ is away says nothing of its computer", () => {
  const store = account({ m: "live" });
  hqLost(store);
  expect(needsOwnListing(store)).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | return read.coverage(placements) === "complete" || !due(placements); → return false;
it("ST-OWN-LISTING-UNPLACED: An opened project HQ places no Mate in is told by its own listing; breaks: a project made outside Mate opens without its services", () => {
  expect(needsOwnListing(account({ m: "live" }), "other")).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | const candidates = deriveZeropsCandidates(project.value, services, NO_CONNECTIONS); → const candidates = deriveZeropsCandidates(project.value, [], NO_CONNECTIONS);
it("ST-COMPUTERS-ADDRESS: A container Zerops reads without a public address does not run; breaks: a Mate nobody can open reads as running", () => {
  const store = account({ m: "offline" });
  containerReads(store, "ACTIVE");
  expect(row(store).up).toBe(true);
  containerReads(store, "ACTIVE", { subdomainAccess: false });
  expect(row(store).up).toBe(false);
});
