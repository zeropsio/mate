import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import type { Says } from "@t3tools/shared/says";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { usageMateTasks } from "../usage/usageAutomated.logic";
import { BoardTaskRowView } from "./board/BoardTaskRow";
import { TaskLine } from "./board/TaskLine";
import { taskLabel, taskLife } from "./board/taskLife.logic";
import {
  boardOf,
  rowLook,
  type BoardContext,
  type BoardRow,
} from "./projectAutomation/taskBoard.logic";

const NOW = Date.parse("2026-11-27T12:00:00Z");
const nova = { projectId: "p-nova", name: "Nova" };
const pool = { kind: "pool" as const, mateProjectId: nova.projectId };
const mine = { kind: "person" as const, userId: "u-mara", mateProjectId: "p-fern" };
const put = {
  kind: "conversation" as const,
  putBy: "u-rhea",
  mateProjectId: "p-moss",
  conversationId: "c-moss",
  title: "Orders",
};

const task = (patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "state">): HqAppTask => ({
  title: `Task ${patch.id}`,
  label: "a conversation",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-27T10:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: 4.2,
  workedMs: 720_000,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  source: put,
  ...hqFiled(patch.id, `Task ${patch.id}`, patch.state, patch.change ?? null, patch.work),
  ...patch,
});

const says = (word: string, label: string, line: string, more: Partial<Says> = {}): Says => ({
  word,
  label,
  line,
  tone: "neutral",
  moving: true,
  since: null,
  seen: null,
  ...more,
});
const stuck = { moving: false, tone: "danger" as const };

const started = "2026-11-27T11:00:00Z";
const ended = "2026-11-27T11:30:00Z";
const atNova = { mate: nova, taker: pool, startedAt: started };
const atFern = { taker: mine, takenAt: started, startedAt: started };

