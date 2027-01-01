import { CrewTaskState, type CrewAttention } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { CrewWorld, home, lead, newTask, OPTIONS, writer } from "./testing/crewDecideFixture.ts";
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

// witness: apps/server/src/zerops/crew/engine/pieceStands.ts | "delivery-failed": null, → "delivery-failed": "broke",
it("CD-ASKED: A piece's row on Needs you says its word, and one of another piece, one that is over or one about something else says nothing of it; breaks: a piece waits for the person's answer while the card says its builder builds it", () => {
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
    at("rework", row("sent-back", piece.id)),
    at("working", row("delivery-failed", piece.id), row("question", piece.id)),
    at("working", row("delivery-failed", piece.id)),
  ]).toEqual([
    "asks",
    "review",
    "review",
    "broke",
    "building",
    "in",
    "building",
    "asks",
    "building",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | isTurnPurpose(delivery.purpose) && !held.includes(id), → isTurnPurpose(delivery.purpose),
it("CD-HELDSTANDS: A piece whose builder's turn the Mate's update holds back is started, not being built; breaks: the card says a builder builds while nothing reaches it", () => {
  const { idle, piece } = board();
  const task: TaskRecord = { ...piece, state: "working" };
  const state: CrewState = {
    ...idle,
    deliveries: { "e-1": { handle: "backend", purpose: "task" } as never },
  };
  expect([pieceStands(state, task, []), pieceStands(state, task, [], ["e-1"])]).toEqual([
    "building",
    "started",
  ]);
});
