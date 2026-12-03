import { OperationStopped } from "@t3tools/client-runtime/data";
import { flowChange, ZeropsApiError } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  runVersionLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { overviewSections } from "../projectAutomation/boardChanges.logic";
import { boardItems, boardOf } from "../projectAutomation/taskBoard.logic";
import {
  workBatchBar,
  workBatchList,
  workBatchQueue,
  workBatchSequence,
  type WorkBatchAction,
  type WorkBatchState,
} from "./workBatch.logic";
import { workPhases } from "./work.logic";

const now = Date.parse("2026-02-20T12:00:00Z");
const mateOf = (projectId: string) => ({ name: "Sprig", mine: projectId === "sprig-wren" });

function accepted(number: number, version: number, patch: Partial<HqChange> = {}): HqChange {
  return {
    ...runVersionLiterals.change,
    ...standingLiterals.mergeableAuthor,
    repo: "web",
    number,
    updatedAt: "2026-02-19T12:00:00Z",
    acceptedVersion: { ...runVersionLiterals.version, number: version },
    ...patch,
  };
}

function work(changes: ReadonlyArray<HqChange>, mine: boolean) {
  const sections = overviewSections({
    changes: changes.map((change) => flowChange(change, "https://hq.example")),
    mateOf,
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const board = boardOf([], now, { viewerId: "dana" });
  const rows = boardItems({ state: "known", board }, sections, now);
  return workPhases(rows, undefined, { mateOf }, mine).phases;
}

function checked(changes: ReadonlyArray<HqChange>, mine = false) {
  const { items } = work(changes, mine).preview;
  return { items, queue: workBatchQueue("merge", items, changes) };
}

function working(changes: ReadonlyArray<HqChange>) {
  const { items } = work(changes, false).draft;
  return { items, queue: workBatchQueue("accept", items, changes) };
}

const link = (number: number) => ({ appId: "sprig", repo: "web", number });
const pin = (number: number, expectedVersion: number) => ({
  kind: "merge-reviewed-change",
  link: link(number),
  expectedVersion,
});
const first = accepted(2, 4);
const second = accepted(8, 6);
const third = accepted(12, 9);
const ready = (number: number): HqChange => ({
  ...overviewStandingLiterals.author[0],
  appId: "sprig",
  number,
  mateProjectId: "sprig-wren",
  revision: {
    head: number.toString(16).padStart(40, "0"),
    text: `Draft ${number}`,
    state: "ready",
  },
});
const acceptPin = (number: number) => ({
  kind: "accept-revision",
  link: link(number),
  expectedHead: number.toString(16).padStart(40, "0"),
  expectedText: `Draft ${number}`,
  wish: "change",
});

function sequence(action: WorkBatchAction = "merge") {
  const states: WorkBatchState[] = [];
  const run = workBatchSequence(action, (state) => states.push(state));
  return { run, states };
}

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | if (row.kind !== "change" || !row.waits) return []; → if (row.kind !== "change") return [];
it("WK43: Merge all sends only offered versions waiting for this reader in review order, one settled merge at a time", async () => {
  const changes = [
    { ...first, base: { number: 8, version: 6 }, updatedAt: "2026-02-19T13:00:00Z" },
    second,
    accepted(3, 5, { ...standingLiterals.mergeableOtherMerger, mateProjectId: "sprig-lark" }),
    accepted(10, 7, standingLiterals.notMergedConflict),
  ];
  const { queue } = checked(changes);
  expect(checked(changes, true).queue).toEqual(queue);
  const { run, states } = sequence();
  const landed = Promise.withResolvers<void>();
  const sent: unknown[] = [];
  const done = run.start(queue, async (write) => {
    sent.push(write);
    if (write.link.number === 8) await landed.promise;
  });
  expect(sent).toEqual([pin(8, 6)]);
  expect(states.at(-1)).toMatchObject({ kind: "running", current: link(8), position: 1, total: 2 });
  landed.resolve();
  await done;
  expect(sent).toEqual([pin(8, 6), pin(2, 4)]);
  expect(states.at(-1)).toEqual({
    kind: "done",
    results: [
      { link: link(8), outcome: { kind: "succeeded" } },
      { link: link(2), outcome: { kind: "succeeded" } },
    ],
  });
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | const lead = outcome.kind === "conflict" || (action === "accept" && outcome.kind === "refused"); → const lead = outcome.kind === "refused";
it("WK44: A conflict keeps HQ's reason, leads the remaining Checked rows and leaves the next merge free to land", async () => {
  const { queue } = checked([first, second, third]);
  const { run, states } = sequence();
  const conflict = new OperationStopped("It no longer merges cleanly into main.", "conflict", true);
  await run.start(queue, async ({ link }) => {
    if (link.number === 8) throw conflict;
  });
  const done = states.at(-1);
  expect(done).toEqual({
    kind: "done",
    results: [
      { link: link(2), outcome: { kind: "succeeded" } },
      { link: link(8), outcome: { kind: "conflict", reason: conflict.message } },
      { link: link(12), outcome: { kind: "succeeded" } },
    ],
  });
  const { items } = checked([
    accepted(13, 1, { updatedAt: "2026-02-19T13:00:00Z" }),
    accepted(8, 6, standingLiterals.notMergedConflict),
  ]);
  const list = workBatchList("merge", done!, items);
  expect([...(list.leading?.rows ?? []), ...list.rows].map(({ key }) => key)).toEqual([
    "web#8",
    "web#13",
  ]);
  expect(list.notes?.get("web#8")).toEqual({ kind: "failed", words: conflict.message });
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | if (cause.writeNotSent) return { kind: "unsent", reason: cause.message }; → if (cause.writeNotSent) return { kind: "unconfirmed", reason: cause.message };
it("WK45: Merge all advances after an HQ refusal and ends with the specific status and reason for an unsent or unconfirmed merge", async () => {
  const { queue } = checked([first, second, third]);
  const cases = [
    {
      cause: new OperationStopped("The version changed.", "revision_moved", true),
      kind: "refused",
      follows: [pin(8, 6), pin(12, 9)],
    },
    {
      cause: new OperationStopped("HQ is restarting. Try again shortly.", undefined, false, true),
      kind: "unsent",
      follows: [],
    },
    {
      cause: new ZeropsApiError("HQ may have taken it anyway.", "uncertain"),
      kind: "unconfirmed",
      follows: [],
    },
  ] as const;
  for (const { cause, kind, follows } of cases) {
    const { run, states } = sequence();
    const attempted: unknown[] = [];
    await run.start(queue, async (write) => {
      attempted.push(write);
      if (write.link.number === 2) throw cause;
    });
    expect(attempted).toEqual([pin(2, 4), ...follows]);
    expect(states.at(-1)).toEqual({
      kind: "done",
      results: [
        { link: link(2), outcome: { kind, reason: cause.message } },
        ...follows.map(({ link }) => ({ link, outcome: { kind: "succeeded" } })),
      ],
    });
  }
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | if (current.kind === "stopping" || interrupted) break; → if (interrupted) break;
it("WK46: Stop lets the Accept or Merge already in flight settle and sends none of the rest", async () => {
  const cases = [
    { action: "merge", ...checked([first, second, third]), current: pin(2, 4) },
    { action: "accept", ...working([ready(2), ready(8), ready(12)]), current: acceptPin(2) },
  ] as const;
  for (const { action, queue, current } of cases) {
    const { run, states } = sequence(action);
    const settled = Promise.withResolvers<void>();
    const sent: unknown[] = [];
    const done = run.start(queue, async (write) => {
      sent.push(write);
      if (write.link.number === 2) await settled.promise;
    });
    run.stop();
    expect(states.at(-1)).toMatchObject({ kind: "stopping", current: link(2) });
    settled.resolve();
    await done;
    expect(sent).toEqual([current]);
    expect(states.at(-1)).toEqual({
      kind: "done",
      results: [{ link: link(2), outcome: { kind: "succeeded" } }],
    });
  }
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | state = { kind: "closed" }; → state = WORK_BATCH_IDLE;
it("WK47: Closing the window while a merge is in flight abandons the other versions", async () => {
  const { queue } = checked([first, second, third]);
  const { run, states } = sequence();
  const landed = Promise.withResolvers<void>();
  const sent: unknown[] = [];
  const done = run.start(queue, async (write) => {
    sent.push(write);
    if (write.link.number === 2) await landed.promise;
  });
  run.close();
  landed.resolve();
  await done;
  expect(sent).toEqual([pin(2, 4)]);
  expect(states.at(-1)).toMatchObject({ kind: "running", current: link(2) });
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | action === "merge" ? change.acceptedVersion?.number : undefined → change.acceptedVersion?.number
it("WK65: Accept all advances through offered Drafts in review order and accepts newer work with its own revision pin", async () => {
  const { queue } = working([
    ready(12),
    {
      ...ready(8),
      ...standingLiterals.newerWorkAuthor,
      may: standingLiterals.readyMergeFirst.may,
      acceptedVersion: { ...runVersionLiterals.version, number: 6 },
    },
    { ...ready(5), ...standingLiterals.working },
    { ...ready(4), asks: false, may: [] },
    ready(2),
  ]);
  const { run, states } = sequence("accept");
  expect(workBatchBar("accept", { kind: "idle" }, 2)?.presses.map(({ action }) => action)).toEqual([
    "start",
  ]);
  const firstReceipt = Promise.withResolvers<void>();
  const sent: unknown[] = [];
  const done = run.start(queue, async (write) => {
    sent.push(write);
    if (write.link.number === 2) await firstReceipt.promise;
  });
  expect(sent).toEqual([acceptPin(2)]);
  expect(states.at(-1)).toMatchObject({ kind: "running", current: link(2), position: 1, total: 3 });
  firstReceipt.resolve();
  await done;
  expect(sent).toEqual([acceptPin(2), acceptPin(8), acceptPin(12)]);
  const progress = workBatchBar("accept", states[1]!, queue.length);
  expect(progress?.state.match(/\d+/gu)).toEqual(["2", "3"]);
  expect(progress?.presses.map(({ action }) => action)).toEqual(["stop"]);
  expect(states.map((state) => (state.kind === "running" ? state.position : state.kind))).toEqual([
    1,
    2,
    3,
    "done",
  ]);
});

// witness: apps/web/src/components/zerops/work/workBatch.logic.ts | const lead = outcome.kind === "conflict" || (action === "accept" && outcome.kind === "refused"); → const lead = outcome.kind === "conflict";
it("WK66: A refused Accept keeps HQ's reason, leads the remaining works and lets the next Draft be accepted", async () => {
  const { queue } = working([ready(2), ready(8), ready(12)]);
  const { run, states } = sequence("accept");
  const refusal = new OperationStopped(
    "The Draft changed while you were looking.",
    "revision_moved",
    true,
  );
  await run.start(queue, async ({ link }) => {
    if (link.number === 8) throw refusal;
  });
  const done = states.at(-1)!;
  expect(done).toEqual({
    kind: "done",
    results: [
      { link: link(2), outcome: { kind: "succeeded" } },
      { link: link(8), outcome: { kind: "refused", reason: refusal.message } },
      { link: link(12), outcome: { kind: "succeeded" } },
    ],
  });
  const { items } = working([ready(13), ready(8)]);
  const list = workBatchList("accept", done, items);
  expect(list.rows.map(({ key }) => key)).toEqual(["web#8", "web#13"]);
  expect(list.notes?.get("web#8")).toEqual({ kind: "failed", words: refusal.message });
});
