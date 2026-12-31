import { askKeyOf } from "@t3tools/shared/agentCards";
import { crewRunsIn } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { type CrewCard, MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";
import { crewCardKeyAt } from "../ask/crewRunAsk.logic";
import { crewRunEndKey, crewRunEndsOf } from "./useCrewRunEnds";
import { crewToldOf } from "../../zerops/crew/crewTold";
import { crewCardOf } from "./conversation.logic";
import { headCrewPieces } from "./timelineRows/crewRows.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";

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

type Feed = Pick<CrewSnapshot, "run" | "crew" | "board">;

/**
 * The crew's latest run, reporting to conversation main for no Board task, started where its crew
 * says; with `landedAt`, a piece it worked went into Lark's code then.
 */
const crew = (startedAt: string, itemId?: string, landedAt?: string): Feed => {
  const base = crewSnapshotFixture();
  return {
    crew: base.crew,
    board: {
      tasks: base.board.tasks.map((task) =>
        landedAt !== undefined && task.state === "landed"
          ? { ...task, landedAt: at(landedAt) }
          : task,
      ),
    },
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

const runOrder = (snapshot: Feed) =>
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

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |   for (const piece of own) place(piece, first.get(piece.id)); →   for (const piece of own) place(piece, last.get(piece.id));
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

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts |     const heads = taskId === null ? row.task.typed === undefined : taskId !== open; →     const heads = taskId === null ? row.task.typed === undefined : taskId === open;
it("CS-PIECEONCE: In its crewmate's conversation a piece's title heads the first of the crew's messages about it and none after, until a message about another piece, and a handed piece whose work went in is said at its foot alone; breaks: every message of the crew's repeats the piece's title, and its end stands twice", () => {
  const landed: TimelineEntry = {
    id: "landed-1",
    kind: "work",
    createdAt: at("10:08:00"),
    entry: {
      id: "landed-1",
      createdAt: at("10:08:00"),
      label: "It went in",
      tone: "info",
      crewSeam: { seam: "landed", taskId: "task-1", number: 1, commit: "a1b2c3d" },
    },
  };
  const entries = [
    card("card-1", "10:00:00", "task-1"),
    said("answer-1", "10:05:00", "turn-1"),
    card("card-1b", "10:06:00", "task-1"),
    said("answer-1b", "10:07:00", "turn-1b"),
    landed,
    card("card-2", "10:10:00", "task-2"),
    said("answer-2", "10:15:00", "turn-2"),
  ];
  const drawn = (handed: ReadonlyArray<string>) =>
    deriveMessagesTimelineRows({
      crewmate: true,
      runCards: turnRunCards(entries),
      isWorking: false,
      activeTurnStartedAt: null,
      timelineEntries: entries,
      handedPieces: handed.map((id) => ({ id, createdAt: at("10:00:00") })),
    }).flatMap((row) =>
      row.kind === "crew-card"
        ? [row.heads === true ? `title over ${row.id}` : row.id]
        : row.kind === "builder-piece"
          ? [`foot of ${row.taskId}`]
          : row.kind === "message" && row.taskOutcomes !== undefined
            ? row.taskOutcomes.map(({ seam }) => `went in: ${"taskId" in seam ? seam.taskId : ""}`)
            : row.kind === "crew-seam"
              ? ["went in"]
              : [],
    );
  expect(drawn(["task-1"])).toEqual([
    "title over card-1",
    "card-1b",
    "foot of task-1",
    "title over card-2",
  ]);
  // One no foot stands for keeps the crew's own word that it went in.
  expect(drawn([]).filter((row) => row.startsWith("went in"))).toHaveLength(1);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |   return input.crewmate === true ? placed : crewErrands(placed); →   return placed;
it("CS-CREWERRAND: What a crewmate asks its Mate and the Mate's run and answer for it are one line of the Mate's conversation, which holds both, while an errand whose answer puts something to the person, and every turn the person asked for, stands open; breaks: the Mate's answers to its crew read as words to the person, or a question to the person is folded away", () => {
  const asked = (id: string, time: string): TimelineEntry => {
    const entry = card(id, time, "task-1");
    if (entry.kind !== "message") return entry;
    return {
      ...entry,
      message: {
        ...entry.message,
        crewCard: {
          ...entry.message.crewCard!,
          kind: "question",
          why: "My copy has no mail key.",
          links: [{ kind: "crewmate", handle: "fen" }],
        },
      },
    };
  };
  const puts = (id: string, time: string, turn: string): TimelineEntry => {
    const entry = said(id, time, turn);
    if (entry.kind !== "message") return entry;
    const text = ["Which one?", "```crew-ask", "title: A crew for the shop", "```"].join("\n");
    return { ...entry, message: { ...entry.message, text } };
  };
  const entries = [
    said("ask-1", "10:00:00"),
    said("answer-1", "10:01:00", "turn-1"),
    asked("errand-1", "10:02:00"),
    said("answer-2", "10:04:00", "turn-2"),
    asked("errand-2", "10:05:00"),
    puts("answer-3", "10:06:00", "turn-3"),
    asked("errand-3", "10:07:00"),
    said("answer-4", "10:08:00", "turn-4"),
    said("ask-2", "10:09:00"),
    said("answer-5", "10:10:00", "turn-5"),
  ];
  const drawn = (crewmate: boolean) => {
    const words = (rows: ReturnType<typeof deriveMessagesTimelineRows>): string[] =>
      rows.flatMap((row) =>
        row.kind === "crew-errand"
          ? [`${row.id} folds ${words([...row.parts]).join(", ")}`]
          : row.kind === "crew-card"
            ? [row.id]
            : row.kind === "message"
              ? [String(row.message.id)]
              : [],
      );
    return words(
      deriveMessagesTimelineRows({
        crewmate,
        runCards: turnRunCards(entries),
        isWorking: false,
        activeTurnStartedAt: null,
        timelineEntries: entries,
      }),
    );
  };
  expect(drawn(false)).toEqual([
    "ask-1",
    "answer-1",
    "errand-1 folds answer-2",
    "errand-2",
    "answer-3",
    "errand-3 folds answer-4",
    "ask-2",
    "answer-5",
  ]);
  // What its builder asks a lead is the lead's own work: its conversation reads it whole.
  expect(drawn(true)).not.toContain("errand-1 folds answer-2");
});

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts | row.task.typed?.said !== undefined || crewToldHoldsWords → crewToldHoldsWords
it("CS-CREWCARRIED: A crew's card that brings a person's words has the room of a message, and one that only sends its crewmate on is one line; breaks: the person's words are squeezed in as one line of what happened", () => {
  const card = (said?: CrewCard["said"]): MessagesTimelineRow => ({
    ...{ kind: "crew-card", id: "card", createdAt: "2026-01-01T10:00:00.000Z" },
    task: crewCardOf({
      text: "Crew task",
      crewCard: {
        ...{ kind: "continue", taskId: "task-1" as CrewCard["taskId"], number: 1 },
        ...{ title: "Opening hours", why: "Its job changed.", doneWhen: null, links: [] },
        ...(said === undefined ? {} : { said }),
      },
    })!,
  });
  const line = (row: MessagesTimelineRow) => {
    const rows = [row];
    headCrewPieces(rows, true);
    return rows[0]?.kind === "crew-card" && rows[0].line === true;
  };
  expect([line(card()), line(card({ text: "Make it blue.", pictures: 0, files: 0 }))]).toEqual([
    true,
    false,
  ]);
});

// witness: apps/web/src/zerops/crew/crewTold.ts |   if (crewNoteOf(why) !== null) return crewsNote(why, by); →   if (crewNoteOf(why) === null) return crewsNote(why, by);
it("CS-CREWSAID: What a crew writes an agent is told by who said it: the lead's words are the lead's, a report and a question the crewmate's who sent them, and the crew's own orders to the agent are a note of what happened, never quoted; breaks: 'end your turn now' stands under the lead's face as if the lead had written it", () => {
  const told = (
    kind: CrewCard["kind"],
    why: string,
    handle: string | null = null,
    leads = false,
  ) => {
    const typed: CrewCard = {
      kind,
      taskId: "task-1" as CrewCard["taskId"],
      number: 1,
      title: "Opening hours",
      why,
      doneWhen: null,
      links: handle === null ? [] : [{ kind: "crewmate", handle }],
    };
    const is = crewToldOf({ title: typed.title, text: why, typed }, leads);
    return is.kind === "said"
      ? `${is.by ?? "nobody"} ${is.did}`
      : is.kind === "note"
        ? is.note.is
        : is.kind;
  };
  expect([
    told("task", "Show opening hours"),
    told("message", "Keep it to one screen.", "nell"),
    told("answer", "Leave it out.", "nell"),
    told("question", "Which hours count?", "fen"),
    told("review", "The hours show.", "fen"),
    told("rework", "The mail is wrong."),
    // The crew's own, in the words it gives the agent.
    told(
      "message",
      "Piece 1 is accepted as you reported it and goes in once this turn ends, so end it now, with no new report.",
      "nell",
    ),
    told(
      "message",
      "@ines reviews piece 1 in your app, and nothing answers on your crew port. Start it from your copy in the background.",
      "ines",
    ),
    told(
      "continue",
      "You asked for the code landed meanwhile: it is merged into your copy now, so build on it.",
    ),
    told(
      "continue",
      "You asked for the code landed meanwhile: nothing had landed that your copy lacks, so it already holds all the code your piece goes into.",
    ),
    told("continue", "The run goes on after a pause."),
    told("nudge", ""),
    told("fix", "FAIL hours.test.ts"),
    // To the lead a message naming a crewmate says its piece stopped.
    told("message", "its check failed", "fen", true),
  ]).toEqual([
    "piece",
    "nell wrote",
    "nell answered",
    "fen asked",
    "fen finished",
    "sent-back",
    "accepted",
    "app",
    "took",
    "took-nothing",
    "goes-on",
    "report",
    "check",
    "stopped",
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

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |     row.items.some((item) => "message" in item && item.message?.id === itemId) →     false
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

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |     if (above && !live) continue; →     if (above) continue;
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

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |     if (live === false && head < 0 && item < 0) continue; →     if (live === false && head < 0 && item < 0 && itemId !== null) continue;
it("CS-ENDED-UNPLACED: A crew run that ended, whose item is in turns not loaded yet or which named none, is not drawn among the loaded turns, nor once all are loaded, while a live one stands at their top; breaks: a run stopped hours ago stands under the Mate's latest answer as if it had just happened", () => {
  const order = (snapshot: Feed, whole = false) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(main.slice(2)),
      isWorking: false,
      activeTurnStartedAt: null,
      ...(whole ? {} : { earlierFrom: at("10:20:00") }),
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
  // Nor does it have a place once the conversation is loaded whole.
  expect(order(ended("stopped"), true)).toEqual(["ask-2", "answer-2"]);
  expect(order(crew("10:01:30", "answer-1"))).toEqual(["run", "ask-2", "answer-2"]);
});

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |         : rows.findLastIndex((other) => other.kind === "record" && other.turnId === card); →         : -1;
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
        failed: false,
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

/** A Board task's brief, which opens its chapter in Lark's conversation. */
const brief = (id: string, time: string, taskId: string): TimelineEntry => {
  const entry = said(id, time);
  return entry.kind === "message"
    ? {
        ...entry,
        message: {
          ...entry.message,
          task: { kind: "board", putBy: "u-rhea", title: `Task ${taskId}` },
          taskId,
        },
      }
    : entry;
};

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |         changedAt: run.landedAt, →         changedAt: null,
it("CS-CREW-FOLLOWS: A crew run's card follows the newest piece of its work that landed in the Mate's code: it stands after what was said before that landing, what is said after it stacks under the card, and it stays there once the run ended, in the Mate's main conversation and in its task's chapter alike; breaks: the crew lands its work while the person and the Mate talk on, and its card stays far up where the run started, lost above the talk", () => {
  const entries = [...main, said("ask-3", "10:30:00"), said("answer-3", "10:31:00", "turn-3")];
  const order = (snapshot: Feed) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(entries),
      isWorking: false,
      activeTurnStartedAt: null,
      timelineEntries: entries,
      crewRuns: crewRunsIn([{ crewId: "", snapshot }], "main"),
    }).flatMap((row) =>
      row.kind === "crew-run" ? ["run"] : row.kind === "message" ? [row.message.id] : [],
    );
  const ended = (snapshot: Feed): Feed => ({
    ...snapshot,
    run: { ...snapshot.run!, state: "finished" },
  });
  const landed = ["ask-1", "answer-1", "ask-2", "answer-2", "run", "ask-3", "answer-3"];
  // Started at Lark's first answer; nothing landed yet.
  expect(order(crew("10:10:00", "answer-1"))).toEqual([
    "ask-1",
    "answer-1",
    "run",
    "ask-2",
    "answer-2",
    "ask-3",
    "answer-3",
  ]);
  // A piece landed a minute after Lark's second answer, before the person asked again.
  expect(order(crew("10:10:00", "answer-1", "10:22:00"))).toEqual(landed);
  expect(order(ended(crew("10:10:00", "answer-1", "10:22:00")))).toEqual(landed);

  // The same in the hours task's chapter, before the tips task's.
  const chapter = [
    brief("brief-hours", "10:00:00", "t-hours"),
    said("answer-1", "10:01:00", "turn-1"),
    said("ask-2", "10:20:00"),
    said("answer-2", "10:21:00", "turn-2"),
    said("ask-3", "10:30:00"),
    said("answer-3", "10:31:00", "turn-3"),
    brief("brief-tips", "11:00:00", "t-tips"),
    said("answer-tips", "11:01:00", "turn-tips"),
  ];
  const inChapter = (snapshot: Feed) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(chapter),
      isWorking: false,
      activeTurnStartedAt: null,
      timelineEntries: chapter,
      crewRuns: crewRunsIn(
        [
          {
            crewId: "",
            snapshot: {
              ...snapshot,
              run: { ...snapshot.run!, from: { conversationId: "main", task: "t-hours" } },
            },
          },
        ],
        "main",
      ),
    }).flatMap((row) =>
      row.kind === "crew-run"
        ? ["run"]
        : row.kind === "message" && !row.message.id.startsWith("brief")
          ? [row.message.id]
          : [],
    );
  const landedInChapter = [
    "answer-1",
    "ask-2",
    "answer-2",
    "run",
    "ask-3",
    "answer-3",
    "answer-tips",
  ];
  expect(inChapter(crew("10:10:00", undefined, "10:22:00"))).toEqual(landedInChapter);
  expect(inChapter(ended(crew("10:10:00", undefined, "10:22:00")))).toEqual(landedInChapter);
});

/** The crew's end report of run `run-1`, sent to Lark's conversation as the crew's note. */
const report = (id: string, time: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: "user",
    text: "[Crew report]",
    turnId: null,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
    crewCard: {
      kind: "task",
      taskId: null,
      number: null,
      title: "Crew run",
      why: "Nothing left to build.",
      doneWhen: null,
      links: [],
      runEnd: {
        run: "run-1",
        end: { kind: "no-draft" },
        landed: [],
        summary: "The opening hours already show on main.",
      },
    },
  },
});

// witness: apps/web/src/components/chat/useCrewRunEnds.ts |     if (receipt.run !== undefined) ends.set(crewRunEndKey(receipt.run), ended); →     if (receipt.run !== undefined) ends.set(receipt.run, ended);
it("CS-RUNEND-UNDRAWN: A crew run's end report stands for its run's own card whether or not the conversation draws the report a row: right under its run's card it draws none, and the card still reads how and when its run ended; breaks: after a reload the run's own card says only Finished, never its lead's words, and offers no Mark done", () => {
  const entries = [...main.slice(0, 2), report("report-1", "10:30:00")];
  const snapshot = crew("10:10:00", "answer-1");
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(entries),
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: entries,
    crewRuns: crewRunsIn(
      [{ crewId: "", snapshot: { ...snapshot, run: { ...snapshot.run!, state: "finished" } } }],
      "main",
    ),
  });
  expect([
    rows.flatMap((row) => (row.kind === "crew-run" || row.kind === "crew-card" ? [row.kind] : [])),
    crewRunEndsOf(entries, new Map()).get(crewRunEndKey("run-1"))?.at ?? null,
  ]).toEqual([["crew-run"], at("10:30:00")]);
});

// witness: apps/web/src/components/chat/useCrewRunEnds.ts |       if (item !== undefined) ends.set(crewCardKeyAt(receipt.ask, item), ended); →       for (const item of ["answer-crew", "answer-again"]) ends.set(crewCardKeyAt(receipt.ask, item), ended);
it("CS-RUNEND-SAMEASK: A report that names its card by its words alone ends the last card of those words said before it, and one said later stays an offer; breaks: after a crew stopped, the same ask made again shows the stopped crew's card with no Create crew", () => {
  const fence = '{"title":"Set up a crew","goal":"Build the catalogue."}';
  const asks = (id: string, time: string): TimelineEntry => ({
    id,
    kind: "message",
    createdAt: at(time),
    message: {
      id: MessageId.make(id),
      role: "assistant",
      text: `Here is the crew.\n\n\`\`\`crew-ask\n${fence}\n\`\`\``,
      turnId: null,
      streaming: false,
      createdAt: at(time),
      updatedAt: at(time),
    },
  });
  const text = askKeyOf(fence);
  const ended = report("report-1", "10:30:00");
  if (ended.kind !== "message" || ended.message.crewCard?.runEnd === undefined) throw new Error();
  const { crewCard } = ended.message;
  const named: TimelineEntry = {
    ...ended,
    message: {
      ...ended.message,
      crewCard: { ...crewCard, runEnd: { ...crewCard.runEnd!, ask: text } },
    },
  };
  const ends = crewRunEndsOf(
    [asks("answer-crew", "10:00:00"), named, asks("answer-again", "10:40:00")],
    new Map(),
  );
  expect(
    ["answer-crew", "answer-again"].map((item) => ends.has(crewCardKeyAt(text, item))),
  ).toEqual([true, false]);
});
