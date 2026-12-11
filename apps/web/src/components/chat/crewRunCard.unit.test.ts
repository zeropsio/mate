import { crewRunsIn } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { crewRunCardId, rowCardAnchors } from "./conversationCards.logic";
import { deriveMessagesTimelineRows, headedTask } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";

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
  itemId?: string,
): Pick<CrewSnapshot, "run" | "crew"> => {
  const base = crewSnapshotFixture();
  return {
    crew: base.crew,
    run: {
      ...base.run!,
      id: `run-${task}`,
      state: "running",
      startedAt: at("10:02"),
      from: { conversationId, task, ...(itemId === undefined ? {} : { itemId }) },
      ...(ask === undefined ? {} : { ask }),
    },
  };
};

// witness: packages/client-runtime/src/zerops/crew/crews.ts |     if (run == null || run.ask !== undefined || run.from?.conversationId !== conversationId) →     if (run == null || run.ask === undefined || run.from?.conversationId !== conversationId)
it("CS9: A crew's run given a Board task stands as its own card at the foot of that task's chapter in the conversation it reports to, beside the Mate's own turn on the same task, and holds the anchor its ask is revealed by; breaks: the Mate's own work on the task leaves the crew's run with no card, so its plan ask and Stop are out of reach", () => {
  const timelineEntries = [
    message("brief-hours", "10:00", { task: hours }),
    message("answer-hours", "10:05", { turn: "turn-hours" }),
    message("brief-tips", "11:00", { task: tips }),
    message("answer-tips", "11:05", { turn: "turn-tips" }),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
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
      ? `crew-run:${row.run.taskId ?? ""}`
      : (headedTask(row)?.taskId ?? (row.kind === "message" ? row.id : null)),
  );
  expect(placed.filter((key) => key !== null)).toEqual([
    "t-hours",
    "answer-hours",
    "crew-run:t-hours",
    "t-tips",
    "answer-tips",
  ]);
  const card = rows.find((row) => row.kind === "crew-run");
  expect(card === undefined ? [] : rowCardAnchors(card)).toEqual([crewRunCardId("run-t-hours")]);
});

/** The crew's end report on run `run`, as the server sends it into the conversation it reports to. */
const report = (id: string, time: string, run: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: "user",
    text: "[Crew report]\nThe crew's run finished.",
    turnId: null,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
    crewCard: {
      kind: "run-end",
      taskId: null,
      number: null,
      title: "Crew run",
      why: "The crew's run finished.",
      doneWhen: null,
      links: [],
      runEnd: {
        run,
        end: { kind: "draft", drafts: [{ host: "webdev", branch: "w", head: "h" }], holding: [] },
        landed: ["Opening hours in the footer"],
      },
    },
  },
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |       (card?.kind === "crew-run" && receipt.run !== undefined && card.run.runId === receipt.run) →       (card?.kind === "crew-run" && receipt.run !== undefined && card.run.runId !== receipt.run)
it("CS11: A crew run's end report standing right under its own run's card, with nothing but dated lines between, is that card's one line, and a report with a turn between it and its run's card, or with no card of its run here, is a card of its own; breaks: a finished run says itself twice in a row, as its card and as its report", () => {
  const told = (timelineEntries: ReadonlyArray<TimelineEntry>, runs: boolean) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Lark", projectId: "p-lark" },
      timelineEntries,
      // Started right after the Mate's early answer, the conversation's last item then.
      crewRuns: runs
        ? crewRunsIn(
            [{ crewId: "", snapshot: crew("main", "t-hours", undefined, "answer-early") }],
            "main",
          )
        : [],
    }).flatMap((row): ReadonlyArray<string | boolean> =>
      row.kind === "crew-card"
        ? [row.toldByRunCard === true]
        : row.kind === "crew-run"
          ? ["run"]
          : row.kind === "seam" && row.seam === "gap"
            ? ["gap"]
            : [],
    );
  const own = message("answer-early", "10:00", { turn: "turn-early" });
  // An hour and more after the last word: a dated line stands over the report.
  const reported = report("report", "11:30", "run-t-hours");
  expect(told([own, reported], true)).toEqual(["run", "gap", true]);
  expect(told([own, reported], false)).toEqual(["gap", false]);
  expect(
    told(
      [
        own,
        // The person asks something while the crew works, and the Mate answers.
        {
          id: "asked",
          kind: "message",
          createdAt: at("10:20"),
          message: {
            id: MessageId.make("asked"),
            role: "user",
            text: "Is the footer done yet?",
            turnId: null,
            streaming: false,
            createdAt: at("10:20"),
            updatedAt: at("10:20"),
          },
        },
        message("answer-asked", "10:25", { turn: "turn-asked" }),
        reported,
      ],
      true,
    ),
  ).toEqual(["run", "gap", false]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     const floor = live === true ? rows.findIndex((other) => other.id === EARLIER_SEAM_ID) + 1 : 0; →     const floor = 0;
it("CS-LIVEFLOOR: A live crew run that started before the conversation's loaded turns stands under their Load earlier line, never above it among what was kept from earlier; breaks: the running crew's card and its Stop hide behind Load earlier turns", () => {
  // An answer kept from an earlier turn, then the loaded turns from 10:30.
  const timelineEntries = [
    message("kept", "09:00", { turn: "turn-kept" }),
    message("brief-tips", "10:30", { task: tips }),
    message("answer-tips", "10:35", { turn: "turn-tips" }),
  ];
  // Started at the kept answer, or at an item of the turns not loaded yet.
  for (const itemId of ["kept", "not-loaded"]) {
    const rows = deriveMessagesTimelineRows({
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Lark", projectId: "p-lark" },
      earlierFrom: at("10:30"),
      timelineEntries,
      runCards: turnRunCards(timelineEntries),
      crewRuns: crewRunsIn(
        [{ crewId: "", snapshot: crew("main", hours.id, undefined, itemId) }],
        "main",
      ),
    });
    const ids = rows.map((row) => row.id);
    const seam = ids.indexOf("seam:earlier");
    expect(seam).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(`crew-run:run-${hours.id}`)).toBe(seam + 1);
  }
});