/** One of the 31 states of a task: its record, and what of the reader's own facts it turns on. */
interface State {
  readonly record: Omit<Partial<HqAppTask>, "id"> & Pick<HqAppTask, "state">;
  readonly live?: Partial<HqNavigationMateTask>;
  readonly facts?: BoardContext;
  readonly crewOn?: CrewOnTask;
}
const others = [
  task({ id: "a", state: "working", title: "A" }),
  task({ id: "s", state: "stopped", title: "S" }),
];
const STATES: ReadonlyArray<readonly [string, State]> = [
  ["1 stopping", { record: { state: "working", ...atNova }, live: { stopping: true } }],
  ["2 approval", { record: { state: "approval" } }],
  ["3 need ended", { record: { state: "held", needs: [{ taskId: "s", state: "broken" }] } }],
  ["4 held", { record: { state: "held", needs: [{ taskId: "a", state: "waiting" }] } }],
  [
    "5 for a Mate",
    {
      record: {
        state: "queued",
        forMate: "p-fern",
        stands: says("for-mate", "For Fern", "Fern’s owner takes it."),
      },
    },
  ],
  ["6 on the Board", { record: { state: "queued" } }],
  [
    "7 no key",
    {
      record: {
        state: "queued",
        position: 2,
        stands: says("no-key", "Waits for a key", "No AI key.", stuck),
      },
    },
  ],
  [
    "8 month spent",
    {
      record: {
        state: "queued",
        position: 2,
        stands: says("month-spent", "Waits for the budget", "The budget is spent.", stuck),
      },
    },
  ],
  [
    "9 Mates old",
    {
      record: {
        state: "queued",
        position: 2,
        stands: says("mate-old", "Waits for an update", "Nova needs its update first."),
      },
    },
  ],
  [
    "10 in line",
    {
      record: {
        state: "queued",
        position: 2,
        stands: says("in-line", "2nd in line", "Nova is on another task."),
      },
    },
  ],
  [
    "11 Mate rests",
    {
      record: {
        state: "queued",
        position: 1,
        stands: says("in-line", "Next in line", "Nova looks again at 14:05."),
      },
    },
  ],
  ["12 next", { record: { state: "queued", position: 1 } }],
  ["13 starting", { record: { state: "assigned", mate: nova, taker: pool, startedAt: started } }],
  ["14 at work", { record: { state: "working", ...atNova } }],
  [
    "15 asks",
    {
      record: { state: "working", ...atNova },
      live: { waiting: true },
      facts: { waitingTasks: new Set(["t"]) },
    },
  ],
  [
    "16 taken, Mate old",
    {
      record: {
        state: "taken",
        ...atFern,
        startedAt: null,
        stands: says("mate-old", "Waits for an update", "Fern gets it after its update."),
      },
    },
  ],
  [
    "17 refused",
    {
      record: {
        state: "taken",
        ...atFern,
        startedAt: null,
        stands: says("not-begun", "Not begun", "Fern could not begin it.", stuck),
      },
    },
  ],
  [
    "18 up next",
    {
      record: {
        state: "taken",
        ...atFern,
        startedAt: null,
        stands: says("up-next", "Up next", "Fern starts it after what it is on."),
      },
    },
  ],
  [
    "19 not begun",
    {
      record: {
        state: "taken",
        ...atFern,
        startedAt: null,
        stands: says("not-begun", "Not begun", "Fern has it and has not begun.", {
          moving: false,
          tone: "warning",
        }),
      },
    },
  ],
  [
    "20 not heard",
    {
      record: {
        state: "taken",
        ...atFern,
        startedAt: null,
        stands: says("not-heard", "Up next", "Fern has not picked it up yet."),
      },
    },
  ],
  [
    "21 crew",
    {
      record: {
        state: "taken",
        ...atFern,
        progress: { state: "waiting", done: 1, total: 3, at: started },
      },
    },
  ],
  [
    "22 replied",
    {
      record: {
        state: "taken",
        ...atFern,
        work: {
          key: "t:t",
          title: "Task t",
          state: "making",
          stands: null,
          ask: { kind: "mark-done" },
        },
      } as State["record"],
    },
  ],
  ["23 with", { record: { state: "taken", ...atFern } }],
  [
    "24 review",
    { record: { state: "review", ...atNova, endedAt: ended, change: { repo: "shop", number: 7 } } },
  ],
  [
    "25 merged",
    {
      record: { state: "merged", ...atNova, endedAt: ended, change: { repo: "shop", number: 7 } },
      facts: { released: () => "waiting" },
    },
  ],
  ["26 done", { record: { state: "done", ...atNova, endedAt: ended, detail: "It works." } }],
  ["27 dropped", { record: { state: "closed", ...atNova, endedAt: ended } }],
  [
    "28 failed",
    {
      record: {
        state: "failed",
        ...atNova,
        endedAt: ended,
        detail: "No catalogue file.",
        response: { kind: "retry", since: ended, askedOf: "owners-admins" },
      },
    },
  ],
  [
    "29 failed for good",
    { record: { state: "failed", ...atNova, endedAt: ended, detail: "The app is gone." } },
  ],
  ["30 stopped", { record: { state: "stopped", ...atNova, endedAt: ended, stoppedBy: "u-rhea" } }],
  [
    "31 source stopped",
    { record: { state: "stopped", ...atNova, endedAt: ended, detail: "The issue was closed." } },
  ],
];

const factsOf = ({ live, facts }: State): BoardContext => ({
  appId: "shop",
  viewerId: "u-mara",
  personName: (userId) => ({ "u-rhea": "Rhea" })[userId],
  mateName: (projectId) => ({ "p-fern": "Fern", "p-moss": "Moss" })[projectId],
  working: () => false,
  live: live === undefined ? new Map() : new Map([["t", live as HqNavigationMateTask]]),
  ...facts,
});
const lifeOf = (row: BoardRow) =>
  taskLife({
    proposal: null,
    row,
    holder: row.holder?.kind === "pool" ? row.holder.name : (row.holder?.mate ?? null),
    mood: null,
  });
const rowIn = (tasks: ReadonlyArray<HqAppTask>, facts: BoardContext) =>
  Object.values(boardOf(tasks, NOW, facts).lanes)
    .flat()
    .find((row) => row.id === "t")!;
const textOf = (markup: string) =>
  markup
    .replace(/<[^>]*>/gu, "\n")
    .replaceAll("&#x27;", "'")
    .split("\n")
    .filter((part) => part.trim() !== "");

