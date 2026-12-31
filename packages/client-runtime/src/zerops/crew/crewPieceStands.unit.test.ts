import type { CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewRunRead } from "./crewRunStanding.ts";
import { builderPiecePart } from "./builderWork.ts";
import {
  crewPieceOrdinal,
  crewPieceRead,
  crewPieceStands,
  crewRunWorkOf,
} from "./crewPieceStands.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const run = { ...fixture.run!, startedAt: "2026-09-27T09:00:00.000Z" };
const piece = (id: string, patch: Partial<CrewTask> = {}): CrewTask => ({
  ...fixture.board.tasks[0]!,
  id,
  createdAt: "2026-09-27T09:10:00.000Z",
  ...patch,
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | const at = counted.indexOf(taskId); → const at = counted.length - 1;
it("CA-ORDINAL: A piece's sheet numbers it among the pieces its run's card counts, and one not counted has no number; breaks: the sheet says Piece 3/4 while the run's card counts 2", () => {
  const work = crewRunWorkOf(
    {
      board: { tasks: [piece("a"), piece("b"), piece("dropped")] },
      work: {
        run: run.id,
        tasks: ["a", "b", "dropped"],
        counted: ["a", "b"],
        done: 0,
        proposed: 0,
      },
    },
    run,
  );
  expect([crewPieceOrdinal(work, "a"), crewPieceOrdinal(work, "dropped"), work.count]).toEqual([
    { at: 1, of: 2 },
    null,
    { inCode: 0, total: 2 },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | count: progress === undefined ? null : { inCode: progress.done, total: progress.total }, → count: { inCode: 0, total: tasks.length },
it("CA-OLDERMATE: A Mate that does not say what its run is made of shows its pieces, those an earlier run left open too, and the count only where it sends one; breaks: a crew started again on what was left shows no piece, or the web counts by a rule of its own and says another number than the Mate", () => {
  const before = { createdAt: "2026-09-27T08:00:00.000Z" };
  const board = {
    tasks: [
      piece("a"),
      piece("left", { ...before, state: "ready" }),
      piece("in-before", { ...before, state: "landed", landedAt: "2026-09-27T08:30:00.000Z" }),
      piece("dropped", { ...before, state: "discarded" }),
    ],
  };
  const silent = crewRunWorkOf({ board }, run);
  const says = crewRunWorkOf({ board, progress: { done: 1, total: 3 } }, run);
  expect([silent.tasks.map(({ id }) => id), silent.count, says.count]).toEqual([
    ["a", "left"],
    null,
    { inCode: 1, total: 3 },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | return task.standing === undefined || task.standing === "unknown" → return task.standing !== undefined
it("CA-STANDS: A piece stands where its Mate says, whatever its state would tell, and by its state only where the Mate says nothing or a word this build does not know; breaks: a piece whose builder asked reads as being built", () => {
  const by = { needs: [], run: crewRunRead(fixture), working: new Set([piece("a").owner]) };
  const at = (patch: Partial<CrewTask>) => crewPieceStands(piece("a", patch), by);
  expect([
    at({ state: "working", standing: "asks" }),
    at({ state: "working", standing: "unknown" }),
    at({ state: "blocked", waitsFor: "mate" }),
  ]).toEqual(["asks", "building", "asks-mate"]);
});

// witness: packages/client-runtime/src/zerops/crew/builderWork.ts | ...(asks ? { asks: true as const } : {}), → ...(landed ? { asks: true as const } : {}),
it("CA-ASKSFIRST: A builder's own piece that asked something says so on its card, as its sheet does; breaks: the card says its builder is building it while it waits for the person's answer", () => {
  const builder = fixture.crewmates[1]!;
  const asks = (patch: Partial<CrewTask>) =>
    builderPiecePart(piece("a", patch), builder, Date.parse(run.startedAt), "runs").part.asks ??
    false;
  expect([
    asks({ state: "blocked" }),
    asks({ state: "blocked", standing: "asks" }),
    asks({ state: "working", standing: "building" }),
  ]).toEqual([true, true, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crewPieceStands.ts | leftByStop: discarded && standing === "next", → leftByStop: discarded,
it("CA-PIECEWORD: A piece its run's stop put down is no dropped one, an answered one is closed but not in the code, one under its check is not finished, and one that asks says so whatever its state; breaks: a stopped piece's sheet says it was dropped, or an answered one says it went in", () => {
  const facts = (patch: Partial<CrewTask>) => {
    const { stage, ...read } = crewPieceRead(piece("a", patch));
    return [stage, ...Object.entries(read).flatMap(([fact, holds]) => (holds ? [fact] : []))];
  };
  expect([
    facts({ state: "discarded", standing: "next" }),
    facts({ state: "discarded", standing: "dropped" }),
    facts({ state: "landed", standing: "in" }),
    facts({ state: "answered" }),
    facts({ state: "checking", standing: "checking" }),
    facts({ state: "blocked" }),
    facts({ state: "working", standing: "asks-mate" }),
    facts({ state: "blocked", standing: "building" }),
  ]).toEqual([
    ["discarded", "finished", "discarded", "leftByStop"],
    ["discarded", "finished", "discarded"],
    ["landed", "finished", "landed"],
    ["answered", "finished", "closed"],
    ["checking"],
    ["blocked", "asks"],
    ["working", "asks"],
    ["blocked"],
  ]);
});
