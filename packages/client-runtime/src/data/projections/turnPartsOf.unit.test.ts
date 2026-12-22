import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { automaticChangeRecords } from "../../zerops/__fixtures__/changeNotices.ts";
import { ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { makeAccountStore } from "../store.ts";
import { turnPartsOf } from "./work/index.ts";

const WREN = "wren";
const record = automaticChangeRecords.merged;
const repo = record.repos[0]?.repo ?? "";
const main: HqRun = {
  slot: "main",
  repo,
  part: "appstage",
  host: "appstage",
  commit: null,
  address: "https://appstage-a001-3000.prg1.zerops.app",
  state: "running",
};
const copy: HqRun = {
  slot: "dev",
  repo,
  part: "docsstage",
  host: "docspool",
  change: record.number,
  commit: null,
  address: "https://docspool-a001-3000.prg1.zerops.app",
  state: "running",
};
/** A Draft of docs, whose card draws main's app beside its own copy. */
const draft = {
  ...record,
  appId: "shop",
  mateProjectId: WREN,
  state: "open",
  open: {
    slot: "dev",
    address: copy.address ?? "",
    state: "running",
    runs: [{ repo, part: copy.part, host: copy.host, change: record.number }],
  },
} as const satisfies HqChange;

// witness: packages/client-runtime/src/data/projections/work/index.ts |               stood.has(key) && !own.includes(number) ? [] : [key], →               [key],
it("PJ-TURNMAIN: The app a turn's setup stood up on main keeps its tile under that turn's answer when a later Draft's card draws main beside its copy, and leaves it to the card of a Draft the turn itself left; it asks for the application's detail with no card standing; breaks: the next Draft takes the address away from the answer that gave it, or one turn draws main twice", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [],
      ungrouped: [
        { projectId: WREN, name: "Wren", mate: { face: "", runs: { at: "", runs: [main, copy] } } },
      ],
    },
  });
  const scope = hqAppDetailScope(ORG, "shop");
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "hq-stream",
    members: ["shop/changes"],
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/changes",
        revision: { kind: "hq", incarnation: "i", revision: 1 },
        value: { kind: "changes", value: [draft], unread: 0 },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  const key = (changes: ReadonlyArray<number>, own: ReadonlyArray<number>) => ({
    orgId: ORG,
    projectId: WREN,
    groupId: "shop",
    services: [
      {
        hostname: "appstage",
        url: null,
        words: "Deployed",
        busy: false,
        asleep: false,
        main: true as const,
      },
    ],
    changes,
    own,
  });
  const tiles = (changes: ReadonlyArray<number>, own: ReadonlyArray<number>) =>
    registry
      .get(store.data.project(turnPartsOf, key(changes, own)))
      .parts.map((part) => [part.name, part.main, part.address?.url]);
  const { number } = record;
  expect([tiles([], []), tiles([number], []), tiles([number], [number])]).toEqual([
    [["app", true, main.address]],
    [["app", true, main.address]],
    [],
  ]);
});
