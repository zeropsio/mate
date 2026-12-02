import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewRun, CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { type CrewRunViewer, crewRunNow } from "./crewRunCard.logic.ts";
import { crewRunDock } from "./crewRunDock.logic.ts";

const KEY = "card-a";
const HERE = "conversation-a";
const FIXTURE = crewSnapshotFixture();
const RUN: CrewRun = { ...FIXTURE.run!, ask: KEY, from: { conversationId: HERE } };
const OWNER: CrewRunViewer = { kind: "runs" };
/** A run started from the Crew tab: no card names it. */
const { ask: _ask, from: _from, ...UNNAMED } = RUN;

const crewOn = (fields: Partial<CrewSnapshot> = {}): CrewSnapshot =>
  crewSnapshotFixture({ run: RUN, ...fields });

/** The decision over the run as its card draws it, read in the Mate's own conversation. */
const dockOf = (
  crew: CrewSnapshot,
  fields: {
    readonly viewer?: CrewRunViewer;
    readonly cardOnScreen?: boolean;
    readonly watching?: boolean;
    readonly crewChat?: boolean;
  } = {},
) =>
  crewRunDock({
    card: crewRunNow({
      crew,
      working: new Set(),
      mateName: "Fen",
      viewer: fields.viewer ?? OWNER,
      ready: true,
      stops: true,
      meter: "plan",
      plan: "your Claude plan",
      nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
      opensTab: true,
      opensChanges: true,
    }),
    crew,
    conversationId: HERE,
    cardOnScreen: fields.cardOnScreen ?? false,
    watching: fields.watching ?? false,
    crewChat: fields.crewChat ?? false,
  });

// witness: apps/web/src/components/ask/crewRunDock.logic.ts | if (waits === null || input.watching || input.crewChat || input.cardOnScreen) return null; → if (waits === null || input.watching || input.crewChat) return null;
it("AK28: While something of the crew's current run waits on its reader and the run's card is not in view, the run stands above the composer of the Mate's own conversation, and goes to its card only where that card stands in this conversation; with its card in view, nothing waiting on the reader, a reader who only reads along or in a crewmate's chat it does not; breaks: one screen says the same wait twice, or the dock leads to a card in another conversation", () => {
  const docked = (dock: ReturnType<typeof dockOf>) =>
    dock === null ? "none" : `docks, card ${dock.card ?? "none"}`;
  expect([
    docked(dockOf(crewOn())),
    docked(dockOf(crewOn(), { cardOnScreen: true })),
    docked(dockOf(crewOn({ run: { ...RUN, from: { conversationId: "conversation-b" } } }))),
    docked(dockOf(crewOn({ run: UNNAMED }))),
    docked(dockOf(crewOn(), { viewer: { kind: "reads", lock: "reads-along", owner: "Dana" } })),
    docked(dockOf(crewOn(), { watching: true })),
    docked(dockOf(crewOn(), { crewChat: true })),
  ]).toEqual([
    `docks, card ${KEY}`,
    "none",
    "docks, card none",
    "docks, card none",
    "none",
    "none",
    "none",
  ]);
});

// witness: apps/web/src/components/ask/crewRunCard.logic.ts | { face: question.task.owner, waited: since(question.row?.at) }, → { waited: since(question.row?.at) },
it("AK29: The crew's run above the composer wears the face of the crewmate what waits is about — whose finished piece waits for review, who asks — and the lead's for the plan; breaks: the lead's face stands over a builder's question, so the person answers the wrong crewmate", () => {
  const noPlan = FIXTURE.attention.filter((row) => row.kind !== "plan");
  const without = (id: string) => FIXTURE.board.tasks.filter((task) => task.id !== id);
  expect([
    dockOf(crewOn())?.face?.handle,
    dockOf(crewOn({ attention: noPlan }))?.face?.handle,
    dockOf(crewOn({ attention: noPlan, board: { tasks: without("task-13") } }))?.face?.handle,
  ]).toEqual(["lead", "frontend", "erik"]);
});
