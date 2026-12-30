import type { HqChange } from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { changeWorkStatus, stageWorkStatus } from "../../zerops/changeStatus.ts";
import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import { stageLine } from "../../zerops/work/stageLine.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import { changeReadId, changeReadOwner } from "../families/hqChangeRead.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { appWork, taskStageStanding } from "./appWork.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { hqChangeMetadata, UNREAD_REVIEW } from "./hqChangeMetadata.ts";
import { projectFlow } from "./projectFlow.ts";
import { withoutStage } from "./stageHidden.ts";
import { stageStanding, workStageMark } from "./stageStanding.ts";
import { KIT_CHANGE } from "./work/__fixtures__/changeSheet.ts";

const key = { orgId: "org", appId: "shop" };
const revision = { kind: "hq", incarnation: "test", revision: 1 } as const;
type Said = { readonly stage?: boolean; readonly busy?: ["stage"]; readonly failed?: ["stage"] };

/** What each surface says of Stage for merged change 9, HQ's Work saying `said` of it. */
function told(said: Said, hidden: boolean) {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", []);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [],
          environments: [],
          ...(hidden ? { hiddenEnvironments: [{ id: "stage", tier: "stage" }] } : {}),
        },
      ],
    },
  });
  const commit = (scope: ScopeKey, rows: ReadonlyArray<Row>) => {
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] as const)
      store.dispatch({ kind: "stream", key: scope, now: 0, event });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: readsOfState(store.state()).stream(scope).generation,
      via: "hq-stream",
      members: rows.map(({ id }) => id),
      rows,
    });
    store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } });
  };
  const verdict = {
    title: "Checkout",
    state: "merged",
    ask: said.failed === undefined ? null : { kind: "fix", since: "2026-12-29T08:00:00Z" },
    busy: said.busy ?? [],
    failed: said.failed ?? [],
    stands: { stage: said.stage ?? false, release: "carried", reason: null, liveIn: null },
  } as const;
  const change = (number: number) =>
    ({
      ...KIT_CHANGE,
      appId: "shop",
      number,
      state: "merged",
      work: { ...verdict, key: `c:${number}`, stands: { ...verdict.stands, since: null } },
    }) as HqChange;
  commit(hqAppDetailScope("org", "shop"), [
    {
      family: "hqAppDetail",
      id: "shop/changes",
      revision,
      value: { kind: "changes", value: [change(9)], unread: 0 },
    },
  ]);
  const owner = changeReadOwner({ link: { appId: "shop", number: 4 } });
  commit(changeMetadataScope("org", owner), [
    {
      family: "hqChangeMetadata",
      id: changeReadId("org", owner),
      revision,
      value: { change: change(4), review: UNREAD_REVIEW },
    },
  ]);
  const decoded = (at: string, raw: unknown): Row => ({
    family: "hqAppWork",
    id: appWorkRecordId("shop", at),
    revision,
    value: hqAppWorkFamily.hq!.decode(raw, at, { orgId: "org", ownerId: "shop" })!,
  });
  commit(hqAppWorkScope("org", "shop"), [
    decoded("work", {
      phases: { making: [], checked: [], live: null },
      notStarted: [],
      release: {
        candidate: "candidate-A",
        carries: ["c:9"],
        gate: "open",
        reason: null,
        tag: "v1.0.0",
        inFlight: null,
        outside: 0,
      },
      live: null,
    }),
    decoded("work:c:9", {
      ...verdict,
      task: null,
      change: 9,
      standing: null,
      mine: true,
      holder: null,
      conversations: [],
    }),
  ]);
  const read = readsOfState(store.state());
  const work = appWork.derive(read, key);
  const flow = projectFlow.derive(read, { ...key, hqAddress: undefined, viewer: undefined });
  const listed = hqAppDetail.derive(read, key).changes![0]!;
  const opened = hqChangeMetadata.derive(read, { orgId: "org", owner });
  const own = opened.kind === "read" ? opened.detail.change : undefined;
  const standing = stageStanding(flow, work);
  const shown = {
    release: workStageMark(work.rows.get("c:9")!, flow),
    board: stageWorkStatus(listed, {})?.word,
    change: changeWorkStatus(own!).word,
    task: taskStageStanding(() => listed.work, { change: null, changes: [9] } as never),
    ask: listed.work?.ask?.kind,
    place: stageLine(standing, { kind: "board", canAdd: true })?.text,
  };
  registry.dispose();
  return shown;
}

// witness: packages/client-runtime/src/data/projections/stageHidden.ts | some(({ tier }) => tier === "stage") === true → some(({ tier }) => tier === "production") === true
it("PJ-STAGEHIDDEN: A reader who may not see a Stage reads nothing of what runs, is built or failed there, on the release sheet, the Board, a change or the place; breaks: HQ's one Work answer tells them the hidden Stage runs a change, or that there is no Stage", () => {
  const nothing = told({}, true);
  expect(nothing).toMatchObject({ release: "none", task: false });
  expect([nothing.board, nothing.ask, nothing.place]).toEqual([undefined, undefined, undefined]);
  for (const said of [{ stage: true }, { busy: ["stage"] }, { failed: ["stage"] }] satisfies Said[])
    expect(told(said, true)).toEqual(nothing);
  expect(told({ stage: true }, false)).toMatchObject({ release: "went-on-stage", task: true });
  expect(told({ failed: ["stage"] }, false)).toMatchObject({ release: "failed-on-stage" });
  expect(told({}, false).place).toBe("not added");
});

// witness: packages/client-runtime/src/data/projections/stageHidden.ts | filter((build) => build !== "stage"); → filter(() => false);
it("PJ-STAGEHIDDEN-REST: A Work kept from saying Stage still says its release; breaks: a failed release goes unsaid to whoever may not see the Stage", () => {
  const ask = { kind: "fix", since: "2026-12-29T08:00:00Z" } as const;
  expect(
    withoutStage({ stands: null, busy: ["release"], failed: ["stage", "release"], ask }),
  ).toEqual({ stands: null, busy: ["release"], failed: ["release"], ask });
});
