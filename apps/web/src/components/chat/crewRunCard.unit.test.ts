import { crewRunsIn } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { MessageId, TurnId, type CrewSnapshot } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import {
  crewRunCardId,
  crewTaskCardId,
  crewTaskCardOf,
  rowCardAnchors,
} from "./conversationCards.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { headedTask } from "./timelineRows/openers.logic";
import { turnRunCards } from "./__fixtures__/runCards";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;

/** A task's brief, which heads its chapter, or the Mate's answer in its own turn on it. */
const message = (
  id: string,
  time: string,
  fields: {
    readonly task?: { readonly id: string; readonly title: string; readonly take?: number };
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
          ...(fields.task.take === undefined ? {} : { taskTake: fields.task.take }),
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
): Pick<CrewSnapshot, "run" | "crew" | "board"> => {
  const base = crewSnapshotFixture();
  return {
    crew: base.crew,
    board: { tasks: [] },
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

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts |     if (receipt.ask !== undefined || (receipt.run !== undefined && runCards.has(receipt.run))) →     if (receipt.ask !== undefined)
it("CS11: A crew run's end report whose run's card stands in the conversation, right under it or with a turn between, is that card's one line, and a report with no card of its run here is a card of its own; breaks: a stopped run says itself as its card and again as a report card further down", () => {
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
  ).toEqual(["run", "gap", true]);
});

// witness: apps/web/src/components/chat/timelineRows/placed.logic.ts |     new Set((input.crewRuns ?? []).map((run) => run.runId)), →     new Set(rows.flatMap((row) => (row.kind === "crew-run" ? [row.run.runId] : []))),
it("CS-REPORTLOOK: A run's end report keeps one look however far back the conversation is read: right under its run's card it draws no row, and with its run's card above the loaded turns it is the crew's one line, never a card of its own; breaks: Load earlier turns turns a stopped run's full card into a line, and an ended run says itself twice", () => {
  const own = message("answer-early", "10:00", { turn: "turn-early" });
  const reported = report("report", "10:05", "run-t-hours");
  const started = crew("main", "t-hours", undefined, "answer-early");
  const ended = { ...started, run: { ...started.run!, state: "stopped" as const } };
  // All of it read, or only from the report on: the run started at an answer not loaded yet.
  const drawn = (earlierFrom: string | null) => {
    const timelineEntries = earlierFrom === null ? [own, reported] : [reported];
    return deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Lark", projectId: "p-lark" },
      timelineEntries,
      earlierFrom,
      crewRuns: crewRunsIn([{ crewId: "", snapshot: ended }], "main"),
    }).flatMap((row): ReadonlyArray<string | boolean> =>
      row.kind === "crew-card"
        ? [row.toldByRunCard === true]
        : row.kind === "crew-run"
          ? ["run"]
          : [],
    );
  };
  expect([drawn(null), drawn(at("10:02"))]).toEqual([["run"], [true]]);
});

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |     const floor = live === true ? rows.findIndex((other) => other.id === EARLIER_SEAM_ID) + 1 : 0; →     const floor = 0;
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

/** A stopped run's report on run `run`, with what had landed by then. */
const stopReport = (
  id: string,
  time: string,
  run: string,
  landed: ReadonlyArray<string>,
): TimelineEntry => {
  const sent = report(id, time, run);
  if (sent.kind !== "message" || sent.message.crewCard === undefined) return sent;
  return {
    ...sent,
    message: {
      ...sent.message,
      crewCard: {
        ...sent.message.crewCard,
        runEnd: {
          run,
          end: { kind: "not-finished", holding: [{ task: "Footer line", copy: "Bram" }] },
          landed,
        },
      },
    },
  };
};

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts |     if (latest !== undefined && latest !== receipt) restated.set(index, latest); →     if (latest !== undefined && latest === receipt) restated.set(index, latest);
it("CS-RELAND: A run reported again, as a stopped run's piece accepted afterwards lands, says itself where it first reported with what its newest report says, and each later report of it is the crew's one line; breaks: the stop's card keeps saying nothing landed beside a second card for the same run", () => {
  const timelineEntries = [
    stopReport("stop", "10:00", "run-7", []),
    message("answer-stop", "10:01", { turn: "turn-stop" }),
    stopReport("landed", "10:20", "run-7", ["Footer line"]),
  ];
  const reports = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Opal", projectId: "p-opal" },
    timelineEntries,
  }).flatMap((row) =>
    row.kind === "crew-card"
      ? [{ id: row.id, told: row.toldByRunCard === true, landed: row.task.typed?.runEnd?.landed }]
      : [],
  );
  expect(reports).toEqual([
    { id: "stop", told: false, landed: ["Footer line"] },
    { id: "landed", told: true, landed: ["Footer line"] },
  ]);
});

