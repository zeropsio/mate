import {
  crewInCodeWord,
  crewRunKeepsWords,
  crewRunLimitsWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewAttention, CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { readCrewThread } from "~/zerops/crew/useCrew";

import { type CrewRunViewer, crewRunNow } from "../ask/crewRunCard.logic";
import { crewStripModels, crewStripPress } from "./crew/CrewStrip.logic";
import { crewHeadMode } from "./crew/CrewHead.logic";
import {
  CREW_RUN_DEFAULT_LIMITS,
  crewRunStanding,
  crewSetupSeat,
  crewSetupStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_ROW_NO_THREAD, crewPrimaryNeed, type CrewRowAction } from "./crew/CrewRows.logic";

const NOW = Date.parse("2026-09-27T10:00:00.000Z");

const row = (
  kind: CrewAttention["kind"],
  handle: string,
  taskId: string,
  text: string | null = null,
): CrewAttention => ({
  id: `${kind}:${taskId}`,
  kind,
  handle,
  taskId,
  text,
  paths: [],
  host: null,
  at: "2026-09-27T09:30:00.000Z",
});

/** Each crewmate's row as the line reads it, nobody's turn running. */
function modelsOf(snapshot: CrewSnapshot) {
  const view = deriveCrewView(snapshot, [], readCrewThread);
  return crewStripModels({
    snapshot,
    view,
    mateName: "Fen",
    threadOf: () => CREW_ROW_NO_THREAD,
  });
}

/** The crew's current run as the header reads it, Backend at work. */
const runNow = (snapshot: CrewSnapshot, viewer: CrewRunViewer = { kind: "runs" }) =>
  crewRunNow({
    crew: snapshot,
    working: new Set(["backend"]),
    mateName: "Fen",
    viewer,
    ready: true,
    stops: true,
    meter: "plan",
    plan: "your Claude plan",
    nowMs: NOW,
    opensTab: true,
    opensChanges: true,
  });

const modeOf = (snapshot: CrewSnapshot) =>
  crewHeadMode(
    crewRunStanding(
      {
        snapshot,
        working: new Set(["backend"]),
        mateName: "Fen",
        nowMs: NOW,
        meter: "plan",
        plan: "your Claude plan",
        acts: true,
        canFix: () => true,
      },
      snapshot.run,
    ),
  );

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | ? { text: readying, tone: "muted" } → ? { text: "Getting its copy ready…", tone: "muted" }
it("MN470: Crew setup, the Crew tab and the conversation's Crew ask agree while a builder runs copy setup, and setup stays open until the copy is ready", () => {
  const [lead, builder] = crewSnapshotFixture().crewmates;
  const lane = { ...builder!.lane!, state: "setting-up" as const, detail: "pnpm install" };
  const crewmate = { ...builder!, lane, openTaskId: null };
  const snapshot = crewSnapshotFixture({ crewmates: [lead!, crewmate] });
  const setup = crewSetupStanding(snapshot.crewmates, "Fen");
  const ask = crewSetupSeat(crewmate, { mateName: "Fen", working: false, tasks: [] });
  const tab = modelsOf(snapshot).get(crewmate.handle);

  expect(ask).toMatchObject({ tone: "working", readying: true });
  expect(setup.copies.get(crewmate.handle)?.readying).toBe(ask.words);
  expect(tab?.line3?.text).toBe(ask.words);
  expect(setup.ready).toBe(false);
  expect(
    crewSetupStanding(
      [lead!, { ...crewmate, lane: { ...lane, state: "ready", detail: null } }],
      "Fen",
    ).ready,
  ).toBe(true);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | broken || needs.some((need) => crewNeedBroken(need.kind)) → false
it("MN345: A crewmate on the conversation's line wears its Crew tab row's face, marked amber while it needs the viewer and red while something of it is broken, red outranking amber; breaks: the line shows a crewmate idle while it asks the viewer, or amber while its checks fail", () => {
  const models = modelsOf(
    crewSnapshotFixture({
      attention: [
        row("check-failed", "backend", "task-12", "2 tests fail"),
        row("ready-to-land", "frontend", "task-13"),
        row("question", "erik", "task-14", "Which market first?"),
      ],
    }),
  );
  expect(
    ["lead", "backend", "frontend", "erik"].map((handle) => {
      const model = models.get(handle)!;
      return { face: model.pose, mark: model.mark };
    }),
  ).toEqual([
    { face: "idle", mark: null },
    { face: "needs", mark: "failed" },
    { face: "done", mark: "attention" },
    { face: "needs", mark: "attention" },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | crewRunLimitParts(ownRun, elapsedMs, meter, plan) → crewRunLimitParts(ownRun, ownRun.elapsedMs, meter, plan)
it("MN350: The Crew tab's head says where a run working on its own stands against its limits, its clock running on while a crewmate works, and at rest the limits the next run keeps; breaks: the head's clock stands still while the crew works, or the head loses its limits at rest and the rows jump when a run starts", () => {
  const run = { ...crewSnapshotFixture().run!, countingFrom: "2026-09-27T09:50:00.000Z" };
  const head = (snapshot: CrewSnapshot) => modeOf(snapshot).limits;
  expect([head(crewSnapshotFixture({ run })), head(crewSnapshotFixture({ run: null }))]).toEqual([
    // Ten minutes on the clock since it last counted, a crewmate at work all of them.
    crewRunLimitsWords(run, run.elapsedMs + 10 * 60_000, "plan", "your Claude plan"),
    crewRunKeepsWords(CREW_RUN_DEFAULT_LIMITS, "plan", "your Claude plan"),
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | if (models.some((model) => model.plan)) return "plan"; → if (models.every((model) => model.plan)) return "plan";
it("MN351: The Crew tab fills one press only: the lead's plan's Start while a plan waits, else the first press the viewer is offered of the first crewmate that needs them, in the crew's order; breaks: a crew waiting on three things shows three filled presses, or a question outshouts the plan's Start", () => {
  const need = (id: string, kinds: ReadonlyArray<CrewRowAction["kind"]>) => ({
    id,
    line: { text: id, tone: "ink" as const },
    actions: kinds.map(
      (kind) => ({ kind, label: kind, line: kind, handle: "x", taskId: id }) as CrewRowAction,
    ),
  });
  const offered = (action: CrewRowAction) => action.kind !== "ask";
  expect([
    crewPrimaryNeed(
      [
        { plan: false, needs: [] },
        { plan: false, needs: [need("only-ask", ["ask"])] },
        { plan: false, needs: [need("question", ["answer"]), need("ready", ["review"])] },
        { plan: false, needs: [need("conflict", ["command"])] },
      ],
      offered,
    ),
    crewPrimaryNeed(
      [
        { plan: true, needs: [] },
        { plan: false, needs: [need("question", ["answer"])] },
      ],
      offered,
    ),
    crewPrimaryNeed([{ plan: false, needs: [need("only-ask", ["ask"])] }], offered),
  ]).toEqual(["question", "plan", null]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | return run !== null && (ask === null || run.ask === ask) ? run : null; → return run !== null && run.ask === ask ? run : null;
it("MN368: The crew's press on the conversation's line counts the crew's current run as the run's card does, whichever card started it — its pieces in the Mate's code against all its pieces — and never a piece an earlier run added; breaks: the header says 2 of 7 while the run's card says 1 of 7, or shows nothing for a run started from the Crew tab", () => {
  // The run started at 08:00 from the Crew tab: Camera shake went in at 07:55, before it.
  const fixture = crewSnapshotFixture();
  const snapshot = crewSnapshotFixture({
    attention: [],
    board: {
      tasks: fixture.board.tasks.map((task) =>
        task.id === "task-10" ? { ...task, landedAt: "2026-09-27T07:55:00.000Z" } : task,
      ),
    },
  });
  const press = crewStripPress({
    card: runNow(snapshot),
    models: modelsOf(snapshot),
    watching: true,
    acts: true,
  });
  expect(press?.look === "quiet" ? press.meter : press).toEqual({ inCode: 1, total: 7 });
});

const reviewWaits: CrewAttention = {
  id: "ready-to-land:task-13",
  kind: "ready-to-land",
  handle: "frontend",
  taskId: "task-13",
  text: null,
  paths: [],
  host: null,
  at: "2026-09-27T09:30:00.000Z",
};

// witness: apps/web/src/components/zerops/crew/CrewStrip.logic.ts |           ? { kind: "tab", ...offered(action.label, action.line) } →           ? null
it("MN369: The crew's press on the conversation's line turns amber exactly while one of its seats wears a mark that needs the viewer or the run's card waits on them — in the words of what the card's one press is about where the run waits, else saying a crewmate needs them and, in its popover, who and for what in their rows' own words with the first one's own press where its row has one and the viewer may act, whether a run is on, has ended or there is none — and a viewer who only reads along sees it quiet with no such line; breaks: a seat wears an amber mark while the press beside it reads a quiet 1/1, the popover says Finished while a crewmate's question waits on the viewer, the header stays quiet while the card asks for a review, or a colleague reading along is told 1 to review", () => {
  const fixture = crewSnapshotFixture();
  const waits = crewSnapshotFixture({ attention: [reviewWaits] });
  const atRest = crewSnapshotFixture({ run: null, attention: [] });
  const noRunAsks = crewSnapshotFixture({ run: null, attention: [reviewWaits] });
  // The run ended with its pieces in the code; Erik asks about something outside it.
  const endedAsks = crewSnapshotFixture({
    run: { ...fixture.run!, state: "finished" },
    board: { tasks: fixture.board.tasks.filter((task) => task.state === "landed") },
    attention: [
      { ...reviewWaits, id: "question:erik", kind: "question", handle: "erik", taskId: null },
    ],
  });
  const reads: CrewRunViewer = { kind: "reads", lock: "someone-else", owner: "Dana" };
  const seen = (snapshot: CrewSnapshot, viewer: CrewRunViewer, watching: boolean) => {
    const card = runNow(snapshot, viewer);
    const press = crewStripPress({
      card,
      models: modelsOf(snapshot),
      watching,
      acts: viewer.kind === "runs",
    });
    const asked = press?.look === "waits" ? press.asked : null;
    return [
      press?.look ?? null,
      press?.look === "waits" ? press.from : null,
      card?.waits?.kind ?? null,
      asked === null ? null : asked.lines.map((line) => line.handle),
      asked?.press?.kind ?? null,
    ];
  };
  expect([
    seen(waits, { kind: "runs" }, false),
    seen(waits, reads, false),
    seen(waits, { kind: "runs" }, true),
    seen(endedAsks, { kind: "runs" }, false),
    seen(noRunAsks, { kind: "runs" }, false),
    seen(noRunAsks, { kind: "runs" }, true),
    seen(atRest, { kind: "runs" }, false),
  ]).toEqual([
    ["waits", "run", "review", null, null],
    ["waits", "crew", null, ["frontend"], null],
    ["quiet", null, "review", null, null],
    ["waits", "crew", null, ["erik"], "tab"],
    ["waits", "crew", null, ["frontend"], "review"],
    [null, null, null, null, null],
    [null, null, null, null, null],
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewHead.logic.ts | progress: standing.progress?.words ?? null, → progress: null,
it("MN370: The Crew tab's head counts the crew's current run as the run's card and the line's press do — its pieces in the Mate's code of its pieces — and never a piece an earlier run added; breaks: the Crew tab says 2 of 8 while the card and the header say 1 of 7", () => {
  // The run started at 08:00: Camera shake went in at 07:55, before it.
  const fixture = crewSnapshotFixture();
  const snapshot = crewSnapshotFixture({
    attention: [],
    board: {
      tasks: fixture.board.tasks.map((task) =>
        task.id === "task-10" ? { ...task, landedAt: "2026-09-27T07:55:00.000Z" } : task,
      ),
    },
  });
  const header = crewStripPress({
    card: runNow(snapshot),
    models: modelsOf(snapshot),
    watching: true,
    acts: true,
  });
  const head = modeOf(snapshot);
  expect({
    head: head.progress,
    header: header?.look === "quiet" ? header.meter : header,
  }).toEqual({
    head: crewInCodeWord(1, 7, "Fen"),
    header: { inCode: 1, total: 7 },
  });
});

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts |       const owner = crewNeedOwner(row, crew.crewmates); →       const owner = row.handle;
it("MN464: Something the crew sent a conversation of no crewmate's that never arrived stands on the lead's seat in the line's popover, whose press tries it again where it can go again and else sets it aside, both for that row; breaks: the header says Needs you for good over a row nobody can press", () => {
  const delivery = (id: string, retry: boolean): CrewAttention => ({
    ...row("delivery-failed", "lead", id, "Words of what did not arrive."),
    id,
    handle: null,
    taskId: null,
    ...(retry ? { retry: true as const } : {}),
  });
  const pressOf = (attention: CrewAttention) => {
    const snapshot = crewSnapshotFixture({ run: null, attention: [attention] });
    const press = crewStripPress({
      card: runNow(snapshot),
      models: modelsOf(snapshot),
      watching: false,
      acts: true,
    });
    const asked = press?.look === "waits" ? press.asked : null;
    return [
      asked?.lines.map((line) => line.handle),
      asked?.press?.kind === "command" ? asked.press.command : null,
    ];
  };
  expect([pressOf(delivery("release", true)), pressOf(delivery("hold", false))]).toEqual([
    [["lead"], { _tag: "operationContinue", handle: "lead", operationId: "release" }],
    [["lead"], { _tag: "operationDiscard", handle: "lead", operationId: "hold" }],
  ]);
});