/** What each place draws of the task `t`: its Board's and project card's row, its two cards, Usage. */
const placesOf = (state: State) => {
  const tasks = [...others, task({ id: "t", ...state.record })];
  const facts = factsOf(state);
  const row = rowIn(tasks, facts);
  const life = lifeOf(row);
  const look = rowLook({
    item: { kind: "task", life, press: { kind: "idle" }, change: row.change, need: row.need },
    age: "",
  });
  // A row's own layout: its mark says a wait, and "No Draft yet" stands for work under way.
  const word =
    look.word === null || look.word.text === "No Draft yet" ? life.words : look.word.text;
  const drawn = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
    textOf(renderToStaticMarkup(element));
  const usage = usageMateTasks({
    tasks,
    mateProjectId: nova.projectId,
    since: null,
    until: "2026-11-28T00:00:00Z",
    nowMs: NOW,
    facts,
  }).find((each) => each.id === "t");
  return {
    tone: life.tone,
    row: [word, look.reason],
    single: drawn(createElement(TaskLine, { life, putBy: null })),
    plan: drawn(createElement(BoardTaskRowView, { row, face: undefined, question: row.question })),
    usage: usage === undefined ? null : taskLabel(lifeOf(usage.row)),
  };
};

/** Each state's label, its reason where it will not go on by itself, and that reason in Usage where it is shorter. */
const SAID: ReadonlyArray<readonly [label: string, why?: string, usage?: string]> = [
  ["Stopping"],
  ["Waits for approval"],
  ["Waits on Rhea"],
  ["After “A”"],
  ["For Fern"],
  ["On the Board"],
  ["Waits for a key", "No AI key."],
  ["Waits for the budget", "The budget is spent."],
  ["Waits for an update"],
  ["2nd in line"],
  ["Next in line"],
  ["Next in line"],
  ["Nova is starting"],
  ["Nova is at work"],
  ["Needs you"],
  ["Waits for an update"],
  ["Not begun", "Fern could not begin it."],
  ["Up next"],
  ["Not begun", "Fern has it and has not begun."],
  ["Up next"],
  ["Needs you"],
  ["Replied"],
  ["With your Fern"],
  ["Ready to accept"],
  ["Merged"],
  ["Done"],
  ["Dropped"],
  ["Failed", "No catalogue file. An Owner or Admin can try again.", "No catalogue file."],
  ["Failed", "The app is gone."],
  ["Stopped"],
  ["Stopped"],
];
/** The states an automated Mate's Usage holds: those it has begun. */
const IN_USAGE = new Set([1, 13, 14, 15, 24, 25, 26, 27, 28, 29, 30, 31]);

