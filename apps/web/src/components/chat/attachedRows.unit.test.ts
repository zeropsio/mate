import { crewRunsIn } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";

// Lark works the plant shop's code with a crew; its builder Fen has a conversation of its own.
const at = (time: string) => `2026-12-10T${time}.000Z`;

/** The person's message, or the Mate's answer in turn `turn`. */
const said = (id: string, time: string, turn?: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: turn === undefined ? "user" : "assistant",
    text: turn === undefined ? `Asked ${id}` : `Answered ${id}`,
    turnId: turn === undefined ? null : TurnId.make(turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

/** The crew's card that opens a turn of the builder's on piece `taskId`, as the crew sends it. */
const card = (id: string, time: string, taskId: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: "user",
    text: `[Crew task]\n${taskId}`,
    turnId: null,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
    crewCard: {
      kind: "task",
      taskId,
      number: 1,
      title: `Piece ${taskId}`,
      why: "Show opening hours",
      doneWhen: null,
      links: [],
    },
  },
});

/** The crew's latest run, reporting to conversation main for no Board task, started where its crew says. */
const crew = (startedAt: string, itemId?: string): Pick<CrewSnapshot, "run" | "crew"> => {
  const base = crewSnapshotFixture();
  return {
    crew: base.crew,
    run: {
      ...base.run!,
      id: "run-1",
      state: "running",
      startedAt: at(startedAt),
      from: { conversationId: "main", ...(itemId === undefined ? {} : { itemId }) },
    },
  };
};

const main = [
  said("ask-1", "10:00:00"),
  said("answer-1", "10:01:00", "turn-1"),
  said("ask-2", "10:20:00"),
  said("answer-2", "10:21:00", "turn-2"),
];

const runOrder = (snapshot: Pick<CrewSnapshot, "run" | "crew">) =>
  deriveMessagesTimelineRows({
    runCards: turnRunCards(main),
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: main,
    crewRuns: crewRunsIn([{ crewId: "", snapshot }], "main"),
  }).flatMap((row) =>
    row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
  );

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |         itemId: run.itemId, →         itemId: null,
it("CS-CREW-RUN-ITEM: A crew's run for no Board task stands after the item its conversation had last when the run was started, whatever the crew's clock stamped on it, and one whose start named no item at the conversation's end; breaks: a run the crew's clock dates a minute behind the Mate's stands above the words that came before its start", () => {
  // Started while Lark's first answer was the last word, the crew's clock in step.
  expect(runOrder(crew("10:10:00", "answer-1"))).toEqual([
    "ask-1",
    "answer-1",
    "run",
    "ask-2",
    "answer-2",
  ]);
  // The same start with the crew's clock a minute behind.
  expect(runOrder(crew("09:59:00", "answer-1"))).toEqual([
    "ask-1",
    "answer-1",
    "run",
    "ask-2",
    "answer-2",
  ]);
  // An older Mate's crew names no item.
  expect(runOrder(crew("10:10:00"))).toEqual(["ask-1", "answer-1", "ask-2", "answer-2", "run"]);
});

const fen = [
  card("card-1", "10:00:00", "task-1"),
  said("answer-1", "10:05:00", "turn-1"),
  said("more-1", "10:06:00"),
  said("answer-more", "10:07:00", "turn-1b"),
  card("card-2", "10:10:00", "task-2"),
  said("answer-2", "10:15:00", "turn-2"),
];

const pieceOrder = (
  builderPieces: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>,
  handedPieces: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>,
) =>
  deriveMessagesTimelineRows({
    crewmate: true,
    runCards: turnRunCards(fen),
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: fen,
    builderPieces,
    handedPieces,
  }).flatMap((row) =>
    row.kind === "builder-piece"
      ? [`piece:${row.taskId}`]
      : row.kind === "message"
        ? [row.message.id]
        : row.kind === "crew-card"
          ? [row.id]
          : [],
  );

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |   for (const piece of own) place(piece, first.get(piece.id)); →   for (const piece of own) place(piece, last.get(piece.id));
it("CS-PIECE-BY-CARD: A builder's own piece stands under the first turn its crew's card opened, whatever the crew's clock stamped on the piece, and a piece the builder was handed at the foot of its card's chapter, before the turn of a card about another piece; a piece whose card is not in the conversation stands nowhere; breaks: a piece the crew dates seconds after its turn began stands under the next piece's turn", () => {
  expect(pieceOrder([{ id: "task-1", createdAt: at("10:00:00") }], [])).toEqual([
    "card-1",
    "answer-1",
    "piece:task-1",
    "more-1",
    "answer-more",
    "card-2",
    "answer-2",
  ]);
  // The crew's clock six seconds ahead of the turn's.
  expect(pieceOrder([{ id: "task-1", createdAt: at("10:00:06") }], [])).toEqual([
    "card-1",
    "answer-1",
    "piece:task-1",
    "more-1",
    "answer-more",
    "card-2",
    "answer-2",
  ]);
  expect(
    pieceOrder(
      [],
      [
        { id: "task-1", createdAt: at("10:00:00") },
        { id: "task-9", createdAt: at("10:00:00") },
      ],
    ),
  ).toEqual(["card-1", "answer-1", "more-1", "answer-more", "piece:task-1", "card-2", "answer-2"]);
  expect(pieceOrder([{ id: "task-9", createdAt: at("10:00:00") }], [])).toEqual([
    "card-1",
    "answer-1",
    "more-1",
    "answer-more",
    "card-2",
    "answer-2",
  ]);
});

