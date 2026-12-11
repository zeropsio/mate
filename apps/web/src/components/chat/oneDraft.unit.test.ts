import { TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { handedChanges } from "../../design/handed-work.fixtures";
import { acceptedBySettingReport, acceptedBySettingWork } from "../../design/change-rows.fixtures";
import type { TimelineEntry } from "../../session-logic";
import { draftMoves } from "../../zerops/useDraftMoves";
import { conversationWorkPlacement, deriveConversationStructure } from "./conversation.logic";
import { resultRows } from "./runResult.logic";

/** A call of a turn at its own time: a zcp handover naming a Draft, or an edit naming none. */
function call(turnId: TurnId, createdAt: string, opened?: number): TimelineEntry {
  const id = `${turnId}:${createdAt}`;
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: opened === undefined ? "Edit" : "zerops_workflow",
      tone: "tool",
      toolInput: opened === undefined ? { file_path: "index.html" } : { action: "open-change" },
      toolLifecycleStatus: "completed",
      ...(opened === undefined
        ? {}
        : {
            detail: JSON.stringify({
              pullRequest: opened,
              pullRequestUrl: `https://hq.example.test/changes/project/${opened}`,
            }),
          }),
    },
  };
}

// The recorded one-draft run (q1-q3): turn one opened Draft #2, turns two and three only edited it
// in the held lease and pushed, naming it in no zcp call.
const opening = TurnId.make("q1-heading");
const footer = TurnId.make("q2-footer");
const heading = TurnId.make("q3-heading");
const { turns } = deriveConversationStructure({
  timelineEntries: [
    call(opening, "2026-12-11T14:05:00.000Z", 2),
    call(footer, "2026-12-11T14:11:00.000Z"),
    call(heading, "2026-12-11T14:17:00.000Z"),
  ],
  latestTurn: null,
  runningTurnId: null,
  isWorking: false,
  activeTurnStartedAt: null,
});
const placedAt = (moves: Parameters<typeof conversationWorkPlacement>[2]) =>
  [...conversationWorkPlacement(turns, () => false, moves).cards].flatMap(([key, cards]) =>
    cards.map(({ number }) => `${number}@${turns.find((turn) => turn.key === key)?.turnId}`),
  );

// witness: apps/web/src/components/chat/conversation.logic.ts | if (moves.length === 0) return left; → return left;
it("MN575: In one-draft mode the held Draft's note stands under the turn its newest commit was made in, though no call of that turn named it; breaks: a turn that only edits and pushes the held Draft shows no note", () => {
  expect(turns.map((turn) => turn.turnId)).toEqual([opening, footer, heading]);
  expect(placedAt([])).toEqual([`2@${opening}`]);
  expect(placedAt([{ number: 2, movedAt: "2026-12-11T14:11:40.000Z" }])).toEqual([`2@${footer}`]);
  expect(placedAt([{ number: 2, movedAt: "2026-12-11T14:17:40.000Z" }])).toEqual([`2@${heading}`]);
  // A commit older than every turn moves nothing.
  expect(placedAt([{ number: 2, movedAt: "2026-12-11T13:00:00.000Z" }])).toEqual([`2@${opening}`]);
});

// witness: apps/web/src/zerops/useDraftMoves.ts | if (known === undefined || Date.parse(movedAt) > Date.parse(known)) → if (known === undefined)
it("MN576: A Draft's move is its latest either HQ's open list or its own record says, and only this Mate's Drafts move; breaks: a merged Draft's card jumps back to the turn that opened it", () => {
  expect(
    draftMoves("ellis", [
      { number: 2, mateProjectId: "ellis", movedAt: "2026-12-11T14:11:40.000Z" },
      { number: 2, mateProjectId: "ellis", movedAt: "2026-12-11T14:17:40.000Z" },
      { number: 3, mateProjectId: "ellis" },
      { number: 4, mateProjectId: "other", movedAt: "2026-12-11T14:17:40.000Z" },
    ]),
  ).toEqual([{ number: 2, movedAt: "2026-12-11T14:17:40.000Z" }]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | (detail?.task == null && detail?.state !== undefined) → (detail?.task == null && detail?.state === "closed")
it("MN577: A change HQ's open list has dropped while its own record still reads it open keeps its card until the record catches up; breaks: the card vanishes the moment Merge takes the Draft off the open list", () => {
  const facts = { changes: handedChanges({ ...acceptedBySettingWork, rows: [] }) };
  expect(
    resultRows(acceptedBySettingReport.outcome, facts).map((row) => row.change?.link.number),
  ).toEqual([acceptedBySettingWork.ended[0]!.number]);
});