// witness: apps/web/src/components/chat/conversationCards.logic.ts |     holds: (row) => item !== undefined && holdsItem(row, item), →     holds: (row) => row.kind === "crew-run",
it("CS-TASKCARD: A crew's task is shown on its run's own row where the run has one, else on the card that started it, in the answer the run names, in the conversation the run reports to; a run that names no conversation has no card to show; breaks: the Crew tab's task press lands on another run's row, or on nothing while the task's card stands in the answer above", () => {
  const timelineEntries = [
    message("brief-hours", "10:00", { task: hours }),
    message("answer-hours", "10:05", { turn: "turn-hours" }),
    message("answer-tips", "11:05", { turn: "turn-tips" }),
  ];
  const own = crew("main", hours.id);
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
    crewRuns: crewRunsIn([{ crewId: "", snapshot: own }], "main"),
  });
  const shown = (run: Parameters<typeof crewTaskCardOf>[0]) => {
    const place = crewTaskCardOf(run);
    return place === null
      ? null
      : {
          conversation: place.conversationId,
          card: place.cardId,
          rows: rows.filter(place.holds).map((row) => row.id),
        };
  };
  const byCard = {
    id: "run-card",
    ask: "card-tips",
    from: { conversationId: "main", item: "answer-tips" },
  };
  expect([shown(own.run!), shown(byCard), shown({ id: "run-lone" })]).toEqual([
    {
      conversation: "main",
      card: crewRunCardId("run-t-hours"),
      rows: ["crew-run:run-t-hours"],
    },
    { conversation: "main", card: crewTaskCardId("card-tips"), rows: ["answer-tips"] },
    null,
  ]);
});

