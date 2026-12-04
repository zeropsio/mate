import { changeWorkKey, EMPTY_APP_WORK, type AppWorkRow } from "@t3tools/client-runtime/data";
import { HqWork, type HqWorkVerdict } from "@t3tools/shared/hqWork";
import { HqScopeDelivery } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { flowChange, PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  activeTask,
  boardLanes,
  boardOf,
  boardQueueWords,
  poolLine,
  LANES,
  taskHeading,
  predictedBoard,
  rowLead,
  boardWorkRow,
  taskConversationRoute,
  taskVerbs,
} from "./projectAutomation/taskBoard.logic.ts";
import { boardChangeRows } from "./projectAutomation/boardChanges.logic";
import { boardAsksOpen } from "./board/boardAsk.logic.ts";
import { taskLife } from "./board/taskLife.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import { taskInHand } from "../../zerops/taskStatus.ts";
import { workView } from "./work/work.logic";
import { taskBeside } from "./board/boardAsk.logic.ts";
import { usageMateTasks } from "../usage/usageAutomated.logic.ts";

const NOW = Date.parse("2026-11-27T12:00:00Z");
const NOW_ISO = "2026-11-27T12:00:00Z";

const TASK_WORK = {
  held: "notStarted",
  queued: "notStarted",
  assigned: "making",
  working: "making",
  waiting: "making",
  stopping: "making",
  taken: "making",
  review: "making",
  merged: "merged",
  done: "ended",
  failed: "ended",
  closed: "ended",
  stopped: "ended",
} satisfies Record<HqAppTask["state"], HqWorkVerdict["state"]>;

