import type { HqWait } from "@t3tools/shared/hqStream";
import { AtomRegistry } from "effect/reactivity";
import { expect, it, onTestFinished } from "vite-plus/test";

import {
  followWaitsCompared,
  WAITS_LATE_MS,
  WAITS_STILL_MS,
} from "./accountRuntime/waitsCompared.ts";
import type { HqWaitsCompared } from "./adapters/hq.ts";
import { hqAppDetailScope } from "./families/hqAppDetail.ts";
import { hqMatesScope } from "./families/hqMate.ts";
import {
  hqAppChangesScope,
  hqAppReleasesScope,
  hqAppsScope,
  hqAppWaitsScope,
  matePartsScope,
  placementsScope,
  type HqAppChangesValue,
} from "./families/hqNavigation.ts";
import { hqProtocolScope } from "./families/hqProtocol.ts";
import type { ScopeKey } from "./model.ts";
import type { Row } from "./reducer.ts";
import { makeAccountStore } from "./store.ts";

const ORG = "orchard";
const APP = "shop";
const SINCE = "2026-12-20T08:00:00Z";
type HqAsk = NonNullable<HqAppChangesValue["asks"]>[string];
const review: HqAsk = { kind: "review", since: SINCE };
/** HQ's row of that ask on change 1. */
const row: HqWait = { kind: "work", key: "c:1", need: "review", since: SINCE };

/** An organization of one application, its lists of what waits compared; time moves by hand. */
function compared(options: { readonly waits?: 1 } = { waits: 1 }) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  let revision = 0;
  const say = (scope: ScopeKey, rows: ReadonlyArray<Pick<Row, "family" | "id" | "value">>) => {
    revision += 1;
    if (store.state().streams.get(scope)?.phase !== "live")
      for (const event of [
        { kind: "demand", demanded: true },
        { kind: "attempt" },
        { kind: "handshake" },
      ] as const)
        store.dispatch({ kind: "stream", key: scope, event, now: 0 });
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope, generation: store.state().streams.get(scope)?.generation ?? 0 }],
      reset: true,
      rows: rows.map((each) => ({
        ...each,
        revision: { kind: "hq", incarnation: "seed", revision },
      })) as ReadonlyArray<Row>,
      removals: [],
    });
    store.dispatch({
      kind: "hq-ready",
      scopes: [{ scope, generation: store.state().streams.get(scope)?.generation ?? 0 }],
    });
    if (store.state().streams.get(scope)?.phase !== "live")
      store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  };
  const due = new Set<{ readonly ms: number; readonly run: () => void }>();
  const told: HqWaitsCompared[] = [];
  let clock = 0;
  const stop = followWaitsCompared({
    store,
    orgId: ORG,
    compared: (comparison) => void told.push(comparison),
    later: (ms, run) => {
      const wait = { ms, run };
      due.add(wait);
      return () => void due.delete(wait);
    },
    now: () => clock,
  });
  onTestFinished(() => {
    stop();
    store.close();
    registry.dispose();
  });
  say(hqProtocolScope(ORG), [
    { family: "hqProtocol", id: ORG, value: { protocol: 2, appWork: 1, ...options } },
  ]);
  say(placementsScope(ORG), []);
  say(hqMatesScope(ORG), []);
  say(matePartsScope(ORG), []);
  say(hqAppsScope(ORG), [{ family: "hqApp", id: APP, value: { id: APP, name: "Shop" } }]);
  say(hqAppReleasesScope(ORG), [{ family: "hqAppReleases", id: APP, value: { id: APP } }]);
  return {
    told,
    /** The waits set and not cancelled. */
    due: () => [...due].map(({ ms }) => ms),
    /** Both lists have stood still for as long as the comparison waits, and `slept` longer. */
    still: (slept = 0) => {
      clock += WAITS_STILL_MS + slept;
      for (const wait of [...due]) {
        due.delete(wait);
        wait.run();
      }
    },
    web: (asks: Readonly<Record<string, HqAsk>>) =>
      say(hqAppChangesScope(ORG), [
        { family: "hqAppChanges", id: APP, value: { id: APP, changes: [], asks } },
      ]),
    hq: (rows: ReadonlyArray<HqWait>) =>
      say(hqAppWaitsScope(ORG), [{ family: "hqAppWaits", id: APP, value: { id: APP, rows } }]),
    screen: () =>
      store.dispatch({
        kind: "stream",
        key: hqAppDetailScope(ORG, APP),
        event: { kind: "demand", demanded: true },
        now: 0,
      }),
  };
}