/** The Mate's answer in its own turn, its words as given. */
const answer = (id: string, time: string, turn: string, text: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: "assistant",
    text,
    turnId: TurnId.make(turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts | why === null && kind.startsWith("crew-") → kind === "crew-ask"
it("CS-CREWCHAPTER: In a taken Board task's chapter, the Mate's answer holding a crew-run or crew-ask card is that task's one card, found by the task's anchor, and the chapter's own heading draws nothing, whatever the crew says now; a chapter whose answers hold no crew card keeps its heading; breaks: a chapter shows the task's own card with a lone Mark done and, under the Mate's answer, the crew's card for the same task", () => {
  const fence = (kind: string) =>
    `Catalogue crew can take it.\n\n\`\`\`${kind}\n{"title":"Opening hours","goal":"Show opening hours"}\n\`\`\``;
  const timelineEntries = [
    message("brief-hours", "10:00", { task: hours }),
    answer("answer-hours", "10:05", "turn-hours", fence("crew-run")),
    message("brief-tips", "11:00", { task: tips }),
    answer("answer-tips", "11:05", "turn-tips", "Care tips now stand on each plant's page."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const drawn = rows.flatMap((row) =>
    row.kind === "task-ask"
      ? [`${row.taskId ?? ""}:${row.crewCard === true ? "none" : "heading"}`]
      : row.kind === "message" && row.message.role === "assistant"
        ? [`${row.id}:${rowCardAnchors(row).join(",")}`]
        : [],
  );
  expect(drawn).toEqual([
    "t-hours:none",
    "answer-hours:task:t-hours",
    "t-tips:heading",
    "answer-tips:",
  ]);
});

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts | if (past.has(index)) continue; → if (false) continue;
it("CS-CARDTAKENAGAIN: The crew's card in the Mate's answer stands for the take its answer was written in; once the task is taken again, in the same chat or by a newer crew's run, that take's heading or card stands for it and this card is of an earlier one; breaks: after Put back and a new take, the old card's Mark done ends the new work", () => {
  const words =
    'Catalogue crew can take it.\n\n```crew-run\n{"title":"Opening hours","goal":"Show opening hours"}\n```';
  const brief = (id: string, time: string, take?: number) =>
    message(id, time, { task: take === undefined ? hours : { ...hours, take } });
  const drawn = (
    first: number | undefined,
    later: ReadonlyArray<TimelineEntry>,
    run?: Parameters<typeof crewRunsIn>[0][number],
  ) => {
    const timelineEntries = [
      brief("brief-first", "10:00", first),
      answer("answer-first", "10:05", "turn-first", words),
      ...later,
    ];
    return deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Lark", projectId: "p-lark" },
      timelineEntries,
      ...(run === undefined ? {} : { crewRuns: crewRunsIn([run], "main") }),
    }).flatMap((row) =>
      row.kind === "task-ask"
        ? [`heading:${row.crewCard === true ? "none" : "stands"}`]
        : row.kind === "message" && row.id === "answer-first"
          ? [
              `card:${row.chapterTask?.takenAgain === true ? "past" : "stands"}:${rowCardAnchors(row).join(",")}`,
            ]
          : [],
    );
  };
  const given = crew("main", hours.id);
  const newer = {
    ...given,
    run: { ...given.run!, from: { conversationId: "main", task: hours.id, take: 42 } },
  };
  const stands = ["heading:none", "card:stands:task:t-hours"];
  const past = ["heading:stands", "card:past:"];
  expect({
    itsOwn: drawn(41, []),
    unnumbered: drawn(undefined, []),
    again: drawn(41, [brief("brief-again", "11:00", 42)]),
    firstUnnumbered: drawn(undefined, [brief("brief-again", "11:00", 42)]),
    newerCrew: drawn(41, [], { crewId: "crew2", snapshot: newer }),
    unnumberedNewerCrew: drawn(undefined, [], { crewId: "crew2", snapshot: newer }),
  }).toEqual({
    itsOwn: stands,
    unnumbered: stands,
    again: past,
    firstUnnumbered: past,
    // The newer crew's own card stands for it.
    newerCrew: ["heading:none", "card:past:"],
    unnumberedNewerCrew: ["heading:none", "card:past:"],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | take: run.from.take ?? null, → take: null,
it("CS-RUNTAKE: A crew's run keeps the take of the task it was started for, and none where an older Mate named none; breaks: Put back on its card puts back a take made since", () => {
  const given = crew("main", hours.id);
  const from = { conversationId: "main", task: hours.id, take: 41 };
  const numbered = { ...given, run: { ...given.run!, from } };
  const takes = [given, numbered].flatMap((snapshot) =>
    crewRunsIn([{ crewId: "", snapshot }], "main").map(({ take }) => take),
  );
  expect(takes).toEqual([null, 41]);
});

// witness: apps/web/src/components/chat/timelineRows/crewRows.logic.ts | if (take !== null && take < (newest.get(taskId) ?? 0)) → if (false)
it("CS-TAKENAGAIN: A task given to a crew and later taken again, by its person's Mate or a newer crew, is headed by that newest take; the earlier run's card stands for the task no more and carries none of its presses; breaks: the person's own work has no heading, and every press on the old card is refused", () => {
  const given = (runId: string, take: number, time: string) => {
    const made = crew("main", hours.id);
    return {
      ...made,
      run: {
        ...made.run!,
        id: runId,
        state: "stopped" as const,
        startedAt: at(time),
        from: { conversationId: "main", task: hours.id, take, itemId: "asked" },
      },
    };
  };
  const drawn = (briefTake: number | null, runs: ReadonlyArray<ReturnType<typeof given>>) => {
    const timelineEntries =
      briefTake === null
        ? [message("asked", "10:00", { turn: "turn-early" })]
        : [message("brief-hours", "11:00", { task: { ...hours, take: briefTake } })];
    return deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Lark", projectId: "p-lark" },
      timelineEntries,
      crewRuns: crewRunsIn(
        runs.map((snapshot, index) => ({ crewId: `crew${String(index)}`, snapshot })),
        "main",
      ),
    }).flatMap((row) =>
      row.kind === "task-ask"
        ? [`heading:${row.crewCard === true ? "none" : "stands"}`]
        : row.kind === "crew-run"
          ? [`${row.run.runId}:${row.takenAgain === true ? "past" : "stands"}`]
          : [],
    );
  };
  const first = given("first", 41, "10:02");
  expect({
    itsOwn: drawn(41, [first]).toSorted(),
    again: drawn(42, [first]).toSorted(),
    newerCrew: drawn(null, [first, given("second", 42, "10:30")]).toSorted(),
  }).toEqual({
    itsOwn: ["first:stands", "heading:none"],
    again: ["first:past", "heading:stands"],
    newerCrew: ["first:past", "second:stands"],
  });
});
