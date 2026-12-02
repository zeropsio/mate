import { crewRunKeepsWords, crewStripPlanWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewAttention, CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { readCrewThread } from "~/zerops/crew/useCrew";

import {
  crewStripItem,
  crewStripModels,
  crewStripStanding,
  type CrewStripStanding,
} from "./crew/CrewStrip.logic";
import { crewModeLine } from "./crew/CrewHead.logic";
import { CREW_RUN_DEFAULT_LIMITS } from "./crew/CrewRunDialog.logic";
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

/** The crew as the line reads it: its rows, nobody's turn running. */
function read(snapshot: CrewSnapshot) {
  const view = deriveCrewView(snapshot, [], readCrewThread);
  const models = crewStripModels({
    snapshot,
    view,
    mateName: "Fen",
    threadOf: () => CREW_ROW_NO_THREAD,
  });
  return {
    models,
    standing: crewStripStanding({
      snapshot,
      models,
      handles: view.crewmates.map((each) => each.crewmate.handle),
      workingCount: 0,
      mateName: "Fen",
      meter: "plan",
      plan: "your Claude plan",
      nowMs: NOW,
    }),
  };
}

// witness: apps/web/src/components/zerops/crew/CrewRows.logic.ts | return { face, mark: broken ? "failed" : needsYou ? "attention" : null, needsYou }; → return { face, mark: needsYou ? "attention" : broken ? "failed" : null, needsYou };
it("MN345: A crewmate on the conversation's line wears its Crew tab row's face, marked amber while it needs the viewer and red while something of it is broken, red outranking amber; breaks: the line shows a crewmate idle while it asks the viewer, or amber while its checks fail", () => {
  const { models } = read(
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

// witness: apps/web/src/components/zerops/crew/CrewStrip.logic.ts | const waits = (task: CrewTask) => WAITS.has(task.state) || asked.has(task.id); → const waits = (task: CrewTask) => WAITS.has(task.state);
it("MN346: The crew's plan on the line counts every piece but a dropped or only proposed one, done the ones in the Mate's code; a piece the viewer is asked about waits on them and is not also being built, and queued pieces come next; breaks: the line counts a dropped piece, or work waiting on the person reads as being built", () => {
  const { plan } = read(crewSnapshotFixture()).standing;
  expect({
    done: plan?.done,
    total: plan?.total,
    building: plan?.building.map((piece) => piece.id),
    next: plan?.next.map((piece) => piece.id),
  }).toEqual({
    done: 2,
    total: 7,
    building: [],
    next: ["task-15"],
  });
});

// witness: apps/web/src/components/zerops/crew/CrewStrip.logic.ts | piece: model.line2?.tone === "ink-2" ? model.line2.text : null, → piece: model.line2?.tone === "muted" ? model.line2.text : null,
it("MN347: What needs the viewer on the line is one row per crewmate that needs them, in the crew's order, naming the piece it is on, with Review only where what it needs first is finished work; breaks: a crewmate with two needs counts twice, Review is offered for a question, or the row cannot say what the crewmate is on", () => {
  const { needs } = read(
    crewSnapshotFixture({
      attention: [
        row("question", "erik", "task-14", "Which market first?"),
        row("ready-to-land", "frontend", "task-13"),
        row("parked", "erik", "task-17", "the check timed out twice"),
      ],
    }),
  ).standing;
  expect(
    needs.map((need) => ({ handle: need.handle, piece: need.piece, review: need.review })),
  ).toEqual([
    { handle: "frontend", piece: "HUD shows the ammo count", review: "task-13" },
    { handle: "erik", piece: "Write the business plan", review: null },
  ]);
});

const standingOf = (
  needs: number,
  plan: { readonly done: number; readonly total: number } | null,
): CrewStripStanding => ({
  needs: Array.from({ length: needs }, (_, index) => ({
    handle: `crewmate-${index}`,
    piece: null,
    line: { text: "It asks you something.", tone: "ink" },
    review: null,
  })),
  plan: plan === null ? null : { ...plan, building: [], next: [], moreNext: 0 },
  run: null,
});

// witness: apps/web/src/components/zerops/crew/CrewStrip.logic.ts | const waits = standing.needs.length > 0; → const waits = standing.needs.length > 1;
it("MN349: The crew's one item on the line says how far its plan is and carries the amber dot while even one crewmate waits on the viewer, and with no plan it stands only while something waits; breaks: a crew whose one crewmate asks the person shows a plain count and the question goes unseen", () => {
  expect([
    crewStripItem(standingOf(1, { done: 0, total: 39 })),
    crewStripItem(standingOf(0, { done: 3, total: 17 })),
    crewStripItem(standingOf(1, null)),
    crewStripItem(standingOf(0, null)),
  ]).toEqual([
    { plan: { done: 0, total: 39 }, waits: true },
    { plan: { done: 3, total: 17 }, waits: false },
    { plan: null, waits: true },
    null,
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewHead.logic.ts | crewRunLimitsWords(run, elapsedMs, input.meter, input.plan), → crewRunLimitsWords(run, run.elapsedMs, input.meter, input.plan),
it("MN350: The Crew tab's head says how far the crew's plan is and where a run working on its own stands against its limits exactly as the conversation's line does, its clock running on while a crewmate works, and at rest the limits the next run keeps; breaks: the tab and the line disagree on how far the plan is or on the run's time, or the head loses its limits at rest and the rows jump when a run starts", () => {
  const running = crewSnapshotFixture({
    run: { ...crewSnapshotFixture().run!, countingFrom: "2026-09-27T09:50:00.000Z" },
  });
  const atRest = crewSnapshotFixture({ run: null });
  const head = (snapshot: CrewSnapshot) =>
    crewModeLine({
      run: snapshot.run,
      workingCount: 1,
      tasks: snapshot.board.tasks,
      waitsOnYou: false,
      nowMs: NOW,
      meter: "plan",
      plan: "your Claude plan",
    });
  const line = (snapshot: CrewSnapshot) => {
    const view = deriveCrewView(snapshot, [], readCrewThread);
    const standing = crewStripStanding({
      snapshot,
      models: crewStripModels({
        snapshot,
        view,
        mateName: "Fen",
        threadOf: () => CREW_ROW_NO_THREAD,
      }),
      handles: view.crewmates.map((each) => each.crewmate.handle),
      workingCount: 1,
      mateName: "Fen",
      meter: "plan",
      plan: "your Claude plan",
      nowMs: NOW,
    });
    return {
      progress:
        standing.plan === null ? null : crewStripPlanWord(standing.plan.done, standing.plan.total),
      limits: standing.run,
    };
  };
  expect(
    [head(running), head(atRest)].map(({ progress, limits }) => ({ progress, limits })),
  ).toEqual([
    line(running),
    {
      progress: line(atRest).progress,
      limits: crewRunKeepsWords(CREW_RUN_DEFAULT_LIMITS, "plan", "your Claude plan"),
    },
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