// witness: packages/client-runtime/src/data/accountRuntime/waitsCompared.ts | if (apart === told) return; → if (told !== null) return;
it("ST-WAITS-COMPARED: HQ hears once that its rows and the tab's agree, and again when they part; breaks: nothing tells that the two lists differ, so the menu's number moves to HQ's rows while they are wrong", () => {
  const { told, due, still, web, hq } = compared();
  web({ "c:1": review });
  expect(due()).toEqual([]);
  hq([row]);
  expect(due()).toEqual([WAITS_STILL_MS]);
  still();
  expect(told).toEqual([{ hq: 1, web: 1, apart: [] }]);
  // Both lists move together: they agree as before, and nothing is told.
  web({ "c:1": review, "c:2": review });
  hq([row, { ...row, key: "c:2" }]);
  still();
  expect(told).toHaveLength(1);
  web({ "c:1": review });
  still();
  expect(told.slice(1)).toEqual([
    {
      hq: 2,
      web: 1,
      apart: [{ kind: "work", place: APP, key: "c:2", need: "review", differs: "only-hq" }],
    },
  ]);
});

// witness: packages/client-runtime/src/data/accountRuntime/waitsCompared.ts | cancel = (options.later ?? later)(WAITS_STILL_MS, () => { → (options.later ?? later)(WAITS_STILL_MS, () => {
it("ST-WAITS-STILL: A list that moves before the wait ends starts it again; breaks: one write that reaches the two lists by two ways is told as a difference of the rule", () => {
  const { told, due, still, web, hq } = compared();
  web({});
  hq([]);
  hq([row]);
  web({ "c:1": review });
  expect(due()).toEqual([WAITS_STILL_MS]);
  still();
  expect(told).toEqual([{ hq: 1, web: 1, apart: [] }]);
});

// witness: packages/client-runtime/src/data/accountRuntime/waitsCompared.ts | if (now() - since > WAITS_STILL_MS + WAITS_LATE_MS) return wait(said); →
it("ST-WAITS-SLEPT: A tab that slept through its wait waits again before it compares; breaks: a tab that wakes with HQ's newest rows unread tells a difference that no reader sees", () => {
  const { told, due, still, web, hq } = compared();
  hq([]);
  web({ "c:1": review });
  still(WAITS_LATE_MS + 1);
  expect(told).toEqual([]);
  expect(due()).toEqual([WAITS_STILL_MS]);
  hq([row]);
  still();
  expect(told).toEqual([{ hq: 1, web: 1, apart: [] }]);
});

// witness: packages/client-runtime/src/data/accountRuntime/waitsCompared.ts | PERSONS_KEY.has(row.kind) || →
it("ST-WAITS-IDS: A difference is told in kinds and ids, a key a person worded left out, with whether a screen held the application's detail; breaks: a repository's or a crewmate's name lands in HQ's log, or a difference of another read is taken for one of the rule", () => {
  const { told, still, web, hq, screen } = compared();
  web({ "c:1": { ...review, title: "Leah's autumn labels" } });
  hq([
    { ...row, since: "2026-12-21T08:00:00Z", stopped: true },
    { kind: "release-failed", key: "release:v3" },
    { kind: "mate", key: "thread-7", need: "planReady" },
  ]);
  screen();
  still();
  expect(told).toEqual([
    {
      hq: 3,
      web: 1,
      apart: [
        {
          kind: "mate",
          place: APP,
          key: "thread-7",
          need: "planReady",
          differs: "only-hq",
          detail: true,
        },
        { kind: "release-failed", place: APP, differs: "only-hq", detail: true },
        {
          kind: "work",
          place: APP,
          key: "c:1",
          need: "review",
          differs: "stopped",
          detail: true,
        },
        { kind: "work", place: APP, key: "c:1", need: "review", differs: "since", detail: true },
      ],
    },
  ]);
});

// witness: packages/client-runtime/src/data/accountRuntime/waitsCompared.ts | if (hqProtocolOf(read, orgId)?.waits !== WAITS_PROTOCOL) return null; →
it("ST-WAITS-OLD-HQ: An HQ that says no rows is told nothing; breaks: a frame it does not know closes its socket", () => {
  const { due, web, hq } = compared({});
  web({ "c:1": review });
  hq([]);
  expect(due()).toEqual([]);
});