/** A step the Mate ran in turn `turn`: the turn's card holds it, and any note before it. */
const ran = (id: string, time: string, turn: string): TimelineEntry => ({
  id,
  kind: "work",
  createdAt: at(time),
  entry: {
    id,
    createdAt: at(time),
    label: "Ran the build",
    tone: "tool",
    turnId: TurnId.make(turn),
  },
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     row.items.some((item) => "message" in item && item.message?.id === itemId) →     false
it("CS-ITEM-IN-CARD: A crew run started while the conversation's last item was a note the Mate wrote mid-run stands after the card that holds that note, before what came after; breaks: the run, its item found in no row of its own, stands at the conversation's end under turns written after its start", () => {
  // Lark wrote a note, then ran the build, then answered; the crew was started at the note.
  const entries = [
    said("ask-1", "10:00:00"),
    said("note-1", "10:00:20", "turn-1"),
    ran("build-1", "10:00:40", "turn-1"),
    said("answer-1", "10:01:00", "turn-1"),
    said("ask-2", "10:20:00"),
    said("answer-2", "10:21:00", "turn-2"),
  ];
  const order = deriveMessagesTimelineRows({
    runCards: turnRunCards(entries),
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: entries,
    crewRuns: crewRunsIn([{ crewId: "", snapshot: crew("10:00:30", "note-1") }], "main"),
  }).flatMap((row) =>
    row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
  );
  expect(order).toEqual(["ask-1", "answer-1", "run", "ask-2", "answer-2"]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     if (above && !live) continue; →     if (above) continue;
it("CS-LIVE-UNLOADED: A live crew run started at an item of turns not loaded yet, with nothing kept above the loaded turns, stands at their top, under the Load earlier line; breaks: the running crew's card and its Stop are drawn nowhere until earlier turns load", () => {
  const order = deriveMessagesTimelineRows({
    runCards: turnRunCards(main.slice(2)),
    isWorking: false,
    activeTurnStartedAt: null,
    earlierFrom: at("10:20:00"),
    timelineEntries: main.slice(2),
    crewRuns: crewRunsIn([{ crewId: "", snapshot: crew("10:01:30", "answer-1") }], "main"),
  }).flatMap((row) =>
    row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
  );
  expect(order).toEqual(["run", "ask-2", "answer-2"]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     if (live === false && head < 0 && item < 0) continue; →     if (live === false && head < 0 && item < 0 && itemId !== null) continue;
it("CS-ENDED-UNPLACED: A crew run that ended, whose item is in turns not loaded yet or which named none, is not drawn among the loaded turns, while a live one stands at their top; breaks: a run stopped hours ago stands under the Mate's latest answer as if it had just happened", () => {
  const order = (snapshot: Pick<CrewSnapshot, "run" | "crew">) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(main.slice(2)),
      isWorking: false,
      activeTurnStartedAt: null,
      earlierFrom: at("10:20:00"),
      timelineEntries: main.slice(2),
      crewRuns: crewRunsIn([{ crewId: "", snapshot }], "main"),
    }).flatMap((row) =>
      row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
    );
  const ended = (state: "stopped" | "finished", itemId?: string) => {
    const snapshot = crew("10:01:30", itemId);
    return { ...snapshot, run: { ...snapshot.run!, state } };
  };
  expect(order(ended("stopped", "answer-1"))).toEqual(["ask-2", "answer-2"]);
  // An older Mate's crew named no item.
  expect(order(ended("stopped"))).toEqual(["ask-2", "answer-2"]);
  expect(order(ended("finished"))).toEqual(["ask-2", "answer-2"]);
  expect(order(crew("10:01:30", "answer-1"))).toEqual(["run", "ask-2", "answer-2"]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |         : rows.findLastIndex((other) => other.kind === "record" && other.turnId === card); →         : -1;
it("CS-UNHELD-ITEM: A crew run or put whose item is a note in a stretch of a card the page holds but not that note yet stands after that card, found by the item's run, whatever its clock says; breaks: the run, its note held by no row, drops to the conversation's end under turns written after its start", () => {
  // Lark's long turn: the page holds its end only, so the note the crew was started at is unheld;
  // the crew's clock stamps the run after the next ask.
  const entries = [
    said("ask-1", "10:00:00"),
    ran("build-1", "10:00:40", "turn-1"),
    said("answer-1", "10:01:00", "turn-1"),
    said("ask-2", "10:20:00"),
    said("answer-2", "10:21:00", "turn-2"),
  ];
  const order = deriveMessagesTimelineRows({
    runCards: turnRunCards(entries),
    cardPaging: {
      "turn-1": {
        pageRuns: { earlier: "turn-1", later: null },
        counts: { calls: { command: 2 }, tools: {}, edited: 0 },
        hasWork: true,
        holdsLines: true,
        since: at("10:00:35"),
        through: null,
        reading: null,
        outcomeUnread: false,
      },
    },
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: entries,
    crewRuns: crewRunsIn([{ crewId: "", snapshot: crew("10:20:30", "c1/r/1/i/2") }], "main"),
  }).flatMap((row) =>
    row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
  );
  expect(order).toEqual(["ask-1", "answer-1", "run", "ask-2", "answer-2"]);
});