// witness: apps/web/src/components/zerops/board/TaskLine.tsx |         {life.standing ?? life.words} →         {life.words}
it("MN-TASKFIVE: A task in each of its 31 states says one label and one reason on the Board, on its project's card, on its own card and a plan's card in a conversation, and in Usage; breaks: a plan's card says 2nd in line of a task the Board says waits for a key", () => {
  const read = STATES.map(([name, state], at) => {
    const { row, single, plan, usage } = placesOf(state);
    const [label, why] = SAID[at] ?? [name];
    const both = why === undefined ? [label] : [label, why];
    return {
      name,
      row,
      single: both.every((part) => single.includes(part)),
      plan: both.every((part) => plan.includes(part)),
      usage,
    };
  });
  expect(read).toEqual(
    STATES.map(([name], at) => {
      const [label, why, inUsage = why] = SAID[at] ?? [name];
      return {
        name,
        row: [label, why ?? null],
        single: true,
        plan: true,
        usage: IN_USAGE.has(at + 1)
          ? inUsage === undefined
            ? label
            : `${label} · ${inUsage}`
          : null,
      };
    }),
  );
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts | if (row.stands !== undefined && !OWN_ORDER.has(row.status)) → if (row.stands !== undefined && false)
it("MN-TASKNEWWORD: A word of HQ's this version does not know keeps its label, its line and its tone in every state it comes with; breaks: a task HQ says is paused by its owner reads Up next, or nothing at all", () => {
  const stands = says("paused-by-owner", "Paused", "Its owner paused it.", stuck);
  const records: ReadonlyArray<State["record"]> = [
    { state: "queued", position: 2, stands },
    { state: "approval", stands },
    { state: "held", needs: [{ taskId: "a", state: "waiting" }], stands },
    { state: "assigned", ...atNova, stands },
    { state: "working", ...atNova, stands },
    { state: "taken", ...atFern, startedAt: null, stands },
    { state: "taken", ...atFern, stands },
    { state: "failed", ...atNova, endedAt: ended, stands },
  ];
  expect(
    records.map((record) => {
      const { tone, row } = placesOf({ record });
      return [record.state, tone, ...row];
    }),
  ).toEqual(records.map(({ state }) => [state, "danger", "Paused", "Its owner paused it."]));
});

// witness: packages/shared/src/hqIntake.ts |   saysNotBegun(task.stands) && !BEFORE_A_MATE.has(task.state) && !nextOnItsMate(task) →   false && !BEFORE_A_MATE.has(task.state) && !nextOnItsMate(task)
it("MN-TASKSTARTED: A task with a change of its own stands where its work does, whatever HQ still says of its brief; breaks: a task with an open change reads Up next", () => {
  const stands = says("up-next", "Up next", "Fern starts it after what it is on.");
  const change = { repo: "shop", number: 7 };
  const row = (record: Partial<State["record"]>) =>
    placesOf({ record: { state: "taken", ...atFern, stands, ...record } }).row[0];
  expect({
    taken: row({ change }),
    review: row({ state: "review", change }),
    unbegun: row({ startedAt: null }),
  }).toEqual({ taken: "With your Fern", review: "Ready to accept", unbegun: "Up next" });
});

// witness: apps/web/src/components/usage/usageAutomated.logic.ts | return started < until && ended >= since ? [{ task, started }] : []; → return started < until ? [{ task, started }] : [];
it("MN-TASKPERIOD: Usage lists the tasks an automated Mate worked on in the period with what each cost, and no other; breaks: it lists a task that ended before the period, one not begun, or one of another Mate", () => {
  const listed = usageMateTasks({
    tasks: [
      task({ id: "in", state: "working", ...atNova }),
      task({
        id: "across",
        state: "done",
        ...atNova,
        startedAt: "2026-11-25T11:00:00Z",
        endedAt: ended,
        spentUsd: 1.5,
      }),
      task({
        id: "before",
        state: "done",
        ...atNova,
        startedAt: "2026-11-25T11:00:00Z",
        endedAt: "2026-11-25T12:00:00Z",
      }),
      task({ id: "unbegun", state: "assigned", ...atNova, startedAt: null }),
      task({ id: "other", state: "working", ...atNova, mate: { projectId: "p-sol", name: "Sol" } }),
    ],
    mateProjectId: nova.projectId,
    since: "2026-11-27T00:00:00Z",
    until: "2026-11-28T00:00:00Z",
    nowMs: NOW,
    facts: {},
  });
  expect(listed.map(({ id, cost, worked }) => [id, cost, worked])).toEqual([
    ["in", "$4.20", "12m"],
    ["across", "$1.50", "12m"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts |     return saysStanding(row.stands, row.repair?.asked); →     return saysStanding(row.stands);
it("MN-RETRYWAITS: A failed task whose Try again waits says what it waits for and, to a reader who cannot end that, who can; breaks: it reads Failed while its Mate is about to start, or a Developer waits for money nobody was asked for", () => {
  const spent = says("month-spent", "Waits for budget", "This month's budget is spent.", stuck);
  const told = says("retry-asked", "Waits for its Mate", "Nova has not begun.", { moving: false });
  const shown = (stands: typeof spent, more: Partial<State["record"]>, repairs = false) => {
    const state: State = {
      record: { state: "failed", ...atNova, endedAt: ended, stands, ...more },
      facts: { repairs },
    };
    const facts = factsOf(state);
    const row = rowIn([...others, task({ id: "t", ...state.record })], facts);
    return [lifeOf(row).outcome, ...placesOf(state).row];
  };
  expect({
    developer: shown(spent, { repair: "limit" }),
    owner: shown(spent, { repair: "limit" }, true),
    told: shown(told, {}),
  }).toEqual({
    developer: [
      null,
      "Waits for budget",
      "This month's budget is spent. An Owner or Admin raises the limit on the project’s Automation page.",
    ],
    owner: [null, "Waits for budget", "This month's budget is spent."],
    told: [null, "Waits for its Mate", "Nova has not begun."],
  });
});
