import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { graceOver, liveZerops, ORG, processValue, zeropsVersion } from "./__fixtures__/account.ts";
import { seedHqNavigation } from "./__fixtures__/hqNavigation.ts";
import { hqMateComputersScope } from "./families/hqMateComputers.ts";
import { runningScope } from "./families/process.ts";
import { COMPARE_WITHIN_MS, compareOpening, holdMateComputers } from "./mateComputers.ts";
import type { ScopeKey } from "./model.ts";
import { mateRow } from "./projections/mate/index.ts";
import { hqToldComputers } from "./projections/mate/mateComputer.ts";
import type { Row } from "./reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "./store.ts";
import type { StreamEvent } from "./streamMachine.ts";

const CONTAINER = {
  id: "zcp-m",
  projectId: "m",
  base: "zcp@1",
  ports: [{ port: 8080, scheme: "http" }],
};

/** An organization whose HQ places the Mate `m`; Zerops lists it and the project `other`. */
function account(subdomainAccess = true): AccountStore {
  const store = placed();
  for (const input of listing(subdomainAccess)) store.dispatch(input);
  return store;
}

function placed(): AccountStore {
  const store = makeAccountStore(AtomRegistry.make());
  seedHqNavigation(store, ORG, {
    structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
  });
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

function hqSays(store: AccountStore, scope: ScopeKey, rows: ReadonlyArray<Row>) {
  const step = (event: StreamEvent) =>
    store.dispatch({ kind: "stream", key: scope, now: 0, event });
  if (store.state().streams.get(scope)?.phase !== "live") {
    step({ kind: "demand", demanded: true });
    step({ kind: "attempt" });
    step({ kind: "handshake" });
  }
  const generation = store.state().streams.get(scope)?.generation ?? 0;
  store.dispatch({
    kind: "delivery",
    scopes: [{ scope, generation }],
    via: "hq-stream",
    reset: false,
    rows,
    removals: [],
  });
  store.dispatch({ kind: "hq-ready", scopes: [{ scope, generation }] });
  step({ kind: "baseline-committed" });
}

let revision = 1;
const computers = (
  store: AccountStore,
  states: Readonly<Record<string, string>>,
  project = "ACTIVE",
) =>
  hqSays(
    store,
    hqMateComputersScope(ORG),
    Object.entries(states).map(([id, status]) => ({
      family: "hqMateComputers",
      id,
      value: { id, project, containers: [{ id: `zcp-${id}`, status }] },
      revision: { kind: "hq", incarnation: "test", revision: ++revision },
    })),
  );

const row = (store: AccountStore, projectId: string) =>
  mateRow.derive(readsOfState(store.state()), { orgId: ORG, projectId });

// witness: packages/client-runtime/src/data/projections/mate/mateComputer.ts | if (!read.derived(hqComputersCurrent, key.orgId)) return listed; → if (listed !== undefined) return listed;
it("ST-COMPUTERS-DRAWN: A Mate's computer reads as HQ says while HQ's states are current, and as Zerops' list says once they are not; breaks: the menu keeps showing a stopped Mate as running until Zerops' list catches up", () => {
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

const NOW = Date.parse("2026-12-23T12:00:00Z");

function held(store: AccountStore) {
  let asks = 0;
  const release = holdMateComputers({
    store,
    orgId: ORG,
    openedAt: 0,
    demandDetail: () => () => {},
    askAgain: () => void asks++,
    compared: () => {},
    now: () => 0,
    wallNow: () => NOW,
    later: () => () => {},
  });
  return { asks: () => asks, release };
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

// witness: packages/client-runtime/src/data/mateComputers.ts | if (!view.listStands) return false; →
it("ST-COMPUTERS-ONCE: An opening asks HQ for the computers once, whatever parts Zerops' list arrives in; breaks: every opening costs HQ and Zerops a second question", () => {
  const store = placed();
  computers(store, { m: "ACTIVE" });
  const { asks, release } = held(store);
  for (const input of listing()) store.dispatch(input);
  expect(row(store, "m").up).toBe(true);
  expect(asks()).toBe(0);
  release();
});

const words = (hq: string, list: string) => [{ projectId: "m", hq, list }];

// witness: packages/client-runtime/src/data/mateComputers.ts | if (now.hq === was.hq) return "list-followed"; → if (now.hq === was.hq) return "hq-followed";
it("ST-COMPUTERS-COMPARED: An opening is compared once both sources answered; where they differ it says which one changed to the other's state, or that neither did; breaks: Zerops' list is taken out over differences nobody can explain", () => {
  const both = { hqStands: true, listStands: true };
  const same = compareOpening(0);
  expect(
    same({ hqStands: true, listStands: false, words: words("running", "unlisted") }, 400),
  ).toEqual({ wakeAt: 400 + COMPARE_WITHIN_MS });
  expect(same({ ...both, words: words("running", "running") }, 900)).toEqual({
    done: { ms: 400, listMs: 900, mates: 1, apart: [] },
  });
  const after = (hq: string, list: string, at: number) => {
    const step = compareOpening(0);
    step({ ...both, words: words("stopped", "running") }, 1_000);
    return step({ ...both, words: words(hq, list) }, at);
  };
  const apart = (then: string) => ({
    done: {
      ms: 1_000,
      listMs: 1_000,
      mates: 1,
      apart: [{ projectId: "m", hq: "stopped", list: "running", then }],
    },
  });
  expect(after("stopped", "stopped", 3_000)).toEqual(apart("list-followed"));
  expect(after("running", "running", 3_000)).toEqual(apart("hq-followed"));
  expect(after("starting", "starting", 3_000)).toEqual(apart("both-moved"));
  expect(after("stopped", "running", 3_000)).toEqual({ wakeAt: 1_000 + COMPARE_WITHIN_MS });
  expect(after("stopped", "running", 1_000 + COMPARE_WITHIN_MS)).toEqual(apart("stayed"));
});

// witness: packages/client-runtime/src/data/mateComputers.ts | ...(hqAt === undefined ? { unread: true as const } : {}), →
it("ST-COMPUTERS-UNREAD: An opening whose HQ or whose Zerops list never answered is counted as that, with no differences; breaks: an outage of one source reads as agreement", () => {
  const until = COMPARE_WITHIN_MS;
  const noHq = compareOpening(0);
  noHq({ hqStands: false, listStands: true, words: words("unlisted", "running") }, 0);
  expect(
    noHq({ hqStands: false, listStands: true, words: words("unlisted", "running") }, until),
  ).toEqual({ done: { ms: until, listMs: 0, mates: 1, unread: true, apart: [] } });
  const noList = compareOpening(0);
  noList({ hqStands: true, listStands: false, words: words("running", "unlisted") }, 0);
  expect(
    noList({ hqStands: true, listStands: false, words: words("running", "unlisted") }, until),
  ).toEqual({ done: { ms: 0, mates: 1, apart: [] } });
});
