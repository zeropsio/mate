import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import {
  activeTask,
  boardOf,
  boardWaitingCount,
  compactBoard,
  openCount,
  compactPredicted,
  compactRows,
  LANES,
  laneOf,
  laneState,
  predictedBoard,
  rowLead,
  rowMeta,
  taskConversationRoute,
  finalLaneLine,
} from "./projectAutomation/taskBoard.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import { usageMateTasks } from "../usage/usageAutomated.logic.ts";

const NOW = Date.parse("2026-11-27T12:00:00Z");

const task = (patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "state">): HqAppTask => ({
  title: `Task ${patch.id}`,
  label: "a conversation",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-20T12:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: 4.2,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...patch,
});

// Rhea put two tasks from her Moss's chat; Ivo took one for his Fern, his Fern linked a change to
// the other. Mara reads the Board; her list holds Moss, not Ivo's Fern.
const put = {
  kind: "conversation" as const,
  putBy: "u-rhea",
  mateProjectId: "p-moss",
  conversationId: "c-moss",
  title: "From Moss",
};
const ivo = { kind: "person" as const, userId: "u-ivo", mateProjectId: "p-fern" };
const taken = task({
  id: "1",
  state: "taken",
  source: put,
  taker: ivo,
  takenAt: "2026-11-27T10:00:00Z",
  startedAt: "2026-11-27T10:00:00Z",
});
const linked = task({
  id: "2",
  state: "review",
  source: { ...put, mateProjectId: "p-fern", conversationId: "c-fern" },
  taker: ivo,
  takenAt: "2026-11-26T12:00:00Z",
  changes: [{ repo: "shop", number: 7 }],
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | lane === "queued" || holder?.kind === "person" → lane === "queued"
it("MN129: A task a person took stands In progress under their name and their Mate, In review while HQ says a change linked to it is open, and never with the organization's cost; one put from a chat names who put it, and leads back to that chat only for a reader whose list holds its Mate; breaks: a person's own work is billed to the organization on the Board, or a reader is sent into a Mate they cannot open", () => {
  const { lanes } = boardOf([taken, linked], NOW, {
    appId: "shop",
    viewerId: "u-mara",
    personName: (userId) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
    mateName: (projectId) => (projectId === "p-moss" ? "Moss" : undefined),
  });
  const shown = (rows: typeof lanes.progress) =>
    rows.map((row) => ({
      id: row.id,
      state: row.state,
      who: row.who,
      cost: row.cost,
      origin: row.origin.words,
      back: row.origin.conversation,
    }));
  expect(shown(lanes.progress)).toEqual([
    {
      id: "1",
      state: "Taken by Ivo",
      who: "2h",
      cost: "",
      origin: "Put on board by Rhea",
      back: { mateProjectId: "p-moss", conversationId: "c-moss" },
    },
  ]);
  expect(shown(lanes.review)).toEqual([
    {
      id: "2",
      state: "Taken by Ivo",
      who: "1d",
      cost: "",
      origin: "Put on board by Rhea",
      back: null,
    },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const lane = broken.length > 0 ? "waiting" : laneOf(status); → const lane = laneOf(status);
it("MN136: A task that waits for others stands in Queued after the tasks the queue hands out, saying what it waits for; one whose need broke stands in For you on the person who put it; one whose needs were met is queued like any other; and a task others wait for says how many; breaks: a task stuck on a failed need sits quietly in the queue forever, or a held task looks next in line", () => {
  const plan = { ...put, putBy: "u-mara" };
  const { lanes } = boardOf(
    [
      task({ id: "a", state: "working", title: "Model cards", source: plan }),
      task({ id: "s", state: "stopped", title: "Store balances" }),
      task({
        id: "b",
        state: "held",
        title: "Sell cards",
        source: plan,
        needs: [{ taskId: "a", state: "waiting" }],
      }),
      task({
        id: "c",
        state: "held",
        title: "Redeem cards",
        source: plan,
        needs: [
          { taskId: "a", state: "waiting" },
          { taskId: "s", state: "broken" },
        ],
      }),
      task({
        id: "d",
        state: "queued",
        position: 1,
        title: "Filter",
        needs: [{ taskId: "x", state: "met" }],
      }),
    ],
    NOW,
    { appId: "shop", viewerId: "u-mara" },
  );
  const ids = (rows: typeof lanes.queued) => rows.map((row) => row.id);
  expect({
    queued: ids(lanes.queued),
    waiting: lanes.waiting.map((row) => [row.id, row.state, row.broken.map((need) => need.taskId)]),
    held: lanes.queued.find((row) => row.id === "b")?.needs.map((need) => need.title),
    waiters: lanes.progress.map((row) => [row.id, row.waiters.map((waiter) => waiter.taskId)]),
  }).toEqual({
    queued: ["d", "b"],
    waiting: [["c", "Waits on you", ["s"]]],
    held: ["Model cards"],
    waiters: [["a", ["b", "c"]]],
  });
});

const IDLE = { kind: "idle" } as const;
const sol = { projectId: "p-sol", name: "Sol" };

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   { id: "waiting", name: "For you" }, →   { id: "queued", name: "For you" },
it("MN146: The Board draws For you first, then In progress, In review, Queued, On main, Live, Merged and Done; breaks: what waits for the reader sits under the queue, scrolled past", () => {
  expect(LANES.map((lane) => lane.id)).toEqual([
    "waiting",
    "progress",
    "review",
    "queued",
    "main",
    "live",
    "final",
    "done",
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const COMPACT_LANES: ReadonlyArray<Lane> = ["waiting", "review"]; → const COMPACT_LANES: ReadonlyArray<Lane> = ["review", "waiting"];
it("MN147: The project page's Board shows what waits for the reader, then what waits for their review, at most six rows and never a task under way, queued or ended, and holds as many rows while the Board reads; breaks: a question to the reader falls off the project page behind another's review, or the page grows by the whole Board", () => {
  const { lanes, ...board } = boardOf(
    [
      task({ id: "r1", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
      task({ id: "r2", state: "review", mate: sol, change: { repo: "shop", number: 5 } }),
      ...["w1", "w2", "w3", "w4", "w5"].map((id) => task({ id, state: "waiting", mate: sol })),
      task({ id: "p", state: "working", mate: sol }),
      task({ id: "q", state: "queued", position: 1 }),
      task({ id: "d", state: "merged", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
    ],
    NOW,
    { appId: "shop" },
  );
  expect({
    shown: compactRows({ lanes, ...board }).map((row) => row.id),
    predicted: compactPredicted({
      queued: 3,
      progress: 4,
      waiting: 2,
      review: 1,
      main: 2,
      live: 1,
      final: 0,
      done: 5,
    }),
  }).toEqual({ shown: ["w1", "w2", "w3", "w4", "w5", "r1"], predicted: 3 });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (holder !== null && row.lane !== "queued") →   if (holder?.kind === "pool" && row.lane !== "queued")
it("MN148: A row leads with the Mate that has the task wearing its state — a pool Mate or the Mate a person took it into, at work, asking or at rest, never the person — and, where no Mate has it now, the task's own mark: queued, waiting for others, on main, done, failed, stopped or closed; breaks: a person's Mate's work wears the person's face, an ended task wears its Mate's face and its failure cannot be told from a merge at a glance, or a task back in the queue still shows the Mate that dropped it", () => {
  const { lanes } = boardOf(
    [
      task({ id: "work", state: "working", mate: sol }),
      task({ id: "ask", state: "waiting", mate: sol }),
      task({ id: "rev", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
      task({
        id: "took",
        state: "taken",
        taker: { kind: "person", userId: "u-ivo", mateProjectId: "p-fern" },
      }),
      task({ id: "q", state: "queued", position: 1, mate: sol }),
      task({ id: "h", state: "held", needs: [{ taskId: "work", state: "waiting" }] }),
      ...(["merged", "done", "failed", "stopped", "closed"] as const).map((state) =>
        task({ id: state, state, mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
      ),
    ],
    NOW,
    { appId: "shop", personName: (userId) => (userId === "u-ivo" ? "Ivo" : undefined) },
  );
  const lead = (row: (typeof lanes.done)[number]) => {
    const said = rowLead(row);
    return [row.id, said.kind === "mate" ? said.state : said.glyph];
  };
  expect(LANES.flatMap((lane) => lanes[lane.id].map(lead))).toEqual([
    ["ask", "needs"],
    ["work", "working"],
    ["took", "working"],
    ["rev", "idle"],
    ["q", "queued"],
    ["h", "held"],
    ["merged", "merged"],
    ["done", "done"],
    ["failed", "failed"],
    ["stopped", "stopped"],
    ["closed", "closed"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (row.lane === "waiting") { →   if (row.lane === "waiting" && row.question === null) {
it("MN149: The line under a row's title says, in place of the rest, what its Mate asks and of whom, which need broke, what it waits for, why it failed, or that it waits for review or for release with its change where no lane's heading says so, else its change, who has it and its cost; else where it came from, who has it and for how long, and its cost, a task ended any other way saying how it ended and its change first; breaks: a question to the reader is hidden behind where the task came from, a failure reads like any other ended task, or a row under In review or On main says so a second time", () => {
  const { lanes } = boardOf(
    [
      task({ id: "a", state: "waiting", mate: sol, detail: "Paid at checkout?", source: put }),
      task({ id: "s", state: "stopped", title: "Store balances" }),
      task({
        id: "h",
        state: "held",
        needs: [
          { taskId: "a", state: "waiting" },
          { taskId: "w", state: "waiting" },
        ],
      }),
      task({ id: "b", state: "held", needs: [{ taskId: "s", state: "broken" }] }),
      task({ id: "w", state: "working", mate: sol, workedMs: 12 * 60_000 }),
      task({
        id: "f",
        state: "failed",
        mate: sol,
        detail: "No catalogue file.",
        endedAt: "2026-11-27T11:00:00Z",
      }),
      task({ id: "r", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
      task({
        id: "m",
        state: "merged",
        mate: sol,
        endedAt: "2026-11-27T11:00:00Z",
        change: { repo: "shop", number: 5 },
      }),
    ],
    NOW,
    {
      appId: "shop",
      viewerId: "u-mara",
      personName: (userId) => ({ "u-rhea": "Rhea" })[userId],
      released: () => "waiting",
    },
  );
  const all = LANES.flatMap((lane) => lanes[lane.id]);
  const meta = (id: string) => {
    const row = all.find((each) => each.id === id);
    if (row === undefined) return null;
    const said = rowMeta(row, IDLE, "Sol", false);
    return {
      tone: said.tone,
      kinds: said.parts.map((part) => part.kind),
      words: said.parts.map((part) => (part.kind === "words" ? part.words : "")).join(" "),
    };
  };
  expect({
    asks: meta("a")?.tone,
    asksKinds: meta("a")?.kinds,
    asksWhomWhat: ["Rhea", "Paid at checkout?"].every((said) => meta("a")?.words.includes(said)),
    broken: meta("b")?.tone,
    brokenNames: meta("b")?.words.includes("Store balances"),
    held: meta("h")?.words.includes("Task a"),
    failed: meta("f")?.tone,
    failedWhy: meta("f")?.words.includes("No catalogue file."),
    review: meta("r")?.kinds,
    reviewInLane: (() => {
      const row = all.find((each) => each.id === "r");
      return row === undefined
        ? null
        : rowMeta(row, IDLE, "Sol", true).parts.map((part) => part.kind);
    })(),
    working: meta("w")?.kinds,
    merged: meta("m")?.kinds,
    mergedInLane: (() => {
      const row = all.find((each) => each.id === "m");
      return row === undefined
        ? null
        : rowMeta(row, IDLE, "Sol", true).parts.map((part) => part.kind);
    })(),
  }).toEqual({
    asks: "attention",
    asksKinds: ["words"],
    asksWhomWhat: true,
    broken: "attention",
    brokenNames: true,
    held: true,
    failed: "failed",
    failedWhy: true,
    review: ["words", "change"],
    reviewInLane: ["change", "words", "words"],
    working: ["origin", "words", "words"],
    merged: ["words", "change"],
    mergedInLane: ["change", "words", "words"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   return [...events].sort((a, b) => a.ms - b.ms).map(({ event }) => event); →   return events.map(({ event }) => event);
it("MN150: A task's history says where it came from, who took it or which Mate it was handed to, and how it ended, oldest first, each by when it happened; breaks: the panel tells a task's story out of order, or says it ended before it was taken", () => {
  const { lanes } = boardOf(
    [
      task({
        id: "1",
        state: "merged",
        mate: sol,
        createdAt: "2026-11-27T09:00:00Z",
        startedAt: "2026-11-27T09:10:00Z",
        endedAt: "2026-11-27T11:00:00Z",
        change: { repo: "shop", number: 5 },
      }),
      task({
        id: "2",
        state: "taken",
        source: put,
        createdAt: "2026-11-27T11:00:00Z",
        taker: ivo,
        takenAt: "2026-11-26T12:00:00Z",
      }),
    ],
    NOW,
    { appId: "shop" },
  );
  expect({
    merged: lanes.done[0]?.history.map((event) => event.kind),
    taken: lanes.progress[0]?.history.map((event) => event.kind),
  }).toEqual({
    merged: ["put", "handed", "ended"],
    taken: ["taken", "put"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   for (const event of task.history ?? []) { →   for (const event of []) {
it("MN154: A task's history also says when its needs were met, each question its Mate asked with the question, and each time its putter answered, by who and never what, in order with the rest; breaks: the panel shows an answer without the question it answered, or hides that a held task went in line", () => {
  const { lanes } = boardOf(
    [
      task({
        id: "1",
        state: "working",
        mate: sol,
        source: put,
        createdAt: "2026-11-27T09:00:00Z",
        startedAt: "2026-11-27T09:20:00Z",
        history: [
          { kind: "ready", at: "2026-11-27T09:10:00.000Z" },
          { kind: "asked", at: "2026-11-27T09:30:00.000Z", question: "Weekly or all-time?" },
          { kind: "answered", at: "2026-11-27T09:40:00.000Z" },
        ],
      }),
    ],
    NOW,
    { appId: "shop", viewerId: "u-rhea" },
  );
  expect(lanes.progress[0]?.history.map((event) => event.words)).toEqual([
    "Put on board by you",
    "Its needs were met",
    "Handed to Sol",
    "Sol asked: Weekly or all-time?",
    "You answered",
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     (count, lane) => (isEndedLane(lane.id) ? count : count + board.lanes[lane.id].length), →     (count, lane) => count + board.lanes[lane.id].length,
it("MN151: The Board's page counts its open tasks beside its title, every lane's but On main's and Done's, and none where none is open; breaks: a Board of finished work reads as work outstanding", () => {
  const ended = (id: string) =>
    task({ id, state: "merged", mate: sol, endedAt: "2026-11-27T11:00:00Z" });
  const of = (tasks: ReadonlyArray<HqAppTask>) => openCount(boardOf(tasks, NOW, { appId: "shop" }));
  expect({
    some: of([task({ id: "q", state: "queued", position: 1 }), ended("1"), ended("2"), ended("3")]),
    none: of([ended("1"), ended("2")]),
  }).toEqual({ some: 1, none: 0 });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     return { rows, quiet: "no-tasks", totals: null }; →     return { rows, quiet: "no-tasks", totals: boardTotals(board) };
it("MN152: The project page's Board always ends in the way to the Board's page: with no task it says the Board is empty and carries no totals, with tasks none of which waits on the reader it says nothing waits and carries the rest's totals, and with rows it says neither; breaks: an empty Board ends in a blank band, or a count of nothing", () => {
  const of = (tasks: ReadonlyArray<HqAppTask>) => {
    const shown = compactBoard(boardOf(tasks, NOW, { appId: "shop" }));
    return [shown.rows.length, shown.quiet, shown.totals !== null];
  };
  expect({
    empty: of([]),
    calm: of([task({ id: "q", state: "queued", position: 1 })]),
    asking: of([task({ id: "w", state: "waiting", mate: sol })]),
  }).toEqual({
    empty: [0, "no-tasks", false],
    calm: [0, "nothing-waits", true],
    asking: [1, null, true],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   const at = [cursor, selected].find((id): id is string => id !== null && shown.includes(id)); →   const at = [selected, cursor].find((id): id is string => id !== null && shown.includes(id));
it("MN153: The Board's keyboard stands on the row it was moved to last, else the task open in its panel, else the first row, and moves one row at a time, held at the list's ends; breaks: Enter reopens a task the reader moved away from, or the keys do nothing until a row is clicked", () => {
  const shown = ["a", "b", "c"];
  expect({
    fresh: activeTask(shown, null, null),
    opened: activeTask(shown, null, "b"),
    moved: activeTask(shown, "c", "b"),
    gone: activeTask(shown, "x", "b"),
    down: activeTask(shown, "b", null, 1),
    top: activeTask(shown, null, null, -1),
    bottom: activeTask(shown, "c", null, 1),
  }).toEqual({ fresh: "a", opened: "b", moved: "c", gone: "b", down: "c", top: "a", bottom: "c" });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (laneOf(liveStatus(task, live.get(task.id), undefined)) === "waiting") count += 1; → if (laneOf(liveStatus(task, live.get(task.id), undefined)) !== "done") count += 1;
it("MN156: The Board's door counts only the tasks Waiting for the reader, never one queued, held for others or at work; breaks: the project page says Board 5 for five queued tasks nobody needs to act on", () => {
  const tasks = [
    task({ id: "q1", state: "queued" }),
    task({ id: "q2", state: "queued" }),
    task({ id: "h", state: "held" }),
    task({ id: "w", state: "working" }),
    task({ id: "a", state: "waiting" }),
    taken,
  ];
  expect(boardWaitingCount(tasks, new Map())).toBe(1);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return route === null ? null : `${route}${atCard}`; → return route;
it("MN158: Open its conversation for a task a person took opens at the task's card: in the conversation of their Mate it was taken into, where the reader's page holds it, and through HQ's link to their Mate otherwise; breaks: the press opens the Mate's newest conversation, or its end, far from the task", () => {
  // HQ links Ivo's taken task to his Fern; he took it into his Fern's main conversation c-main.
  const took = { id: "t-9", link: `${DEFAULT_HOSTED_APP_URL}/mate/p-fern`, taker: ivo };
  const held = { environmentId: "env-fern", conversationId: "c-main" };
  expect({
    held: taskConversationRoute(took, held),
    // A page holding none of Fern's rows: through Fern, whose main conversation it went into.
    notHeld: taskConversationRoute(took, undefined),
  }).toEqual({ held: "/env-fern/c-main?task=t-9", notHeld: "/mate/p-fern?task=t-9" });
});

// witness: packages/shared/src/hqIntake.ts | task.state === "taken" && task.startedAt === null; → task.state === "taken";
it("MN160: A task a person took while their Mate was on another says Next, quietly, while HQ has heard no start of it, its brief waiting in the Mate's conversation behind that turn, and In progress once HQ says its brief reached the Mate, on the Board and on its card alike, whether or not the reader's page holds that conversation; a task under review or ended says its own lane whatever its brief; breaks: a task its Mate has not started reads as under way, beside the task it really is on, or the Board page says In progress where the task's card says Next", () => {
  // Ivo took task 1 into his Fern's main conversation; its brief waits behind Fern's turn.
  const started = (startedAt: string | null) => ({ ...taken, startedAt });
  const onBoard = (startedAt: string | null) =>
    boardOf([started(startedAt)], NOW, {}).lanes.progress.map((row) =>
      laneState(row.lane, row.status, row.briefQueued),
    );
  const onCard = (startedAt: string | null) => {
    const session = taskSession({
      source: put,
      taskId: taken.id,
      current: null,
      working: true,
      record: started(startedAt),
      released: undefined,
      canStop: false,
    });
    return session.status === null
      ? null
      : laneState(laneOf(session.status), session.status, session.briefQueued === true);
  };
  expect({
    waiting: onBoard(null),
    reached: onBoard("2026-11-27T10:01:00Z"),
    cardWaiting: onCard(null),
    cardReached: onCard("2026-11-27T10:01:00Z"),
    review: laneState("review", "review", true),
    merged: laneState("main", "merged", true),
  }).toEqual({
    waiting: [{ words: "Next", tone: "quiet" }],
    reached: [{ words: "In progress", tone: "working" }],
    cardWaiting: { words: "Next", tone: "quiet" },
    cardReached: { words: "In progress", tone: "working" },
    review: { words: "In review", tone: "review" },
    merged: { words: "On main", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return nextOnItsMate(task) ? NEXT_WORDS : takenWords(holder); → return takenWords(holder);
it("MN164: The line under the row of a task a person took says Next in place of who took it while HQ has heard no start of it, as its panel's head does, and who took it once its brief reached their Mate; breaks: the Board's row reads as taken and under way while the panel beside it says Next", () => {
  const line = (startedAt: string | null) => {
    const [row] = boardOf([{ ...taken, startedAt }], NOW, {
      viewerId: "u-ivo",
      mateName: (projectId) => ({ "p-fern": "Fern" })[projectId],
    }).lanes.progress;
    return row === undefined
      ? null
      : rowMeta(row, IDLE, null, true).parts.map((part) =>
          part.kind === "words" ? part.words : part.kind,
        );
  };
  expect({ waiting: line(null), reached: line("2026-11-27T10:01:00Z") }).toEqual({
    waiting: ["origin", "Next", "Fern · 2h"],
    reached: ["origin", "Taken by you", "Fern · 2h"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return "main"; → return "done";
it("MN231: A task whose change merged and waits for every production stands under On main, apart from the tasks that ended any other way under Done, says On main wherever it is drawn, and counts as open no more than they do; breaks: a merged task is lost among the failed and stopped ones, so what waits for the next release cannot be told from what ended", () => {
  const { lanes, ...board } = boardOf(
    [
      task({ id: "m", state: "merged", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
      task({ id: "c", state: "closed", mate: sol, endedAt: "2026-11-27T10:00:00Z" }),
      task({ id: "f", state: "failed", mate: sol, endedAt: "2026-11-27T09:00:00Z" }),
      task({ id: "w", state: "working", mate: sol }),
    ],
    NOW,
    { appId: "shop", released: () => "waiting" },
  );
  const ids = (rows: typeof lanes.main) => rows.map((row) => row.id);
  expect({
    main: ids(lanes.main),
    done: ids(lanes.done),
    said: laneState(laneOf("unreleased"), "unreleased", false),
    open: openCount({ lanes, ...board }),
  }).toEqual({
    main: ["m"],
    done: ["c", "f"],
    said: { words: "On main", tone: "finished" },
    open: 1,
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const merged = known.filter((task) => task.ended === "merged").length; → const merged = 0;
it("MN232: While the Board reads, the merged tasks hold as many rows as navigation says merged, under a heading named only once HQ said where their changes stand, and Done the others it says ended, each up to the few it shows; breaks: the Board jumps when its read lands, a merged task's row moving from Done, or it names a lane the merged tasks then leave", () => {
  const ended = (id: string, how: "merged" | "failed" | "stopped") => ({
    id,
    title: `Task ${id}`,
    url: null,
    ended: how,
  });
  expect(
    predictedBoard(
      [
        ended("1", "merged"),
        ended("2", "merged"),
        ended("3", "failed"),
        ...["4", "5", "6", "7", "8", "9"].map((id) => ended(id, "merged")),
        ended("10", "stopped"),
      ],
      0,
    ),
  ).toMatchObject({ main: 5, done: 2 });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return "merged"; → return "done";
it("MN233: A row under On main leads with the merge mark the change marks draw, never Done's check, which a task ended done keeps; breaks: On main and Done read as one list with a heading in the middle", () => {
  const { lanes } = boardOf(
    [
      task({ id: "m", state: "merged", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
      task({ id: "d", state: "done", mate: sol, endedAt: "2026-11-27T10:00:00Z" }),
    ],
    NOW,
    { appId: "shop", released: () => "waiting" },
  );
  expect({
    main: lanes.main.map((row) => rowLead(row)),
    done: lanes.done.map((row) => rowLead(row)),
  }).toEqual({
    main: [{ kind: "glyph", glyph: "merged" }],
    done: [{ kind: "glyph", glyph: "done" }],
  });
});

/** A merged task of Sol's, its change `shop#<number>`, ended at `endedAt`. */
const mergedTask = (id: string, number: number, endedAt: string) =>
  task({
    id,
    state: "merged",
    mate: sol,
    startedAt: "2026-11-01T10:00:00Z",
    endedAt,
    change: { repo: "shop", number },
  });

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return Number.isFinite(at) && nowMs - at < LIVE_SHOWN_MS; → return Number.isFinite(at);
it("MN234: A task whose change runs in production stands under Live, between On main and Done, says Live with a live mark wherever it is drawn, counts as open no more than Done's, and shows the ones that merged this week until the earlier ones are asked for; breaks: work in production reads as still waiting for a release, or a long run of live tasks buries Done", () => {
  const board = boardOf(
    [
      mergedTask("a", 1, "2026-11-26T12:00:00Z"),
      mergedTask("b", 2, "2026-11-22T12:00:00Z"),
      mergedTask("c", 3, "2026-11-10T12:00:00Z"),
      mergedTask("d", 4, "2026-11-27T11:00:00Z"),
    ],
    NOW,
    { appId: "shop", released: (each) => (each.change?.number === 4 ? "waiting" : "live") },
  );
  expect({
    after: LANES.map((lane) => lane.id).slice(-4),
    main: board.lanes.main.map((row) => row.id),
    live: board.lanes.live.map((row) => row.id),
    shown: board.shown.live,
    said: laneState("live", "live", false),
    lead: board.lanes.live.map((row) => rowLead(row))[0],
    open: openCount(board),
  }).toEqual({
    after: ["main", "live", "final", "done"],
    main: ["d"],
    live: ["a", "b", "c"],
    shown: 2,
    said: { words: "Live", tone: "finished" },
    lead: { kind: "glyph", glyph: "live" },
    open: 0,
  });
});

// witness: apps/web/src/zerops/taskStatus.ts | merged: "Merged", → merged: "On main",
it("MN235: A merged task whose production says nothing more — a release with no recorded history decides it — stands in Done and says Merged, with the merge mark; breaks: the Board claims a change waits for a release or runs in production when nobody knows", () => {
  const { lanes } = boardOf([mergedTask("m", 9, "2026-11-27T11:00:00Z")], NOW, {
    appId: "shop",
    released: () => "merged",
  });
  expect({
    done: lanes.done.map((row) => row.id),
    said: lanes.done.map((row) => laneState(row.lane, row.status, false))[0],
    lead: lanes.done.map((row) => rowLead(row))[0],
  }).toEqual({
    done: ["m"],
    said: { words: "Merged", tone: "finished" },
    lead: { kind: "glyph", glyph: "merged" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       final: thisWeek(lanes.final), →       final: RECENT_SHOWN,
it("MN237: Where an application has no production Mate delivers to — deployed outside Mate, or none — a merged task stands under Merged, its last lane, never under On main or Live; it says Merged with the merge mark, shows the ones that merged this week until the earlier ones are asked for, and the lane says why under its heading; breaks: a merge that nothing will release reads as waiting for a release for ever, or sits among the failed and stopped tasks in Done", () => {
  const board = boardOf(
    [mergedTask("a", 1, "2026-11-26T12:00:00Z"), mergedTask("b", 2, "2026-11-10T12:00:00Z")],
    NOW,
    { appId: "shop", released: () => "final" },
  );
  expect({
    final: board.lanes.final.map((row) => row.id),
    elsewhere: [board.lanes.main.length, board.lanes.live.length, board.lanes.done.length],
    shown: board.shown.final,
    said: laneState("final", "final", false),
    lead: board.lanes.final.map((row) => rowLead(row))[0],
    open: openCount(board),
    why: [finalLaneLine(true), finalLaneLine(false), finalLaneLine(undefined)],
  }).toEqual({
    final: ["a", "b"],
    elsewhere: [0, 0, 0],
    shown: 1,
    said: { words: "Merged", tone: "finished" },
    lead: { kind: "glyph", glyph: "merged" },
    open: 0,
    why: [
      "Production outside Mate. Something else deploys it, so Mate offers no release.",
      "There is no production to release to.",
      null,
    ],
  });
});

// witness: apps/web/src/zerops/taskSession.logic.ts | const status = recorded === undefined ? undefined : releasedStatus(recorded, input.released); → const status = recorded;
it("MN236: A merged task says the same word in its conversation's chapter and on Usage as on the Board — Live, On main or Merged — and its chapter says nothing of it until HQ answered where its change stands; breaks: a chapter says a task waits for a release that went live, or says Merged and then changes its mind", () => {
  const merged = mergedTask("m", 9, "2026-11-27T11:00:00Z");
  const chapter = (released: "live" | "waiting" | "merged" | undefined) => {
    const session = taskSession({
      source: put,
      taskId: merged.id,
      current: null,
      working: false,
      record: merged,
      released,
      canStop: false,
    });
    return session.status === null
      ? null
      : laneState(laneOf(session.status), session.status, false).words;
  };
  const usage = (released: "live" | "waiting" | "merged") =>
    usageMateTasks({
      tasks: [merged],
      mateProjectId: sol.projectId,
      since: null,
      until: "2026-11-28T00:00:00Z",
      released: () => released,
    })[0]?.state;
  expect({
    chapter: [chapter("live"), chapter("waiting"), chapter("merged"), chapter(undefined)],
    usage: [usage("live"), usage("waiting"), usage("merged")],
  }).toEqual({
    chapter: ["Live", "On main", "Merged", null],
    usage: ["Live", "On main", "Merged"],
  });
});
