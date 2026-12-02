import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { CrewAttention, CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { readCrewThread } from "~/zerops/crew/useCrew";

import {
  crewStripFace,
  crewStripItem,
  crewStripModels,
  crewStripStanding,
  type CrewStripStanding,
} from "./crew/CrewStrip.logic";
import { CREW_ROW_NO_THREAD } from "./crew/CrewRows.logic";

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

// witness: apps/web/src/components/zerops/crew/CrewStrip.logic.ts | mark: broken ? "failed" : model.needsYou ? "attention" : null, → mark: model.needsYou ? "attention" : broken ? "failed" : null,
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
    ["lead", "backend", "frontend", "erik"].map((handle) => crewStripFace(models.get(handle)!)),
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