const taskWork = (
  id: string,
  change: HqAppTask["change"],
  state: HqWorkVerdict["state"],
  release: "pending" | "carried" | "not-carried" | null = null,
): HqWorkVerdict => ({
  key: change === null ? `t:${id}` : changeWorkKey(change.repo, change.number),
  state,
  stands: release === null ? null : { stage: true, release, reason: null, liveIn: null },
});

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
  work: patch.work ?? taskWork(patch.id, patch.change ?? null, TASK_WORK[patch.state]),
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | lane === "notStarted" || holder?.kind === "person" → lane === "notStarted"
it("MN129: A task a person took stays under their name and their Mate, and moves to Checked once its linked change has an accepted current revision; the task never carries the organization's cost, and leads back to its source chat only for a reader whose list holds that Mate; breaks: a Draft looks ready to merge, personal work costs the organization, or a reader is sent into a Mate they cannot open", () => {
  const context = {
    appId: "shop",
    viewerId: "u-mara",
    personName: (userId: string) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
    mateName: (projectId: string) => (projectId === "p-moss" ? "Moss" : undefined),
  };
  const before = boardOf([taken, linked], NOW, context);
  const { lanes } = boardOf(
    [
      taken,
      {
        ...linked,
        work: taskWork(linked.id, linked.change, "checked"),
      },
    ],
    NOW,
    context,
  );
  expect(before.lanes.checked).toEqual([]);
  expect(before.lanes.making.find((row) => row.id === linked.id)?.linkedStanding).toBe("making");
  expect(boardOf([linked], NOW, context).lanes.checked).toEqual([]);
  const shown = (rows: typeof lanes.making) =>
    rows.map((row) => ({
      id: row.id,
      state: row.state,
      who: row.who,
      cost: row.cost,
      origin: row.origin.words,
      back: row.origin.conversation,
    }));
  expect(shown(lanes.making)).toEqual([
    {
      id: "1",
      state: "Taken by Ivo",
      who: "2h",
      cost: "",
      origin: "Put on board by Rhea",
      back: { mateProjectId: "p-moss", conversationId: "c-moss" },
    },
  ]);
  expect(shown(lanes.checked)).toEqual([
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return item.change.lane; → return "checked";
it("MN373: HQ's newer Draft moves one previously checked work to Working on for every Board reader", () => {
  const checked = overviewStandingLiterals.author[1];
  const ref = { repo: checked.repo, number: checked.number };
  const brief = {
    ...linked,
    change: ref,
    work: taskWork(linked.id, ref, "checked"),
  };
  const board = { state: "known", board: boardOf([brief], NOW, {}) } as const;
  const rowsFor = (change: HqChange, userId: string, state: HqWorkVerdict["state"]) => {
    const sections = boardChangeRows({
      changes: [
        flowChange(
          { ...change, work: taskWork(brief.id, brief.change, state) },
          "https://hq.example",
        ),
      ],
      reader: { userId, person: () => undefined, clock: (at) => at },
    });
    return boardLanes(board, sections, new Set(), { nowMs: NOW }).lanes;
  };
  expect(rowsFor(checked, "dana", "checked").map(({ id, count }) => [id, count])).toEqual([
    ["checked", 1],
  ]);
  const newer = [
    ["dana", standingLiterals.newerWorkAuthorWorking],
    ["sam", standingLiterals.newerWorkMerger],
    ["lee", standingLiterals.newerWorkReader],
  ] as const;
  for (const [reader, standing] of newer) {
    const lanes = rowsFor({ ...checked, ...standing }, reader, "making");
    expect(
      lanes.map(({ name, count }) => [name, count]),
      reader,
    ).toEqual([[PHASE_WORDS.draft, 1]]);
    const row = lanes[0]?.items[0];
    expect(boardWorkRow(row, undefined, { mateName: () => undefined }).line.words).toBe(
      "working on it",
    );
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (asking || broken.length > 0) waitingTasks.push(row); → if (asking) waitingTasks.push(row);
it("MN136: A task that waits for others stands under Not started after the tasks the queue hands out, saying what it waits for; one whose need broke waits on the person who put it, in the box; one whose needs were met is queued like any other; and a task others wait for says how many; breaks: a task stuck on a failed need sits quietly in the queue forever, or a held task looks next in line", () => {
  const plan = { ...put, putBy: "u-mara" };
  const { lanes, waitingTasks } = boardOf(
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
    {
      appId: "shop",
      viewerId: "u-mara",
      waits: {
        asksYou: [],
        heldBroken: [
          { appId: "shop", appName: "Shop", taskId: "c", title: "Redeem cards", at: NOW_ISO },
        ],
      },
    },
  );
  const ids = (rows: typeof lanes.notStarted) => rows.map((row) => row.id);
  expect({
    queued: ids(lanes.notStarted),
    waiting: waitingTasks.map((row) => [row.id, row.state, row.broken.map((need) => need.taskId)]),
    held: boardQueueWords(
      lanes.notStarted.find((row) => row.id === "b")!,
      undefined,
    ),
    waiters: lanes.making.map((row) => [row.id, row.waiters.map((waiter) => waiter.taskId)]),
  }).toEqual({
    queued: ["d", "b", "c"],
    waiting: [["c", "Waits on you", ["s"]]],
    held: expect.stringContaining("Model cards"),
    waiters: [["a", ["b", "c"]]],
  });
});

const sol = { projectId: "p-sol", name: "Sol" };

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const QUEUE_SHOWN = 5; → const QUEUE_SHOWN = 6;
it("MN404: Not started keeps HQ queue positions and shows five rows until the reader opens the fold", () => {
  const positions = [11, 3, 1, 2, 4, 5, 6, 7, 8, 9, 10];
  const next = task({
    id: "next",
    state: "taken",
    taker: { kind: "person", userId: "u-ivo", mateProjectId: "p-sol" },
  });
  const board = boardOf(
    [
      ...positions.map((position) => task({ id: String(position), state: "queued", position })),
      next,
    ],
    NOW,
    { viewerId: "u-ivo", mateName: (id) => (id === "p-sol" ? "Sol" : undefined) },
  );
  const queueOf = (toggled: ReadonlySet<string>) =>
    boardLanes({ state: "known", board }, undefined, toggled, { nowMs: NOW }).lanes.find(
      ({ id }) => id === "notStarted",
    );
  const closed = queueOf(new Set());
  expect(closed?.count).toBe(11);
  expect(closed?.items.map(({ key }) => key)).toEqual(
    positions
      .slice()
      .sort((a, b) => a - b)
      .slice(0, 5)
      .map(String),
  );
  const first = closed?.items[0];
  expect(first?.kind === "task" && boardQueueWords(first.row, undefined)).toContain("1st");
  expect(
    queueOf(new Set(["notStarted"]))
      ?.items.map(({ key }) => key)
      .slice(-2),
  ).toEqual(["10", "11"]);
  expect(
    boardLanes({ state: "known", board }, undefined, new Set(), { nowMs: NOW })
      .lanes.find(({ id }) => id === "making")
      ?.items.map(({ key }) => key),
  ).toEqual(["next"]);
  expect(boardQueueWords(board.lanes.making[0]!, undefined)).toContain("Sol");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | { id: "checked", name: PHASE_WORDS.preview }, → { id: "checked", name: PHASE_WORDS.draft },
it("MN146: The Board gives each work state one lane heading and keeps the separate Done heading for ended work", () => {
  expect(LANES.map(({ id, name }) => [id, name])).toEqual([
    ["making", PHASE_WORDS.draft],
    ["checked", PHASE_WORDS.preview],
    ["merged", PHASE_WORDS.stage],
    ["live", PHASE_WORDS.production],
    ["notStarted", "Not started"],
    ["ended", "Done"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (holder === null || row.lane === "notStarted" || isEndedLane(row.lane)) →   if (holder === null || row.lane === "notStarted")
it("MN148: A row leads with who holds the work now: the Mate that has a task, at work, asking or at rest — a pool Mate or the Mate a person took it into, never the person — and nobody's empty seat while nobody holds it: queued, waiting for others, merged, live or ended; breaks: a person's Mate's work wears the person's face, a lane of finished work mixes Mate faces with task marks, or a task back in the queue still shows the Mate that dropped it", () => {
  const { lanes } = boardOf(
    [
      task({ id: "work", state: "working", mate: sol }),
      task({ id: "ask", state: "waiting", mate: sol }),
      task({
        id: "rev",
        state: "review",
        mate: sol,
        change: { repo: "shop", number: 4 },
        work: taskWork("rev", { repo: "shop", number: 4 }, "checked"),
      }),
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
    },
  );
  const lead = (row: (typeof lanes.ended)[number]) => {
    const said = rowLead(row);
    return [row.id, said.kind === "mate" ? said.state : said.kind];
  };
  expect(LANES.flatMap((lane) => lanes[lane.id].map(lead))).toEqual([
    ["work", "working"],
    ["ask", "needs"],
    ["took", "working"],
    ["rev", "idle"],
    ["merged", "nobody"],
    ["q", "nobody"],
    ["h", "nobody"],
    ["done", "nobody"],
    ["failed", "nobody"],
    ["stopped", "nobody"],
    ["closed", "nobody"],
  ]);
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
    merged: lanes.merged[0]?.history.map((event) => event.kind),
    taken: lanes.making[0]?.history.map((event) => event.kind),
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
  expect(lanes.ended[0]?.result).toBe(said);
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
  expect(lanes.making[0]?.history.map((event) => event.words)).toEqual([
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
it("MN160: A task a person took while their Mate was on another says Next, quietly, while HQ has heard no start of it, its brief waiting in the Mate's conversation behind that turn, and Working on once HQ says its brief reached the Mate, on the Board and on its card alike, whether or not the reader's page holds that conversation; a task under review or ended says its own lane whatever its brief; breaks: a task its Mate has not started reads as under way, beside the task it really is on, or the Board page says Working on where the task's card says Next", () => {
  // Ivo took task 1 into his Fern's main conversation; its brief waits behind Fern's turn.
  const started = (startedAt: string | null) => ({ ...taken, startedAt });
  const onBoard = (startedAt: string | null) =>
    boardOf([started(startedAt)], NOW, {}).lanes.making.map((row) =>
      taskHeading(row.status, row.briefQueued),
    );
  const onCard = (startedAt: string | null) => {
    const session = taskSession({
      source: put,
      taskId: taken.id,
      current: null,
      working: true,
      record: started(startedAt),
      canStop: false,
    });
    return session.status === null
      ? null
      : taskHeading(session.status, session.briefQueued === true);
  };
  expect({
    waiting: onBoard(null),
    reached: onBoard("2026-11-27T10:01:00Z"),
    cardWaiting: onCard(null),
    cardReached: onCard("2026-11-27T10:01:00Z"),
    review: taskHeading("review", true, "checked"),
    merged: taskHeading("merged", true),
  }).toEqual({
    waiting: [{ words: "Next", tone: "quiet" }],
    reached: [{ words: "working on it", tone: "working" }],
    cardWaiting: { words: "Next", tone: "quiet" },
    cardReached: { words: "working on it", tone: "working" },
    review: { words: "checked", tone: "review" },
    merged: { words: "in main", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | lanes[lane].push(row); → lanes[lane === "merged" ? "ended" : lane].push(row);
it("MN231: A task whose change merged reads in main and is grouped under Merged, apart from tasks grouped under Done", () => {
  const { lanes } = boardOf(
    [
      task({ id: "m", state: "merged", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
      task({ id: "c", state: "closed", mate: sol, endedAt: "2026-11-27T10:00:00Z" }),
      task({ id: "f", state: "failed", mate: sol, endedAt: "2026-11-27T09:00:00Z" }),
      task({ id: "w", state: "working", mate: sol }),
    ],
    NOW,
    { appId: "shop" },
  );
  const ids = (rows: typeof lanes.merged) => rows.map((row) => row.id);
  expect({
    merged: ids(lanes.merged),
    done: ids(lanes.ended),
    said: taskHeading("unreleased", false),
  }).toEqual({
    merged: ["m"],
    done: ["c", "f"],
    said: { words: "in main", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const merged = known.filter((task) => task.ended === "merged").length; → const merged = 0;
it("MN232: While the Board reads, merged tasks hold rows up to the visible limit and the folded Done heading keeps the count of other ended tasks", () => {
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
  ).toMatchObject({ merged: 5, ended: 2 });
});

/** A merged task of Sol's, its change `shop#<number>`, ended at `endedAt`. */
const mergedTask = (id: string, number: number, endedAt: string, live = false) =>
  task({
    id,
    state: "merged",
    mate: sol,
    startedAt: "2026-11-01T10:00:00Z",
    endedAt,
    change: { repo: "shop", number },
    work: taskWork(id, { repo: "shop", number }, live ? "live" : "merged"),
  });

const RELEASE: HqWork["release"] = {
  gate: "closed",
  carries: null,
  reason: null,
  candidate: null,
  tag: null,
  inFlight: null,
  outside: null,
};

function deliveryRead(answer: Partial<HqWork>, rows: ReadonlyArray<AppWorkRow> = []) {
  return {
    ...EMPTY_APP_WORK,
    rows: new Map(rows.map((row) => [row.key, row])),
    answer: {
      phases: { making: [], checked: [], merged: [], live: [] },
      notStarted: [],
      release: RELEASE,
      live: null,
      ...answer,
    },
  };
}

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ...(tag === current ? {} : { fold: "closed" as const }), → ...(tag === current ? {} : { fold: "open" as const }),
it("MN234: Live opens the current release and folds earlier work by the tags HQ supplied, keeping the head of a release whose membership is unknown", () => {
  const records = [5, 4, 3, 2, 1, 6].map((version) => {
    const row = mergedTask(`v${version}`, version, NOW_ISO, true);
    return {
      ...row,
      work: {
        ...taskWork(row.id, row.change, "live"),
        stands: { stage: true, release: null, reason: null, liveIn: null },
      },
    };
  });
  const board = { state: "known", board: boardOf(records, NOW, { appId: "shop" }) } as const;
  const scope = { kind: "app-work", appId: "shop", version: 2 };
  const frame = Schema.decodeUnknownSync(HqScopeDelivery)({
    type: "scope-reset",
    scope,
    incarnation: "board-test",
    revision: 1,
    removals: [],
    values: [
      {
        key: "work",
        value: {
          phases: {
            making: [],
            checked: [],
            merged: [],
            live: [
              ...[5, 4, 3, 2, 1].map((version) => ({
                tag: `v0.1.${version}`,
                at: NOW_ISO,
                keys: [changeWorkKey("shop", version)],
              })),
              { tag: "v0.0.9", at: NOW_ISO, keys: null },
              { tag: "v0.0.8", at: NOW_ISO, keys: [] },
            ],
          },
          notStarted: [],
          release: RELEASE,
          live: { tag: "v0.1.5", at: NOW_ISO },
        },
      },
    ],
  });
  expect(frame.scope).toEqual(scope);
  const answer = Schema.decodeUnknownSync(HqWork)(frame.values[0]?.value);
  const appWork = { ...EMPTY_APP_WORK, answer };
  const liveLane = (toggled = new Set<string>()) =>
    boardLanes(board, undefined, toggled, { appWork, nowMs: NOW }).lanes.find(
      ({ id }) => id === "live",
    );
  const live = liveLane();
  expect(live?.liveSince).toContain("v0.1.5");
  expect(live?.groups?.map(({ key, open, count }) => [key, open, count])).toEqual([
    ["v0.1.5", true, 1],
    ["v0.1.4", false, 1],
    ["v0.1.3", false, 1],
    ["v0.1.2", false, 1],
    ["v0.1.1", false, 1],
    ["v0.0.9", true, 0],
    ["v0.0.8", false, 0],
    ["without-release", true, 1],
  ]);
  expect(live?.groups?.find(({ key }) => key === "v0.0.9")?.note).toContain("v0.0.9");
  expect(live?.groups?.find(({ key }) => key === "v0.0.8")?.note).toBeUndefined();
  expect(live?.flatItems).toEqual([]);
  expect(live?.items.map(({ key }) => key)).toEqual(["v5", "v6"]);
  expect(liveLane(new Set(["live/v0.1.1"]))?.items.map(({ key }) => key)).toEqual([
    "v5",
    "v1",
    "v6",
  ]);
  expect(taskHeading("live", false)).toEqual({ words: "live", tone: "finished" });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const count = release ? visibleCarries?.length : counted.length; → const count = inLane.length;
it("MN343: Merged counts the release candidate, groups other merged work, and shows the reader’s share in Mine", () => {
  const records = [1, 2, 3].map((number) => mergedTask(`m${number}`, number, NOW_ISO));
  const board = { state: "known", board: boardOf(records, NOW, { appId: "shop" }) } as const;
  const rows = records.map((record, index): AppWorkRow => ({
    ...taskWork(record.id, record.change, "merged"),
    task: record.id,
    change: record.change,
    title: record.title,
    mine: index === 0,
    holder: null,
    ask: null,
    busy: [],
    failed: [],
  }));
  const keys = rows.map(({ key }) => key);
  const appWork = deliveryRead(
    {
      phases: { making: [], checked: [], merged: keys, live: [] },
      release: { ...RELEASE, carries: keys.slice(0, 2) },
      live: { tag: "v0.1.4", at: NOW_ISO },
    },
    rows,
  );
  const merged = (person: "everyone" | "mine") =>
    boardLanes(board, undefined, new Set(), { appWork, nowMs: NOW, person }).lanes.find(
      ({ id }) => id === "merged",
    );
  expect(merged("everyone")).toMatchObject({
    label: expect.stringContaining("v0.1.4"),
    count: 2,
    flatItems: [{ key: "m1" }, { key: "m2" }],
    groups: [{ label: "Not in this release", items: [{ key: "m3" }] }],
  });
  expect(merged("mine")).toMatchObject({ count: 1, items: [{ key: "m1" }], otherCarries: 1 });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const waits = counted.filter((item) => boxed.has(item)).length; → const waits = items.filter((item) => boxed.has(item)).length;
it("MN402: The In main fold keeps its count when an existing task ask is boxed and expands only the lane rows", () => {
  const board = boardOf(
    Array.from({ length: 7 }, (_, index) =>
      mergedTask(`m${String(index + 1)}`, index + 1, `2026-11-0${String(7 - index)}T12:00:00Z`),
    ),
    NOW,
    { appId: "shop" },
  );
  // The merged standing can reach the Board before navigation clears the task's ask.
  const { box, lanes } = boardLanes({ state: "known", board }, undefined, new Set(["merged"]), {
    nowMs: NOW,
    appWork: deliveryRead({ release: { ...RELEASE, reason: "outside-production" } }),
    asks: [
      { kind: "task", appId: "shop", appName: "Shop", key: "t:m1", taskId: "m1", title: "Task m1" },
    ],
  });
  expect(box.entries.map(({ item }) => item?.key)).toEqual(["m1"]);
  const merged = lanes.find(({ id }) => id === "merged");
  expect({
    count: merged?.count,
    shown: merged?.items.map(({ key }) => key),
    waits: merged?.waits,
    more: merged?.more,
  }).toEqual({
    count: 7,
    shown: ["m2", "m3", "m4", "m5", "m6", "m7"],
    waits: 1,
    more: undefined,
  });
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | const inMain = "in main"; → const inMain = "done";
it("MN235: A task with no Production history reads in main under Merged", () => {
  const { lanes } = boardOf([mergedTask("m", 9, "2026-11-27T11:00:00Z")], NOW, {
    appId: "shop",
  });
  expect({
    merged: lanes.merged.map((row) => row.id),
    said: lanes.merged.map((row) => taskHeading(row.status, false))[0],
  }).toEqual({
    merged: ["m"],
    said: { words: "in main", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const outside = answer?.release.reason === "outside-production"; → const outside = false;
it("MN237: With outside Production the Board folds In main and has no Live lane", () => {
  const board = boardOf(
    [
      mergedTask("a", 1, "2026-11-26T12:00:00Z"),
      mergedTask("b", 2, "2026-11-10T12:00:00Z"),
      ...Array.from({ length: 4 }, (_, index) =>
        mergedTask(`older-${index}`, index + 3, "2026-11-03T12:00:00Z"),
      ),
    ],
    NOW,
    { appId: "shop" },
  );
  const appWork = deliveryRead({ release: { ...RELEASE, reason: "outside-production" } });
  const { lanes } = boardLanes({ state: "known", board }, undefined, new Set(), {
    nowMs: NOW,
    appWork,
  });
  const merged = lanes.find(({ id }) => id === "merged");
  expect(merged).toMatchObject({
    label: "In main",
    count: 6,
    fold: { open: false },
    items: [],
  });
  expect(lanes.some(({ id }) => id === "live")).toBe(false);
  const expanded = boardLanes({ state: "known", board }, undefined, new Set(["merged"]), {
    nowMs: NOW,
    appWork,
  }).lanes.find(({ id }) => id === "merged");
  expect(expanded?.items.map(({ key }) => key)).toEqual([
    "a",
    "b",
    "older-0",
    "older-1",
    "older-2",
    "older-3",
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/boardChanges.logic.ts | lane: state, → lane: pull.standing?.draft?.kind === "accepting" ? "making" : state,
it("MN427: An accepting Draft stays in HQ's lane in both the Board and composer and leaves Waits for you", () => {
  const change = {
    ...overviewStandingLiterals.author[1],
    ...standingLiterals.acceptingThenMerges,
  };
  const key = changeWorkKey(change.repo, change.number);
  const verdict = { key, state: "checked", stands: null } as const;
  const row: AppWorkRow = {
    ...verdict,
    title: change.title,
    change: { repo: change.repo, number: change.number },
    task: null,
    ask: { kind: "accept", since: NOW_ISO },
    busy: ["preview"],
    failed: [],
    mine: true,
    mate: change.mateProjectId,
    holder: { kind: "mate", id: change.mateProjectId },
    changeEvidence: change,
  };
  const appWork = deliveryRead(
    {
      phases: { making: [], checked: [key], merged: [], live: [] },
    },
    [row],
  );
  const sections = boardChangeRows({
    changes: [flowChange({ ...change, work: verdict }, "https://hq.example")],
    workRows: appWork.rows,
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const result = boardLanes({ state: "known", board: boardOf([], NOW, {}) }, sections, new Set(), {
    appWork,
    asks: [
      {
        kind: "change",
        appId: "shop",
        appName: "Shop",
        key,
        title: change.title,
        change: row.change!,
        mateProjectId: change.mateProjectId,
      },
    ],
  });
  const lane = result.lanes.find(({ items }) => items.some(({ workKey }) => workKey === key));
  const composer = workView(appWork, change.mateProjectId);
  expect(lane?.id).toBe("checked");
  expect(result.models.get(lane!.items[0]!.key)?.step.cell).toBe("C2");
  expect(result.box.entries).toHaveLength(0);
  expect(composer).toMatchObject({
    waiting: new Set(),
    rows: [{ key, kind: "work", row: { state: lane?.id }, step: { cell: "C2", waits: false } }],
  });
});

// witness: apps/web/src/zerops/taskSession.logic.ts | taskDeliveryStatus(recorded, record?.work) → recorded
it("MN236: A task’s chapter and Usage say live or in main from its named Work verdict", () => {
  const merged = mergedTask("m", 9, "2026-11-27T11:00:00Z");
  const chapter = (state: "live" | "merged") => {
    const session = taskSession({
      source: put,
      taskId: merged.id,
      current: null,
      working: false,
      record: { ...merged, work: taskWork(merged.id, merged.change, state) },
      canStop: false,
    });
    return session.status === null ? null : taskHeading(session.status, false).words;
  };
  const usage = (state: "live" | "merged") =>
    usageMateTasks({
      tasks: [{ ...merged, work: taskWork(merged.id, merged.change, state) }],
      mateProjectId: sol.projectId,
      since: null,
      until: "2026-11-28T00:00:00Z",
    })[0]?.state;
  expect({
    chapter: [chapter("live"), chapter("merged")],
    usage: [usage("live"), usage("merged")],
  }).toEqual({
    chapter: ["live", "in main"],
    usage: ["live", "in main"],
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

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts |   return (activities ?? []).flatMap((activity) => →   return (activities ?? []).slice(-1).flatMap((activity) =>
it("MN381: Every Board proposal still waiting on the person counts in the one row above the composer, in the order asked, however far back; one put on the Board, put off or closed counts none; breaks: a second open proposal shows nowhere above the composer while the newest one stands there", () => {
  expect([
    boardAsksOpen([
      proposed("r/12", "r/12", "open"),
      proposed("r/29", "r/29", "put"),
      proposed("r/30", "r/30", "open"),
    ]),
    boardAsksOpen([proposed("r/29", "r/29", "put"), proposed("r/30", "r/30", "declined")]),
    boardAsksOpen(undefined),
  ]).toEqual([["r/12", "r/30"], [], []]);
});

// Mara reads her Board: Sol is the pool's, Ivo took tasks into his Fern, Rhea put some from Moss.
const lifeRows = (
  tasks: ReadonlyArray<HqAppTask>,
  delivery?: "waiting" | "live" | "final",
  waits?: NonNullable<Parameters<typeof boardOf>[2]>["waits"],
  working?: (projectId: string) => boolean,
) =>
  LANES.flatMap(
    (lane) =>
      boardOf(
        delivery === undefined
          ? tasks
          : tasks.map((row) => ({
              ...row,
              work: taskWork(
                row.id,
                row.change,
                delivery === "live" ? "live" : "merged",
                delivery === "waiting" ? "pending" : null,
              ),
            })),
        NOW,
        {
          appId: "shop",
          viewerId: "u-mara",
          personName: (userId) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
          mateName: (projectId) => ({ "p-fern": "Fern", "p-moss": "Moss" })[projectId],
          ...(waits === undefined ? {} : { waits }),
          ...(working === undefined ? {} : { working }),
        },
      ).lanes[lane.id],
  );
const lifeOf = (row: ReturnType<typeof lifeRows>[number]) =>
  taskLife({
    proposal: null,
    row,
    holder: row.holder?.kind === "pool" ? row.holder.name : (row.holder?.mate ?? null),
  });
const stopOf = (life: ReturnType<typeof taskLife>) =>
  life.at === -1 ? "none" : (life.stops[life.at] ?? "none");

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts | ? NO_CODE_LINE → ? CODE_LINE
it("MN363: A task's progress line in its card or detail shows the phases it can reach and lights its current phase. Work that ends without code reaching main follows the shorter line to Done.", () => {
  const rows = lifeRows([
    task({ id: "q", state: "queued", position: 1, source: put }),
    task({ id: "h", state: "held", needs: [{ taskId: "q", state: "waiting" }] }),
    task({ id: "w", state: "working", mate: sol }),
    task({ id: "r", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
    task({ id: "d", state: "done", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
    task({ id: "f", state: "failed", mate: sol, endedAt: "2026-11-27T10:00:00Z" }),
  ]);
  const line = (row: (typeof rows)[number] | undefined) => {
    if (row === undefined) return null;
    const life = lifeOf(row);
    return { lane: row.lane, at: stopOf(life), stops: life.stops };
  };
  const at = (id: string) => line(rows.find((each) => each.id === id));
  const [live] = lifeRows([task({ id: "l", state: "merged", mate: sol })], "live");
  const code = ["notStarted", "making", "checked", "merged", "live"];
  const noCode = ["notStarted", "making", "ended"];
  expect({
    proposed: stopOf(taskLife({ proposal: "asking", row: null, holder: null })),
    queued: at("q"),
    held: at("h"),
    working: at("w"),
    review: at("r"),
    live: line(live),
    done: at("d"),
    failed: at("f"),
  }).toEqual({
    proposed: "none",
    queued: { lane: "notStarted", at: "notStarted", stops: code },
    held: { lane: "notStarted", at: "notStarted", stops: code },
    working: { lane: "making", at: "making", stops: code },
    review: { lane: "making", at: "making", stops: code },
    live: { lane: "live", at: "live", stops: code },
    done: { lane: "ended", at: "ended", stops: noCode },
    failed: { lane: "ended", at: "ended", stops: noCode },
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |       : workLine(row.lane, standing.endsMerged === true)), →       : workLine(row.lane, false)),
it("MN364: A merged task's line ends at Merged where nothing says it goes live — HQ has not answered its release, or its application has no production Mate delivers to — and keeps Live ahead of it while it waits for the next release; breaks: a task whose release nobody reports stands one stop short of Live forever", () => {
  const merged = (released?: "waiting" | "live" | "final") => {
    const [row] = lifeRows([task({ id: "m", state: "merged", mate: sol })], released);
    return row === undefined ? null : lifeOf(row).stops;
  };
  expect({
    unanswered: merged(),
    final: merged("final"),
    waiting: merged("waiting"),
    live: merged("live"),
  }).toEqual({
    unanswered: ["notStarted", "making", "checked", "merged"],
    final: ["notStarted", "making", "checked", "merged"],
    waiting: ["notStarted", "making", "checked", "merged", "live"],
    live: ["notStarted", "making", "checked", "merged", "live"],
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |       const yours = row.asks === "you"; →       const yours = row.asks !== null;
it("MN365: A task waits on the reader, in the attention's ink and words, only where it asks them: its Mate's question to the person who put it, their crew's question to its taker, the need they put that broke; the same wait on someone else says whom, quietly; breaks: a reader is called to answer a colleague's question, or misses their own", () => {
  const mine = { ...put, putBy: "u-mara" };
  const wait = (taskId: string) => ({
    appId: "shop",
    appName: "Shop",
    taskId,
    title: `Task ${taskId}`,
    at: NOW_ISO,
  });
  const rows = lifeRows(
    [
      task({ id: "a", state: "waiting", mate: sol, detail: "Paid at checkout?", source: mine }),
      task({ id: "b", state: "waiting", mate: sol, detail: "Paid at checkout?", source: put }),
      task({ id: "s", state: "stopped", title: "Store balances" }),
      task({ id: "n", state: "held", source: mine, needs: [{ taskId: "s", state: "broken" }] }),
      task({
        id: "c",
        state: "taken",
        source: put,
        taker: { ...ivo, userId: "u-mara" },
        progress: { state: "waiting", done: 3, total: 17, at: NOW_ISO },
      }),
      task({
        id: "i",
        state: "taken",
        source: put,
        taker: ivo,
        progress: { state: "waiting", done: 3, total: 17, at: NOW_ISO },
      }),
    ],
    undefined,
    { asksYou: [wait("a")], heldBroken: [wait("n")] },
  );
  const said = (id: string) => {
    const row = rows.find((each) => each.id === id);
    if (row === undefined) return null;
    const life = lifeOf(row);
    return [life.yours, life.tone, life.words];
  };
  expect({
    asksYou: said("a"),
    asksRhea: said("b"),
    yourNeed: said("n"),
    yourCrew: said("c"),
    ivosCrew: said("i"),
  }).toEqual({
    asksYou: [true, "warning", "Waiting for you"],
    asksRhea: [false, "neutral", "Asks Rhea"],
    yourNeed: [true, "warning", "Waiting for you"],
    yourCrew: [true, "warning", "Waiting for you"],
    ivosCrew: [false, "neutral", "Waits on Ivo"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return recipient === null ? TASK_STATUS_WORDS.waiting : `Asks ${recipient}`; → return recipient === null ? TASK_STATUS_WORDS.waiting : "Asks you";
it("MN378: A colleague's Mate asking my colleague is not shown as waiting for me", () => {
  const outsideTask = task({
    id: "external-asks",
    state: "waiting",
    taker: { kind: "person", userId: "theo", mateProjectId: "vira" },
    detail: "Do the tags come back?",
    source: {
      kind: "github-issue",
      repo: "example/app",
      number: 42,
      url: "https://github.com/example/app/issues/42",
      title: "Restore tags",
      author: null,
    },
  });
  const board = boardOf([outsideTask], NOW, {
    appId: "shop",
    viewerId: "reader",
    personName: (id) => (id === "theo" ? "Theo" : undefined),
    waits: { asksYou: [], heldBroken: [] },
  });
  const { box, lanes } = boardLanes({ state: "known", board }, undefined, new Set(), {
    nowMs: NOW,
  });
  expect(box.entries).toEqual([]);
  expect(lanes.find((lane) => lane.id === "making")?.items).toMatchObject([
    { row: { id: outsideTask.id, asks: "Theo", state: "Asks Theo" } },
  ]);
  expect(board.lanes.making[0]?.act).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |           context.working?.(holder.projectId) === true && →           context.working?.(holder.projectId) !== false &&
it("MN366: A task says its Mate is at work, its stop breathing, only while that is known: a person's Mate while the reader's menu draws it working, a pool Mate while the Board says it works; a taken task whose Mate is at rest or not listed reads as answered, never as under way; breaks: a task reads as under way while its Mate sits idle, or a Mate nobody can see is guessed busy", () => {
  const [pool] = lifeRows([task({ id: "w", state: "working", mate: sol })]);
  // The menu draws Fern working, at rest, or does not list it (no word of it at all).
  const said = (working?: boolean) => {
    const [row] = lifeRows(
      [taken],
      undefined,
      undefined,
      working === undefined ? undefined : () => working,
    );
    if (row === undefined) return null;
    const life = lifeOf(row);
    return [life.words, life.pulse];
  };
  expect({
    working: said(true),
    resting: said(false),
    unlisted: said(),
    pool: pool === undefined ? null : [lifeOf(pool).words, lifeOf(pool).pulse],
  }).toEqual({
    working: ["Fern is at work", true],
    resting: ["Answered", false],
    unlisted: ["Answered", false],
    pool: ["Sol is at work", true],
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |     crew: crew === null || crew.total === 0 ? null : { done: crew.done, total: crew.total }, →     crew: crew === null ? null : { done: crew.done, total: crew.total },
it("MN367: A task's crew is counted on its line only where its Mate told HQ how many pieces it has: none without a word, none for a crew with no piece yet; breaks: a task shows an empty 0/0 meter, or a meter for a crew nobody reported", () => {
  const progress = (done: number, total: number) => ({
    state: "working" as const,
    done,
    total,
    at: NOW_ISO,
  });
  const crewOf = (patch: Partial<HqAppTask>) => {
    const [row] = lifeRows([{ ...taken, ...patch }]);
    return row === undefined ? undefined : lifeOf(row).crew;
  };
  expect({
    counted: crewOf({ progress: progress(9, 17) }),
    noPiece: crewOf({ progress: progress(0, 0) }),
    untold: crewOf({ progress: null }),
  }).toEqual({ counted: { done: 9, total: 17 }, noPiece: null, untold: null });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | changeKeys.has(item.workKey) → changes.some(({ taskId }) => taskId === task.id) || changeKeys.has(item.workKey)
it("MN385: The Board keeps a taken task in Working on under its own Work key after its only Draft is dropped. An open change and its task share one row under the change's Work key. A Draft without a task has its own row.", () => {
  const [unlinked, checked] = overviewStandingLiterals.author;
  const dropped = overviewStandingLiterals.readers.author.find(
    ({ standing }) => standing?.change?.kind === "dropped",
  )!;
  const withDraft = {
    ...linked,
    change: { repo: checked.repo, number: checked.number },
    work: taskWork(linked.id, checked, "checked"),
  };
  const afterDrop = { ...taken, change: { repo: dropped.repo, number: dropped.number } };
  const board = { state: "known", board: boardOf([withDraft, afterDrop], NOW, {}) } as const;
  const withTask = (change: HqChange, brief: HqAppTask, state: "checked" | "ended") => ({
    ...change,
    task: {
      id: brief.id,
      title: brief.title,
      source: { kind: "board" as const, putBy: "u-rhea", title: brief.title },
    },
    work: taskWork(brief.id, change, state),
  });
  const sections = boardChangeRows({
    changes: [
      { ...unlinked, work: taskWork("", unlinked, "making") },
      withTask(checked, withDraft, "checked"),
      withTask(dropped, afterDrop, "ended"),
    ].map((change) => flowChange(change, "https://hq.example")),
    reader: { userId: "dana", person: () => undefined, clock: (at) => at },
  });
  const { lanes } = boardLanes(board, sections, new Set(["ended"]), { nowMs: NOW });
  const rows = lanes.flatMap(({ id, items }) =>
    items.map((item) => [
      id,
      item.workKey,
      item.kind === "change" ? (item.task?.id ?? null) : item.row.id,
    ]),
  );
  expect(rows.toSorted()).toEqual([
    ["checked", "c:web:25", linked.id],
    ["ended", "c:web:20", taken.id],
    ["making", "c:web:26", null],
    ["making", "t:1", taken.id],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   const holder = work === undefined ? named : work.holder; →   const holder = null;
it("MN386: The Board keeps a held task's holder, ask and age together in its Work row", () => {
  const asking = task({ ...taken, state: "waiting", detail: "Which date?" });
  const reader = "u-rhea";
  const answer = {
    appId: "shop",
    appName: "Shop",
    taskId: asking.id,
    at: NOW_ISO,
    title: asking.title,
  };
  const board = boardOf([asking], NOW, {
    appId: answer.appId,
    viewerId: reader,
    personName: () => "Ivo",
    waits: { asksYou: [answer], heldBroken: [] },
  });
  const ask = { ...answer, kind: "task", key: `t:${asking.id}`, answer } as const;
  const { box } = boardLanes({ state: "known", board }, undefined, new Set(), {
    asks: [ask],
    nowMs: NOW,
  });
  expect(
    boardWorkRow(box.entries[0]?.item, undefined, { ask, mateName: () => undefined, nowMs: NOW }),
  ).toMatchObject({
    holder: { kind: "person", id: ivo.userId },
    line: { owner: "Ivo", words: "Ivo asks you · your turn", time: "2h" },
  });
});

// witness: apps/web/src/zerops/taskStatus.ts |     input.status === "taken" && input.change === null && !input.briefQueued && !input.workingOnIt →     input.status === "taken" && input.change === null && !input.briefQueued
it("MN387: A taken task its Mate answered without code — no change linked, its brief not waiting, its Mate not at work on it — waits on its taker as one answer: its chapter says Answered and its line says Answered short of Done on the shorter line; while its Mate works on it, it is none of those; breaks: the chapter asks for Mark done while the Board and Work say the task is still being made", () => {
  const mine = task({
    id: "a",
    state: "taken",
    source: put,
    taker: { ...ivo, userId: "u-mara" },
    takenAt: "2026-11-27T10:00:00Z",
    startedAt: "2026-11-27T10:00:00Z",
  });
  const chapter = (working: boolean) =>
    taskSession({
      source: put,
      taskId: mine.id,
      // Its chapter's run is active while its Mate works on it.
      current: null,
      working,
      record: mine,
      canStop: false,
    }).answered === true;
  const board = (working: boolean) => {
    const [row] = lifeRows([mine], undefined, undefined, () => working);
    if (row === undefined) return null;
    const life = lifeOf(row);
    return [life.words, life.yours, life.stops.length, stopOf(life)];
  };
  expect({
    chapter: [chapter(false), chapter(true)],
    board: [board(false), board(true)],
  }).toEqual({
    chapter: [true, false],
    board: [
      ["Answered", true, 3, "making"],
      ["Fern is at work", false, 5, "making"],
    ],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |           inHandOf(holder.projectId) === task.id; →           inHandOf(holder.projectId) !== null;
it("MN388: A task a person took reads as worked on, on the Board, only while its Mate works and it is that Mate's task in hand: of the tasks people took into it, the one whose brief reached it last, never one still waiting behind the turn under way nor another Mate's; breaks: a task its Mate answered reads as still being worked on whenever that Mate works on a later one, while its chapter says Answered", () => {
  const took = (id: string, mateProjectId: string, startedAt: string | null) =>
    task({
      id,
      state: "taken",
      source: put,
      taker: { kind: "person", userId: "u-mara", mateProjectId },
      takenAt: "2026-11-27T09:00:00Z",
      startedAt,
    });
  const first = took("first", "p-fern", "2026-11-27T10:00:00Z");
  const second = took("second", "p-fern", "2026-11-27T11:00:00Z");
  const next = took("next", "p-fern", null);
  const moss = took("moss", "p-moss", "2026-11-27T12:00:00Z");
  // Fern works now, and Moss does not.
  const said = (tasks: ReadonlyArray<HqAppTask>) =>
    Object.fromEntries(
      lifeRows(tasks, undefined, undefined, (projectId) => projectId === "p-fern").map((row) => [
        row.id,
        lifeOf(row).words,
      ]),
    );
  expect({
    newest: taskInHand([second, first, next, moss], "p-fern"),
    otherMate: taskInHand([first, second, moss], "p-moss"),
    onlyWaiting: taskInHand([next, moss], "p-fern"),
    none: taskInHand([], "p-fern"),
    board: said([first, second]),
  }).toEqual({
    newest: "second",
    otherMate: "moss",
    onlyWaiting: null,
    none: null,
    board: { first: "Answered", second: "Fern is at work" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |             offer.done && row.answered →             offer.done
it("MN389: A taken task promotes Mark done in its detail once its Mate answers. While its Mate or crew is at work on it, Mark done stays among the taker's other choices; breaks: a task its Mate is still working on offers Mark done as the reader's next move", () => {
  const mine = task({
    id: "m",
    state: "taken",
    source: put,
    taker: { ...ivo, userId: "u-mara" },
    takenAt: "2026-11-27T10:00:00Z",
    startedAt: "2026-11-27T10:00:00Z",
  });
  const offer = {
    takeInto: [],
    release: true,
    done: true,
    stop: false,
    dropNeed: false,
    words: "none" as const,
  };
  const presses = (record: HqAppTask, working: boolean) => {
    const [row] = lifeRows([record], undefined, undefined, () => working);
    if (row === undefined) return null;
    const can = taskVerbs({ row, offer, press: { kind: "idle" }, stranded: false });
    return [can.primary, can.done];
  };
  const crew = { state: "working" as const, done: 2, total: 5, at: "2026-11-27T10:30:00Z" };
  expect({
    answered: presses(mine, false),
    atWork: presses(mine, true),
    crewAtIt: presses({ ...mine, progress: crew }, false),
  }).toEqual({
    answered: ["done", false],
    atWork: [null, true],
    crewAtIt: [null, true],
  });
});
