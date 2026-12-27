import { CrewTaskState, type CrewAttention } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { CrewWorld, home, lead, newTask, OPTIONS, writer } from "./crewDecideFixture.ts";
import { pieceStands } from "./pieceStands.ts";
import type { CrewState, TaskRecord } from "./state.ts";

/** A run on, its builder's one piece on the board and nobody at work. */
const board = () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Build it");
  w.press({ _tag: "start", ...OPTIONS });
  w.quiet();
  const idle: CrewState = {
    ...w.state,
    deliveries: {},
    members: { ...w.state.members, backend: { ...w.state.members.backend!, active: null } },
  };
  const works: CrewState = {
    ...idle,
    members: {
      ...idle.members,
      backend: { ...idle.members.backend!, active: { runId: "r-1" } as never },
    },
  };
  return { idle, works, piece: w.task(1) };
};

const row = (kind: CrewAttention["kind"], taskId: string) => ({ kind, taskId });

// witness: apps/server/src/zerops/crew/engine/pieceStands.ts | return works ? "building" : "started"; → return "building";
it("CD-STANDS: Each state of a piece is one word of who acts on it, whether its crewmate works or not; breaks: the card says a builder builds a piece nobody works on, or leaves a state with no word", () => {
  const { idle, works, piece } = board();
  const words = CrewTaskState.literals.map((state) => {
    const task: TaskRecord = { ...piece, state };
    return [state, pieceStands(idle, task, []), pieceStands(works, task, [])];
  });
  expect(words).toEqual([
    ["proposed", "proposed", "proposed"],
    ["queued", "next", "next"],
    ["working", "started", "building"],
    ["rework", "started", "building"],
    ["blocked", "asks-lead", "asks-lead"],
    ["merging", "checking", "checking"],
    ["checking", "checking", "checking"],
    ["review", "checking", "checking"],
    ["ready", "checking", "checking"],
    ["landing", "checking", "checking"],
    ["waiting-on-you", "review", "review"],
    ["landed", "in", "in"],
    ["answered", "answered", "answered"],
    ["reviewed", "reviewed", "reviewed"],
    ["parked", "broke", "broke"],
    ["discarded", "dropped", "dropped"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/pieceStands.ts | if (row !== undefined) return ROW_STANDS[row.kind] ?? "broke"; → if (row === undefined) return "broke";
it("CD-ASKED: A piece's row on Needs you says its word, and one of another piece or one that is over says nothing of it; breaks: a piece waits for the person's answer while the card says its builder builds it", () => {
  const { works, piece } = board();
  const at = (state: TaskRecord["state"], ...needs: ReadonlyArray<ReturnType<typeof row>>) =>
    pieceStands(works, { ...piece, state }, needs);
  expect([
    at("working", row("question", piece.id)),
    at("ready", row("ready-to-land", piece.id)),
    at("review", row("review-wait", piece.id)),
    at("checking", row("check-failed", piece.id)),
    at("working", row("question", "another")),
    at("landed", row("question", piece.id)),
  ]).toEqual(["asks", "review", "review", "broke", "building", "in"]);
});
