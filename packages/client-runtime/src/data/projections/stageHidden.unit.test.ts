import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { applicationLadder } from "../../zerops/applicationLadder.ts";
import { changeWorkStatus, stageWorkStatus } from "../../zerops/changeStatus.ts";
import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import { stageLine } from "../../zerops/work/stageLine.ts";
import { withWorkBuilds } from "../../zerops/work/workStep.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import { changeReadId, changeReadOwner } from "../families/hqChangeRead.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { appWork, taskStageStanding } from "./appWork.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { hqChangeMetadata, UNREAD_REVIEW } from "./hqChangeMetadata.ts";
import { projectFlow } from "./projectFlow.ts";
import { withoutStage } from "./stageHidden.ts";
import { stageStanding, workStageMark } from "./stageStanding.ts";
import { KIT_CHANGE } from "./work/__fixtures__/changeSheet.ts";

const key = { orgId: "org", appId: "shop" };
const MERGED = "b".repeat(40);
const revision = { kind: "hq", incarnation: "test", revision: 1 } as const;
type Said = { readonly stage?: boolean; readonly busy?: ["stage"]; readonly failed?: ["stage"] };

/**
 * What each surface says of Stage for merged change 9, HQ's Work saying `said` of it; `seen` is how
 * its deploy to a Stage the reader sees stands, where they see one; `services` what Zerops says that
 * Stage has, unread where absent.
 */
function told(
  said: Said,
  hidden: boolean,
  seen?: "live" | "failed" | "building",
  services?: ReadonlyArray<string>,
) {
  const registry = AtomRegistry.make();
  const store = mountRoster(
    registry,
    "org",
    [{ id: "seen", name: "Stage", status: "ACTIVE" } as never],
    services === undefined
      ? {}
      : {
          services: services.map(
            (name) =>
              ({ id: name, projectId: "seen", clientId: "org", name, status: "ACTIVE" }) as never,
          ),
        },
  );
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [],
          environments:
            seen === undefined
              ? []
              : [
                  {
                    id: HqEnvironmentId.make("seen"),
                    name: "Stage",
                    tier: "stage" as const,
                    target: { kind: "zerops" as const, projectId: ProjectId.make("seen") },
                    sources: ["main"],
                    order: 1,
                    keyHeld: true,
                    keyInvalid: false,
                    release: null,
                    birth: null,
                    jobs: [
                      {
                        id: "1",
                        kind: "deploy",
                        service: "web",
                        sha: MERGED,
                        ref: "main",
                        state: seen,
                        cause: "merge",
                        reason: seen === "failed" ? "port 3000 never opened" : null,
                        appVersionId: null,
                        processId: null,
                        requestedBy: null,
                        at: "2026-12-29T07:50:00Z",
                        endedAt: seen === "building" ? null : "2026-12-29T08:00:00Z",
                        supersededBy: null,
                      },
                    ],
                  },
                ],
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
      repos: [{ ...KIT_CHANGE.repos[0]!, mergedSha: MERGED }],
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
  const { environments } = appEnvironments.derive(read, key);
  const shown = {
    release: workStageMark(work.rows.get("c:9")!, flow),
    board: stageWorkStatus(
      { ...listed, work: withWorkBuilds(listed.work, work.rows.get("c:9")) },
      { environments, ladder: applicationLadder({ environments }) },
    )?.word,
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

// witness: packages/client-runtime/src/data/projections/stageHidden.ts | (work.state === "merged" || work.failed?.includes("stage") === true); → work.failed?.length === 1;
it("PJ-STAGEHIDDEN-REST: A Work kept from saying Stage still says its release; and asks no fix, which HQ asks of merged work for its Stage alone; breaks: a failed release goes unsaid to whoever may not see the Stage, or a fix is asked that tells the Stage failed", () => {
  const ask = { kind: "fix", since: "2026-12-29T08:00:00Z" } as const;
  expect(
    withoutStage({
      state: "merged",
      stands: null,
      busy: ["release"],
      failed: ["stage", "release"],
      ask,
    }),
  ).toEqual({ state: "merged", stands: null, busy: ["release"], failed: ["release"], ask: null });
  // A record that names no failure still asks the fix for its Stage.
  expect(withoutStage({ state: "merged", stands: null, ask }).ask).toBeNull();
  expect(withoutStage({ state: "making", stands: null, failed: ["preview"], ask }).ask).toBe(ask);
});

// witness: packages/client-runtime/src/data/projections/stageHidden.ts | failed: now === "failed", → failed: false,
it("PJ-STAGEHIDDEN-SEEN: Beside a hidden Stage, the Stage the reader sees still says its own deploy failed, with the reason and the fix HQ asks, and says nothing where its own did not; breaks: a failure they can see goes unsaid while its fix is asked", () => {
  const failed = told({ failed: ["stage"] }, true, "failed");
  expect(failed).toMatchObject({ release: "failed-on-stage", ask: "fix" });
  expect(failed.board).toContain("port 3000 never opened");
  expect(told({ failed: ["stage"] }, true, "live")).toMatchObject({
    release: "none",
    board: undefined,
    ask: undefined,
  });
  expect(told({ busy: ["stage"] }, true, "building").release).toBe("deploying-on-stage");
  expect(told({ stage: true }, true, "live")).toMatchObject({
    release: "went-on-stage",
    task: true,
  });
});

// witness: packages/client-runtime/src/data/projections/stageHidden.ts | : { ...work, stands: { ...work.stands, stage: false } }; → : work;
it("PJ-STAGEGONE: A change whose Stage service Zerops answers is gone is not on Stage in its release, on the Board, in a task or in a hidden Stage's company, and HQ's word stands while the services are not read or its deploy failed; breaks: a service removed in Zerops still reads on Stage", () => {
  const off = { release: "none", board: undefined, task: false };
  expect(told({ stage: true }, false, "live", ["api"])).toMatchObject(off);
  expect(told({ stage: true }, false, "live", [])).toMatchObject(off);
  expect(told({ stage: true }, true, "live", ["api"])).toMatchObject(off);
  const on = { release: "went-on-stage", task: true };
  expect(told({ stage: true }, false, "live", ["web"])).toMatchObject(on);
  expect(told({ stage: true }, false, "live")).toMatchObject(on);
  expect(told({ failed: ["stage"] }, false, "failed", [])).toMatchObject({
    release: "failed-on-stage",
  });
});
