import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { standingLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  activeTask,
  boardLanes,
  boardOf,
  boardWaitingCount,
  poolLine,
  LANES,
  laneOf,
  laneState,
  predictedBoard,
  rowLead,
  rowLine,
  taskConversationRoute,
} from "./projectAutomation/taskBoard.logic.ts";
import { boardAskToDock } from "./board/boardAsk.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import { taskBeside } from "./board/boardAsk.logic.ts";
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
  change: { repo: "shop", number: 7 },
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | lane === "queued" || holder?.kind === "person" → lane === "queued"
it("MN129: A task a person took stays under their name and their Mate, and moves to Ready to merge once its linked change has an Accepted version; the task never carries the organization's cost, and leads back to its source chat only for a reader whose list holds that Mate; breaks: a Draft looks ready to merge, personal work costs the organization, or a reader is sent into a Mate they cannot open", () => {
  const context = {
    appId: "shop",
    viewerId: "u-mara",
    personName: (userId: string) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
    mateName: (projectId: string) => (projectId === "p-moss" ? "Moss" : undefined),
  };
  const draft = { repo: "shop", number: 7, standing: standingLiterals.ready.standing };
  const accepted = { ...draft, standing: standingLiterals.mergeableReader.standing };
  const before = boardOf([taken, linked], NOW, {
    ...context,
    openChanges: [{ ...accepted, repo: "other" }, draft],
  });
  const { lanes } = boardOf([taken, linked], NOW, { ...context, openChanges: [accepted] });
  expect(before.lanes.review).toEqual([]);
  expect(before.lanes.progress.find((row) => row.id === linked.id)?.linkedStanding).toBe("draft");
  expect(boardOf([linked], NOW, context).lanes.review).toEqual([]);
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const lane = broken.length > 0 ? "waiting" : laneOf(status, linkedStanding); → const lane = laneOf(status, linkedStanding);
it("MN136: A task that waits for others stands in Queued after the tasks the queue hands out, saying what it waits for; one whose need broke waits on the person who put it, in the box; one whose needs were met is queued like any other; and a task others wait for says how many; breaks: a task stuck on a failed need sits quietly in the queue forever, or a held task looks next in line", () => {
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
const shopChange = { repo: "shop", number: 4, standing: standingLiterals.mergeableReader.standing };

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   { id: "waiting", name: TASK_STATUS_WORDS.waiting }, →   { id: "queued", name: TASK_STATUS_WORDS.waiting },
it("MN146: The Board draws what waits for the reader first, then In progress, Ready to merge, Queued, On main, Live, Merged and Done; breaks: what waits for the reader sits under the queue, scrolled past", () => {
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
    {
      appId: "shop",
      personName: (userId) => (userId === "u-ivo" ? "Ivo" : undefined),
      openChanges: [shopChange],
    },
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (row.broken.length > 0) return [{ text: brokenWords(row.broken), tone: "attention" }]; → if (row.broken.length > 1) return [{ text: brokenWords(row.broken), tone: "attention" }];
it("MN149: The line under a row's title says, in place of the rest, what its Mate asks and of whom, or which need broke in the attention ink; else who has it and where it stands: a pool Mate on it and what it spent, its place in line and who put it, what it waits for, who and its change, and how it ended, a failure and why in the failure ink; breaks: a question to the reader is hidden behind where the task came from, a broken need reads like a quiet wait, or a failure like any other ended task", () => {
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
      task({ id: "w", state: "working", mate: sol, spentUsd: 0.31 }),
      task({ id: "q", state: "queued", position: 2, source: put }),
      task({
        id: "f",
        state: "failed",
        mate: sol,
        detail: "No catalogue file.",
        endedAt: "2026-11-27T11:00:00Z",
      }),
      task({ id: "r", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
    ],
    NOW,
    {
      appId: "shop",
      viewerId: "u-mara",
      personName: (userId) => ({ "u-rhea": "Rhea" })[userId],
      openChanges: [{ ...shopChange, standing: standingLiterals.ready.standing }],
    },
  );
  const all = LANES.flatMap((lane) => lanes[lane.id]);
  const line = (id: string) => {
    const row = all.find((each) => each.id === id);
    return row === undefined ? [] : rowLine(row, IDLE, "Sol");
  };
  const says = (id: string, ...said: ReadonlyArray<string>) =>
    said.every((words) => line(id).some((part) => part.text.includes(words)));
  const tones = (id: string) => line(id).map((part) => part.tone ?? null);
  expect({
    asks: [says("a", "Sol", "Rhea", "Paid at checkout?"), says("a", "Put on board")],
    broken: [tones("b"), says("b", "Store balances")],
    held: says("h", "Task a"),
    working: says("w", "Sol", "$0.31"),
    queued: [says("q", "2nd", "Rhea"), says("q", "a conversation")],
    draft: [says("r", "Sol", "#4", "Draft"), line("r").length],
    failed: [tones("f"), says("f", "Sol", "No catalogue file.")],
  }).toEqual({
    asks: [true, false],
    broken: [["attention"], true],
    held: true,
    working: true,
    queued: [true, false],
    draft: [true, 3],
    failed: [[null, "failed"], true],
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       result: task.result ?? null, →       result: null,
it("MN339: A finished task's panel says what its Mate said it did, in the Mate's own closing words; breaks: a task an automated Mate finished leaves everyone on the Board with nothing about what was done", () => {
  const said = "The leaderboard shows the top ten of the week. I checked it on the Preview.";
  const { lanes } = boardOf(
    [
      task({
        id: "1",
        state: "done",
        mate: sol,
        source: put,
        createdAt: "2026-11-27T09:00:00Z",
        startedAt: "2026-11-27T09:20:00Z",
        endedAt: "2026-11-27T10:00:00Z",
        result: said,
      }),
    ],
    NOW,
    { appId: "shop", viewerId: "u-rhea" },
  );
  expect(lanes.done[0]?.result).toBe(said);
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       !held.has(projectId) && (automation.task === null || automation.task.done === true), →       automation.task === null || automation.task.done === true,
it("MN250: The Board's pool line names its automated Mates, which of them are free to take the next task — never one at work or one HQ holds on a change that waits for review — and the month's spend; breaks: the Board says a Mate is free while HQ will hand it nothing, so a queued task looks stuck for no reason", () => {
  const mate = (projectId: string, name: string, task: { readonly done?: true } | null) => ({
    projectId,
    name,
    automation: { task },
  });
  const pool = [
    mate("p-opal", "Opal", {}),
    mate("p-moss", "Moss", null),
    mate("p-juno", "Juno", { done: true }),
  ];
  const parts = (line: string) => line.split(" · ");
  const [names, free, spend] = parts(poolLine(pool, new Set(), "$7.05 of $100 this month"));
  const [, heldFree] = parts(poolLine(pool, new Set(["p-moss"]), null));
  expect({
    names: ["Opal", "Moss", "Juno"].every((name) => names?.includes(name)),
    free: [free?.includes("Moss"), free?.includes("Juno"), free?.includes("Opal")],
    held: [heldFree?.includes("Moss"), heldFree?.includes("Juno")],
    spend,
  }).toEqual({
    names: true,
    free: [true, true, false],
    held: [false, true],
    spend: "$7.05 of $100 this month",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       return taker === "you" ? "Needs you" : `Waits on ${taker}`; →       return taker !== "you" ? "Needs you" : `Waits on ${taker}`;
it("MN348: A task a person took says its crew's latest word in its row's line, where its Mate's name stood, and in its panel: how far its pieces got while at work, paused or stopped, that it finished, and while it waits Needs you to its taker and whom it waits on to anyone else; a task whose Mate told none keeps its line; the word opens that Mate's Crew tab only for a reader the Mate opens for; breaks: a colleague reads Needs you for a crew that waits on the taker, or the Board leads a reader into a Mate that does not open for them", () => {
  // Ivo took task 1 for his Fern, whose crew tells HQ how far it got; Mara reads the same Board.
  const word = (state: NonNullable<HqAppTask["progress"]>["state"]) => ({
    state,
    done: 3,
    total: 17,
    at: "2026-11-27T11:50:00Z",
  });
  const rowFor = (patch: Partial<HqAppTask>, viewerId: string) =>
    boardOf([{ ...taken, ...patch }], NOW, {
      viewerId,
      personName: (userId) => (userId === "u-ivo" ? "Ivo" : undefined),
      mateName: (projectId) => (projectId === "p-fern" ? "Fern" : undefined),
      mateOpens: (projectId) => viewerId === "u-ivo" && projectId === "p-fern",
    }).lanes.progress[0];
  const said = (state: Parameters<typeof word>[0], viewerId = "u-mara") =>
    rowFor({ progress: word(state) }, viewerId)?.crew?.words;
  const ended = [said("working"), said("paused"), said("stopped"), said("finished")];
  const toTaker = said("waiting", "u-ivo");
  const toOther = said("waiting");
  const working = (viewerId: string) => rowFor({ progress: word("working") }, viewerId);
  const lineOf = (row: ReturnType<typeof working>) =>
    row === undefined ? [] : rowLine(row, { kind: "idle" }, null).map((part) => part.crew === true);
  expect({
    counts: ended.map((words) => words?.includes("3 of 17")),
    distinct: new Set(ended).size,
    taker: [toTaker?.includes("Ivo"), toTaker === toOther],
    other: toOther?.includes("Ivo"),
    none: rowFor({ progress: null }, "u-mara")?.crew,
    lines: [lineOf(working("u-mara")), lineOf(rowFor({}, "u-mara"))],
    opens: [working("u-ivo")?.crew?.opens, working("u-mara")?.crew?.opens],
  }).toEqual({
    counts: [true, true, true, false],
    distinct: 4,
    taker: [false, false],
    other: true,
    none: null,
    lines: [
      [false, true],
      [false, false],
    ],
    opens: [true, false],
  });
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
    review: laneState("review", "review", true, "accepted"),
    merged: laneState("main", "merged", true),
  }).toEqual({
    waiting: [{ words: "Next", tone: "quiet" }],
    reached: [{ words: "In progress", tone: "working" }],
    cardWaiting: { words: "Next", tone: "quiet" },
    cardReached: { words: "In progress", tone: "working" },
    review: { words: LANES.find((lane) => lane.id === "review")?.name, tone: "review" },
    merged: { words: "On main", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |           into === null ? null : row.briefQueued ? `${into} starts it next` : into, →           into,
it("MN164: The line under the row of a task a person took names who took it and their Mate, and says the Mate starts it next while HQ has heard no start of it, as its panel's head says Next; breaks: the Board's row reads as under way while the panel beside it says Next", () => {
  const line = (startedAt: string | null) => {
    const [row] = boardOf([{ ...taken, startedAt }], NOW, {
      viewerId: "u-ivo",
      mateName: (projectId) => ({ "p-fern": "Fern" })[projectId],
    }).lanes.progress;
    return row === undefined ? [] : rowLine(row, IDLE, null).map((part) => part.text);
  };
  const waiting = line(null);
  const reached = line("2026-11-27T10:01:00Z");
  expect({
    named: [waiting, reached].every(
      (said) => said.join(" ").includes("you") && said.join(" ").includes("Fern"),
    ),
    differ: waiting.join() !== reached.join(),
  }).toEqual({ named: true, differ: true });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return "main"; → return "done";
it("MN231: A task whose change merged and waits for every production stands under On main, apart from the tasks that ended any other way under Done, says On main wherever it is drawn; breaks: a merged task is lost among the failed and stopped ones, so what waits for the next release cannot be told from what ended", () => {
  const { lanes } = boardOf(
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
  }).toEqual({
    main: ["m"],
    done: ["c", "f"],
    said: { words: "On main", tone: "finished" },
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
it("MN234: A task whose change runs in production stands under Live, between On main and Done, says Live with a live mark wherever it is drawn, and shows the ones that merged this week until the earlier ones are asked for; breaks: work in production reads as still waiting for a release, or a long run of live tasks buries Done", () => {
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
  }).toEqual({
    after: ["main", "live", "final", "done"],
    main: ["d"],
    live: ["a", "b", "c"],
    shown: 2,
    said: { words: "Live", tone: "finished" },
    lead: { kind: "glyph", glyph: "live" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     const fold = week === null ? null : weekly ? Math.max(week, RECENT_SHOWN) : week; →     const fold = week;
it("MN343: A Merged or Live lane that merged nothing this week still shows its latest five, its heading counting them all and the rest behind Show earlier; breaks: the Board draws a lane heading over nothing but a Show 8 earlier", () => {
  const board = boardOf(
    Array.from({ length: 8 }, (_, index) =>
      mergedTask(`m${String(index)}`, index + 1, `2026-11-0${String(index + 1)}T12:00:00Z`),
    ),
    NOW,
    { appId: "shop", released: () => "final" },
  );
  const final = boardLanes({ state: "known", board }, undefined, new Set(), NOW).lanes.find(
    (lane) => lane.id === "final",
  );
  expect({ shown: final?.items.length, count: final?.count, earlier: final?.earlier }).toEqual({
    shown: 5,
    count: "8",
    earlier: 3,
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
it("MN237: Where an application has no production Mate delivers to — deployed outside Mate, or none — a merged task stands under Merged, its last lane, never under On main or Live; it says Merged with the merge mark and shows the ones that merged this week until the earlier ones are asked for; breaks: a merge that nothing will release reads as waiting for a release for ever, or sits among the failed and stopped tasks in Done", () => {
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
  }).toEqual({
    final: ["a", "b"],
    elsewhere: [0, 0, 0],
    shown: 1,
    said: { words: "Merged", tone: "finished" },
    lead: { kind: "glyph", glyph: "merged" },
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

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts |   if (appId === null || taskId === null) return null; →   if (appId === null) return null;
it("MN355: A Board task a conversation names — the task its Board card put, each task of a plan it put, the task a crew run is for — opens beside the conversation by its title, and a proposal not on the Board yet has no task to open; breaks: a put task's card has no way to its task, or a proposal's title opens a task that does not exist", () => {
  // Put: HQ named the task's id, and the conversation's Mate is of the application "shop".
  expect(taskBeside("shop", "t-7")).toEqual({ groupId: "shop", taskId: "t-7" });
  // Proposed, not put yet: no id, nothing to open.
  expect(taskBeside("shop", null)).toBeNull();
});

// A Board proposal as the engine's request record reaches the thread: its run, and how it stands.
const proposed = (
  requestId: string,
  run: string,
  state: "open" | "put" | "declined" | "closed",
): OrchestrationThreadActivity => ({
  id: EventId.make(`${requestId}#board`),
  tone: "info",
  kind: "board.proposed",
  summary: "Proposed for the Board",
  payload: { requestId, title: `Task ${requestId}`, brief: "", state, answer: null, taskId: null },
  turnId: TurnId.make(run),
  createdAt: "2026-12-02T08:00:00.000Z",
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts |       (activity.payload as BoardAskActivityPayload).state === "open", →       (activity.payload as BoardAskActivityPayload).state !== "declined",
it("MN356: A Board proposal still waiting on the person docks above the composer, the newest of those still open, however far back it was asked; one put on the Board or put off docks none; breaks: an ask made forty turns ago waits on the person with nothing above the composer, or a task already put stands there as if it still waited", () => {
  expect([
    boardAskToDock([proposed("r/29", "r/29", "open")]),
    boardAskToDock([
      proposed("r/12", "r/12", "open"),
      proposed("r/29", "r/29", "open"),
      proposed("r/61", "r/61", "put"),
    ]),
    boardAskToDock([proposed("r/29", "r/29", "put"), proposed("r/30", "r/30", "declined")]),
    boardAskToDock(undefined),
  ]).toEqual(["r/29", "r/29", null, null]);
});
