import { crewRunsIn } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { crewRunCardId, rowCardAnchors } from "./conversationCards.logic";
import { deriveMessagesTimelineRows, headedTask } from "./MessagesTimeline.logic";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;

/** A task's brief, which heads its chapter, or the Mate's answer in its own turn on it. */
const message = (
  id: string,
  time: string,
  fields: {
    readonly task?: { readonly id: string; readonly title: string };
    readonly turn?: string;
  },
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: fields.task === undefined ? "assistant" : "user",
    text: fields.task === undefined ? "Opening hours now stand in the footer." : fields.task.title,
    turnId: fields.turn === undefined ? null : TurnId.make(fields.turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
    ...(fields.task === undefined
      ? {}
      : {
          task: { kind: "board", putBy: "u-rhea", title: fields.task.title },
          taskId: fields.task.id,
        }),
  },
});

const hours = { id: "t-hours", title: "Show opening hours" };
const tips = { id: "t-tips", title: "Show care tips" };

/** A crew's latest run, reporting to `conversationId` for `task`, started by a card or not. */
const crew = (
  conversationId: string,
  task: string,
  ask?: string,
): Pick<CrewSnapshot, "run" | "crew"> => {
  const base = crewSnapshotFixture();
  return {
    crew: base.crew,
    run: {
      ...base.run!,
      id: `run-${task}`,
      state: "running",
      startedAt: at("10:02"),
      from: { conversationId, task },
      ...(ask === undefined ? {} : { ask }),
    },
  };
};

// witness: packages/client-runtime/src/zerops/crew/crews.ts |     if (run == null || run.ask !== undefined || run.from?.conversationId !== conversationId) →     if (run == null || run.ask === undefined || run.from?.conversationId !== conversationId)
it("CS+2: A crew's run given a Board task stands as its own card at the foot of that task's chapter in the conversation it reports to, beside the Mate's own turn on the same task, and holds the anchor its ask is revealed by; breaks: the Mate's own work on the task leaves the crew's run with no card, so its plan ask and Stop are out of reach", () => {
  const rows = deriveMessagesTimelineRows({
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries: [
      message("brief-hours", "10:00", { task: hours }),
      message("answer-hours", "10:05", { turn: "turn-hours" }),
      message("brief-tips", "11:00", { task: tips }),
      message("answer-tips", "11:05", { turn: "turn-tips" }),
    ],
    crewRuns: crewRunsIn(
      [
        { crewId: "", snapshot: crew("main", hours.id) },
        // A run a crew-run card started stands in that card; one reporting elsewhere is not here.
        { crewId: "crew2", snapshot: crew("main", tips.id, "card-tips") },
        { crewId: "crew3", snapshot: crew("other", tips.id) },
      ],
      "main",
    ),
  });
  const placed = rows.map((row) =>
    row.kind === "crew-run"
      ? `crew-run:${row.run.taskId ?? ""}:${row.inChapter ? "in-chapter" : "alone"}`
      : (headedTask(row)?.taskId ?? (row.kind === "message" ? row.id : null)),
  );
  expect(placed.filter((key) => key !== null)).toEqual([
    "t-hours",
    "answer-hours",
    "crew-run:t-hours:in-chapter",
    "t-tips",
    "answer-tips",
  ]);
  const card = rows.find((row) => row.kind === "crew-run");
  expect(card === undefined ? [] : rowCardAnchors(card)).toEqual([crewRunCardId("run-t-hours")]);
});
