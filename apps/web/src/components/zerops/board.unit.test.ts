import {
  NEEDS_YOU_WORD,
  STOP_WORDS,
  WORK_PHASE_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  activeTask,
  boardLanes,
  boardOf,
  type BoardContext,
  LANES,
  laneOf,
  laneState,
  predictedBoard,
  rowLead,
  rowLook,
  spendMeter,
  taskConversationRoute,
  taskSheetChange,
  taskVerbs,
} from "./projectAutomation/taskBoard.logic.ts";
import { poolMateMark, type RowPress } from "./projectAutomation/projectAutomation.logic.ts";
import { takeMenu } from "./projectAutomation/takeMenu.logic.ts";
import type { TakeCrew } from "../../zerops/crew/useBoardCrewGive.ts";
import { boardAsksWaiting } from "./board/boardAsk.logic.ts";
import { sheetFacts, taskLife } from "./board/taskLife.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import { taskBeside } from "./board/boardAsk.logic.ts";
import { usageMateTasks } from "../usage/usageAutomated.logic.ts";
import { boardHead } from "./projectAutomation/boardHead.logic.ts";
import { pageTrail } from "./system/Crumbs.logic.ts";

const NOW = Date.parse("2026-11-27T12:00:00Z");
const NOW_ISO = "2026-11-27T12:00:00Z";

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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | offer.done && row.answered → offer.done
it("MN389: A taken task promotes Mark done in its detail once its Mate answers. While its Mate or crew is at work on it, Mark done stays among the taker's other choices; breaks: a task its Mate is still working on offers Mark done as the reader's next move", () => {
  const offer = {
    takeInto: [],
    release: true,
    done: true,
    stop: false,
    dropNeed: false,
    words: "none" as const,
  };
  const press = (record: HqAppTask, working: boolean) => {
    const board = boardOf([record], NOW, { viewerId: ivo.userId, working: () => working });
    const [row] = board.lanes.progress;
    if (row === undefined) throw new Error("Missing taken task");
    const { primary, done } = taskVerbs({ row, offer, press: { kind: "idle" } });
    return { primary, done };
  };
  const progress = { state: "working" as const, done: 2, total: 5, at: NOW_ISO };
  expect({
    answered: press(taken, false),
    atWork: press(taken, true),
    crewAtIt: press({ ...taken, progress }, false),
  }).toEqual({
    answered: { primary: "done", done: false },
    atWork: { primary: null, done: true },
    crewAtIt: { primary: null, done: true },
  });
});

// witness: apps/web/src/zerops/taskStatus.ts |   return task.work === undefined ? listed : workReference(task.work.key).change; →   return listed;
it("MN500: A task its taker still holds whose every Draft closed unmerged is its own work again, as HQ's verdict names it: its row names no Draft, its own sheet opens and Mark done is its taker's next move, while a task whose Draft is open keeps that Draft's sheet; breaks: a task whose Draft was dropped stands In progress forever behind a dropped Draft's sheet that offers no press", () => {
  const offer = {
    takeInto: [],
    release: true,
    done: true,
    stop: true,
    dropNeed: false,
    words: "none" as const,
  };
  // Ivo's Fern opened Draft #7 for the task, then dropped it: HQ still lists the Draft.
  const withDraft = { ...taken, change: { repo: "shop", number: 7 } };
  const read = (key: string) => {
    const record = { ...withDraft, work: { key, state: "making" as const, stands: null } };
    const board = boardOf([record], NOW, { viewerId: ivo.userId, working: () => false });
    const [row] = board.lanes.progress;
    if (row === undefined) throw new Error("Missing taken task");
    return {
      said: row.change?.said ?? null,
      sheet: taskSheetChange(row) ?? null,
      primary: taskVerbs({ row, offer, press: { kind: "idle" } }).primary,
    };
  };
  expect({ dropped: read("t:1"), open: read("c:shop:7") }).toEqual({
    dropped: { said: null, sheet: null, primary: "done" },
    open: { said: "#7", sheet: { repo: "shop", number: 7 }, primary: null },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | lane === "queued" || holder?.kind === "person" → lane === "queued"
it("MN129: A task a person took stays under their name and their Mate, and moves to Ready to merge once its linked change has an Accepted version; the task never carries the organization's cost, and leads back to its source chat only for a reader whose list holds that Mate; breaks: a Draft looks ready to merge, personal work costs the organization, or a reader is sent into a Mate they cannot open", () => {
  const context = {
    appId: "shop",
    viewerId: "u-mara",
    personName: (userId: string) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
    mateName: (projectId: string) => (projectId === "p-moss" ? "Moss" : undefined),
    working: (projectId: string) => projectId === ivo.mateProjectId,
  };
  const draft = {
    ...shopChange,
    number: 7,
    work: { ...shopChange.work, state: "making" as const },
  };
  const accepted = { ...draft, work: { ...draft.work, state: "checked" as const } };
  const before = boardOf([taken, linked], NOW, {
    ...context,
    openChanges: [{ ...accepted, repo: "other" }, draft],
  });
  const { lanes } = boardOf([taken, linked], NOW, { ...context, openChanges: [accepted] });
  expect(before.lanes.review).toEqual([]);
  expect(before.lanes.progress.find((row) => row.id === linked.id)?.linkedStanding).toBe("making");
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const waits = context.waitingTasks?.has(task.id) ?? step.waits; → const waits = step.waits;
it("MN136: A task that waits for others stands in Backlog after the tasks the queue hands out, saying what it waits for; one whose need broke waits on the person who put it, saying so in its row; one whose needs were met is queued like any other; and a task others wait for says how many; breaks: a task stuck on a failed need sits quietly in the queue forever, or a held task looks next in line", () => {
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
    { appId: "shop", viewerId: "u-mara", waitingTasks: new Set(["c"]) },
  );
  const ids = (rows: typeof lanes.queued) => rows.map((row) => row.id);
  expect({
    queued: ids(lanes.queued),
    waiting: lanes.queued.flatMap((row) =>
      row.asks === null ? [] : [[row.id, row.state, row.broken.map((need) => need.taskId)]],
    ),
    held: lanes.queued.find((row) => row.id === "b")?.needs.map((need) => need.title),
    waiters: lanes.progress.map((row) => [row.id, row.waiters.map((waiter) => waiter.taskId)]),
  }).toEqual({
    queued: ["d", "b", "c"],
    waiting: [["c", "Waits on you", ["s"]]],
    held: ["Model cards"],
    waiters: [["a", ["b", "c"]]],
  });
});

const sol = { projectId: "p-sol", name: "Sol" };
const shopChange = {
  repo: "shop",
  number: 4,
  work: {
    key: "c:shop:4",
    state: "checked" as const,
    stands: { stage: false, release: null, reason: null, liveIn: null },
  },
};

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   { id: "queued", name: WORK_PHASE_WORDS[0] }, →   { id: "review", name: WORK_PHASE_WORDS[0] },
it("MN146: The Board draws Backlog, In progress, In review, Merged, Live, Done and Stopped in that order. Each piece of work stands in its own phase or outcome lane", () => {
  expect(LANES.map((lane) => lane.id)).toEqual([
    "queued",
    "progress",
    "review",
    "merged",
    "live",
    "done",
    "stopped",
  ]);
  expect(LANES.map((lane) => lane.name)).toEqual([...WORK_PHASE_WORDS, "Done", "Stopped"]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (holder === null || row.status === "queued" || row.status === "held") →   if (holder === null || row.lane === "queued" || row.status === "held")
it("MN148: A task row leads with its current Mate, even before that Mate starts the task. A queued task has the Backlog mark and a failed task has the failure mark in its phase. Stopped and dropped tasks share the Stopped mark", () => {
  const { lanes } = boardOf(
    [
      task({ id: "work", state: "working", mate: sol }),
      task({
        id: "ask",
        state: "waiting",
        mate: sol,
        work: {
          key: "t:ask",
          state: "making",
          stands: null,
          ask: { kind: "answer", since: NOW_ISO },
        },
      }),
      task({ id: "rev", state: "review", mate: sol, change: { repo: "shop", number: 4 } }),
      task({
        id: "took",
        state: "taken",
        startedAt: "2026-11-27T10:00:00Z",
        taker: { kind: "person", userId: "u-ivo", mateProjectId: "p-fern" },
      }),
      task({ id: "q", state: "queued", position: 1, mate: sol }),
      task({
        id: "next",
        state: "taken",
        taker: { kind: "person", userId: "u-ivo", mateProjectId: "p-fern" },
        work: { key: "t:next", state: "notStarted", stands: null },
      }),
      task({ id: "h", state: "held", needs: [{ taskId: "work", state: "waiting" }] }),
      ...(["merged", "done", "failed", "stopped", "closed"] as const).map((state) =>
        task({ id: state, state, mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
      ),
    ],
    NOW,
    {
      appId: "shop",
      personName: (userId) => (userId === "u-ivo" ? "Ivo" : undefined),
      working: (projectId) => projectId === "p-fern",
      openChanges: [shopChange],
    },
  );
  const lead = (row: (typeof lanes.done)[number]) => {
    const said = rowLead(row);
    return [
      row.id,
      said.kind === "mate" ? said.state : said.kind === "glyph" ? said.glyph : said.kind,
    ];
  };
  expect(LANES.flatMap((lane) => lanes[lane.id].map(lead))).toEqual([
    ["q", "queued"],
    ["next", "idle"],
    ["h", "held"],
    ["work", "working"],
    ["ask", "needs"],
    ["took", "working"],
    ["failed", "failed"],
    ["rev", "idle"],
    ["merged", "merged"],
    ["done", "done"],
    ["stopped", "stopped"],
    ["closed", "stopped"],
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   return [...events].sort((a, b) => a.ms - b.ms).map(({ event }) => event); →   return events.map(({ event }) => event);
it("MN150: A task's history says where it came from, who took it or which Mate it was handed to, and how it ended, oldest first, each by when it happened; breaks: the sheet tells a task's story out of order, or says it ended before it was taken", () => {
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
    taken: lanes.progress[0]?.history.map((event) => event.kind),
  }).toEqual({
    merged: ["put", "handed", "ended"],
    taken: ["taken", "put"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       result: task.result ?? null, →       result: null,
it("MN339: A finished task's sheet says what its Mate said it did, in the Mate's own closing words; breaks: a task an automated Mate finished leaves everyone on the Board with nothing about what was done", () => {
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
it("MN154: A task's history also says when its needs were met, each question its Mate asked with the question, and each time its putter answered, by who and never what, in order with the rest; breaks: the sheet shows an answer without the question it answered, or hides that a held task went in line", () => {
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
it("MN153: The Board's keyboard stands on the row it was moved to last, else the task open in its sheet, else the first row, and moves one row at a time, held at the list's ends; breaks: Enter reopens a task the reader moved away from, or the keys do nothing until a row is clicked", () => {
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

// witness: apps/web/src/components/zerops/projectAutomation/projectAutomation.logic.ts |   return input.held ? "done" : "idle"; →   return "idle";
it("MN250: A face in the Board's head shows its automated Mate free to take the next task only when it is: one at work, on a task, asking, or held by HQ on a change that waits for review never reads free; breaks: the Board says a Mate is free while HQ will hand it nothing, so a queued task looks stuck for no reason", () => {
  const cases = [
    { working: false, task: null, held: false, mark: "idle" },
    { working: false, task: { done: true as const }, held: false, mark: "idle" },
    { working: false, task: null, held: true, mark: "done" },
    { working: false, task: { done: true as const }, held: true, mark: "done" },
    { working: false, task: {}, held: false, mark: "working" },
    { working: true, task: null, held: false, mark: "working" },
    { working: false, task: { waiting: true }, held: false, mark: "needs" },
  ] as const;
  for (const { mark, ...input } of cases) {
    expect(poolMateMark(input), JSON.stringify(input)).toBe(mark);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const change = taskWorkChange(task); → const change = task.pullRequest === null ? taskWorkChange(task) : null;
it("MN489: A task's sheet says under its stops, in words, who holds it, opening its conversation, its change in Mate by the number its card tags, that change's pull request on GitHub as a link out, and who put it; a task that has only a pull request is linked by that alone, and one nobody took says who put it; breaks: a task GitHub mirrors names its pull request in place of its change in Mate, and its sheet is not its change's", () => {
  const pr = { number: 386, url: "https://github.com/acme/shop/pull/386" };
  const source = { kind: "board" as const, putBy: "u-rhea", title: "Mirrored" };
  // Sol, a pool Mate, merged its change #20, which GitHub mirrors as PR #386; Rhea put the task.
  const mirrored = task({
    id: "m",
    state: "merged",
    source,
    mate: { projectId: "p-sol", name: "Sol" },
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
    change: { repo: "shop", number: 20 },
    pullRequest: pr,
  });
  // An older task of Sol's that HQ links by its pull request alone.
  const prOnly = task({ ...mirrored, id: "p", pullRequest: { ...pr, number: 12 }, change: null });
  const queued = task({ id: "q", state: "queued", source });
  const board = boardOf([mirrored, prOnly, queued], NOW, {
    appId: "a-shop",
    personName: (userId) => (userId === "u-rhea" ? "Rhea" : undefined),
  });
  const rows = new Map(
    Object.values(board.lanes).flatMap((lane) => lane.map((row) => [row.id, row])),
  );
  const facts = (id: string) => {
    const row = rows.get(id);
    if (row === undefined) throw new Error(`Missing task ${id}`);
    const said = sheetFacts({ kind: "task", row }, { mate: null, crew: null });
    return {
      work: row.change?.work ?? null,
      holder: said.holder,
      change: said.change,
      pullRequest: said.pullRequest?.href ?? null,
      put: said.put?.words === row.origin.full && row.origin.full.includes("Rhea"),
    };
  };
  expect({ mirrored: facts("m"), prOnly: facts("p"), queued: facts("q") }).toEqual({
    mirrored: {
      work: { repo: "shop", number: 20 },
      holder: { kind: "mate", words: "Sol", opens: "/mate/p-sol" },
      change: "#20",
      pullRequest: pr.url,
      put: true,
    },
    prOnly: {
      work: null,
      holder: { kind: "mate", words: "Sol", opens: "/mate/p-sol" },
      change: null,
      pullRequest: pr.url,
      put: true,
    },
    queued: { work: null, holder: null, change: null, pullRequest: null, put: true },
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |       pullRequest: pullRequestLink(subject.pullRequest), →       pullRequest: null,
it("MN490: A change's sheet with no task behind it says under its stops, in words, its Mate as whose it is, its number and its pull request on GitHub as a link out, and names no person beside them; breaks: a change's pull request is reached only from its menu, or the person whose Mate made it is said to have opened it", () => {
  const pr = { number: 386, url: "https://github.com/acme/shop/pull/386" };
  // Dana reads the sheet; Lark is her Mate, or Rhea's, or a Mate nobody is named for.
  const facts = (owner: string | null) =>
    sheetFacts(
      { kind: "change", number: 20, pullRequest: pr, owner },
      { mate: "Lark", crew: null },
    );
  const line = (holder: string) => ({
    holder: { kind: "mate", words: holder, opens: null },
    change: "#20",
    pullRequest: { label: "PR #386", href: pr.url },
    put: null,
  });
  expect({ reader: facts("you"), colleague: facts("Rhea"), unnamed: facts(null) }).toEqual({
    reader: line("Your Lark"),
    colleague: line("Rhea’s Lark"),
    unnamed: line("Lark"),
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
it("MN160: A task a person took while their Mate was on another says Up next, quietly, until HQ says its brief reached that Mate. It then says In progress on both the Board and its card. A reviewed or ended task says its own phase or outcome whatever its brief", () => {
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
    review: laneState("review", "review", true, "checked"),
    merged: laneState("merged", "merged", true),
  }).toEqual({
    waiting: [{ words: "Up next", tone: "quiet" }],
    reached: [{ words: LANES.find((lane) => lane.id === "progress")?.name, tone: "working" }],
    cardWaiting: { words: "Up next", tone: "quiet" },
    cardReached: { words: LANES.find((lane) => lane.id === "progress")?.name, tone: "working" },
    review: laneState("review", "review", false, "checked"),
    merged: { words: "Merged", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return "merged"; → return "done";
it("MN231: A merged task waiting for production stands in Merged, a failed task stays in its working phase, a dropped task stands in Stopped, and Done holds only work that finished successfully without a change", () => {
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
  const ids = (rows: typeof lanes.merged) => rows.map((row) => row.id);
  expect({
    merged: ids(lanes.merged),
    progress: ids(lanes.progress),
    stopped: ids(lanes.stopped),
    done: ids(lanes.done),
    said: laneState(laneOf("unreleased"), "unreleased", false),
  }).toEqual({
    merged: ["m"],
    progress: ["f", "w"],
    stopped: ["c"],
    done: [],
    said: { words: "Merged", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const merged = known.filter((task) => task.ended === "merged").length; → const merged = 0;
it("MN232: While the Board reads, navigation predicts up to five rows in each of Merged, Done and Stopped. A failed task predicts a row in In progress", () => {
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
  ).toMatchObject({ merged: 5, progress: 1, done: 0, stopped: 1 });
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | nowMs - Date.parse(endedAt ?? "") < LIVE_SHOWN_MS → Number.isFinite(Date.parse(endedAt ?? ""))
it("MN234: A task whose change runs in production stands under Live, between Merged and Done, says Live wherever it is drawn, and shows the ones that merged this week until the earlier ones are asked for; breaks: work in production reads as still waiting for a release, or a long run of live tasks buries Done", () => {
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
    merged: board.lanes.merged.map((row) => row.id),
    live: board.lanes.live.map((row) => row.id),
    shown: board.shown.live,
    said: laneState("live", "live", false),
  }).toEqual({
    after: ["merged", "live", "done", "stopped"],
    merged: ["d"],
    live: ["a", "b", "c"],
    shown: 2,
    said: { words: "Live", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | week === null || picked !== undefined ? null : weekly ? Math.max(week, RECENT_SHOWN) : week; → week === null || picked !== undefined ? null : week;
it("MN343: A Merged or Live lane that merged nothing this week still shows its latest five, its heading counting them all and the rest behind Show earlier; breaks: the Board draws a lane heading over nothing but a Show 8 earlier", () => {
  const board = boardOf(
    Array.from({ length: 8 }, (_, index) =>
      mergedTask(`m${String(index)}`, index + 1, `2026-11-0${String(index + 1)}T12:00:00Z`),
    ),
    NOW,
    { appId: "shop", released: () => "final" },
  );
  const merged = boardLanes({ state: "known", board }, undefined, new Set(), NOW).lanes.find(
    (lane) => lane.id === "merged",
  );
  expect({ shown: merged?.items.length, count: merged?.count, earlier: merged?.earlier }).toEqual({
    shown: 5,
    count: "8",
    earlier: 3,
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | (lane.id === "done" || lane.id === "stopped") && more ? countRecent(tasks, nowMs) : null; → null;
it("MN491: A Done lane past its latest five says in its heading how many of its tasks ended this week, or no figure where none did, and offers the rest behind Show earlier; breaks: its heading counts the ended tasks the Board holds, a figure that stays the same however many tasks are marked done", () => {
  const done = (ended: ReadonlyArray<string>) => {
    const board = boardOf(
      ended.map((endedAt, index) =>
        task({ id: `d${String(index)}`, state: "done", mate: sol, endedAt }),
      ),
      NOW,
      { appId: "shop" },
    );
    const lane = boardLanes({ state: "known", board }, undefined, new Set(), NOW).lanes.find(
      ({ id }) => id === "done",
    );
    return { shown: lane?.items.length, count: lane?.count, earlier: lane?.earlier };
  };
  const earlier = Array.from(
    { length: 8 },
    (_, index) => `2026-11-0${String(index + 1)}T12:00:00Z`,
  );
  expect([
    done(earlier),
    done([...earlier.slice(0, 6), "2026-11-26T12:00:00Z", "2026-11-27T09:00:00Z"]),
    done(earlier.slice(0, 3)),
  ]).toEqual([
    { shown: 5, count: undefined, earlier: 3 },
    { shown: 5, count: "2 this week", earlier: 3 },
    { shown: 3, count: "3", earlier: 0 },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | return "merged"; → return "live";
it("MN235: A merged task with unknown production standing stays under Merged. The Board says Live when HQ has production evidence", () => {
  const { lanes } = boardOf([mergedTask("m", 9, "2026-11-27T11:00:00Z")], NOW, {
    appId: "shop",
    released: () => "merged",
  });
  expect({
    merged: lanes.merged.map((row) => row.id),
    said: lanes.merged.map((row) => laneState(row.lane, row.status, false))[0],
  }).toEqual({
    merged: ["m"],
    said: { words: "Merged", tone: "finished" },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |       merged: countRecent(lanes.merged, nowMs), →       merged: RECENT_SHOWN,
it("MN237: When Mate has no production to release to, merged tasks stand in Merged. The Board initially shows merges from the last seven days", () => {
  const board = boardOf(
    [mergedTask("a", 1, "2026-11-26T12:00:00Z"), mergedTask("b", 2, "2026-11-10T12:00:00Z")],
    NOW,
    { appId: "shop", released: () => "final" },
  );
  expect({
    merged: board.lanes.merged.map((row) => row.id),
    elsewhere: [board.lanes.live.length, board.lanes.done.length],
    shown: board.shown.merged,
    said: laneState("merged", "final", false),
  }).toEqual({
    merged: ["a", "b"],
    elsewhere: [0, 0],
    shown: 1,
    said: { words: "Merged", tone: "finished" },
  });
});

// witness: apps/web/src/zerops/taskSession.logic.ts | const status = recorded === undefined ? undefined : releasedStatus(recorded, input.released); → const status = recorded;
it("MN236: A merged task says the same word in its conversation's chapter and on Usage as on the Board — Live or Merged — and its chapter says nothing of it until HQ answered where its change stands; breaks: a chapter says a task waits for a release that went live, or says Merged and then changes its mind", () => {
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
    chapter: ["Live", "Merged", "Merged", null],
    usage: ["Live", "Merged", "Merged"],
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
it("MN463: Every Board proposal still waiting on the person counts in the indicator above the composer, in the order asked, however far back; one put on the Board, put off or closed counts none; breaks: an earlier open proposal goes uncounted while the newest one counts", () => {
  const keys = (activities: ReadonlyArray<OrchestrationThreadActivity> | undefined) =>
    boardAsksWaiting(activities).map(({ key }) => key);
  expect([
    keys([
      proposed("r/12", "r/12", "open"),
      proposed("r/29", "r/29", "put"),
      proposed("r/30", "r/30", "open"),
    ]),
    keys([proposed("r/29", "r/29", "put"), proposed("r/30", "r/30", "declined")]),
    keys(undefined),
  ]).toEqual([["r/12", "r/30"], [], []]);
});

// Mara reads her Board: Sol is the pool's, Ivo took tasks into his Fern, Rhea put some from Moss.
const lifeRows = (
  tasks: ReadonlyArray<HqAppTask>,
  released?: "waiting" | "live" | "final",
  answers?: BoardContext["answers"],
) =>
  LANES.flatMap(
    (lane) =>
      boardOf(tasks, NOW, {
        appId: "shop",
        viewerId: "u-mara",
        personName: (userId) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[userId],
        mateName: (projectId) => ({ "p-fern": "Fern", "p-moss": "Moss" })[projectId],
        ...(released === undefined ? {} : { released: () => released }),
        answers,
        waitingTasks: answers === undefined ? undefined : new Set(["a", "n", "c"]),
      }).lanes[lane.id],
  );
const lifeOf = (
  row: ReturnType<typeof lifeRows>[number],
  mood: "working" | "needs" | "idle" | null = null,
) =>
  taskLife({
    proposal: null,
    row,
    holder: row.holder?.kind === "pool" ? row.holder.name : (row.holder?.mate ?? null),
    mood,
  });
const stopOf = (life: ReturnType<typeof taskLife>) =>
  life.at === -1 ? "none" : (life.stops[life.at]?.name ?? "none");

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |   const line = workLine(row.work, input.goesLive !== false && !endsAtMerged(row.status)); →   const line = workLine("making", input.goesLive !== false && !endsAtMerged(row.status));
it("MN363: On a task card or sheet, the four-stop ladder follows the Work phase. Backlog leaves it unlit, failure keeps its phase, and a finished, stopped or dropped task has an outcome instead", () => {
  const rows = lifeRows([
    task({ id: "q", state: "queued", position: 1, source: put }),
    task({ id: "h", state: "held", needs: [{ taskId: "q", state: "waiting" }] }),
    task({ id: "w", state: "working", mate: sol }),
    task({ id: "d", state: "working", mate: sol, change: { repo: "shop", number: 9 } }),
    task({
      id: "r",
      state: "review",
      mate: sol,
      change: { repo: "shop", number: 4 },
      work: shopChange.work,
    }),
    task({ id: "done", state: "done", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
    task({ id: "failed", state: "failed", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
    task({
      id: "stopped",
      state: "stopped",
      mate: sol,
      detail: "The request changed.",
      endedAt: "2026-11-27T11:00:00Z",
    }),
    task({ id: "dropped", state: "closed", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
  ]);
  const at = (id: string) => {
    const row = rows.find((each) => each.id === id);
    return row === undefined ? null : stopOf(lifeOf(row));
  };
  const [merged] = lifeRows([task({ id: "m", state: "merged", mate: sol })], "waiting");
  const [live] = lifeRows([task({ id: "l", state: "merged", mate: sol })], "live");
  const [progress, review, mergedWord, liveWord] = STOP_WORDS;
  expect({
    proposed: stopOf(taskLife({ proposal: "asking", row: null, holder: null, mood: null })),
    queued: at("q"),
    held: at("h"),
    working: at("w"),
    drafted: at("d"),
    review: at("r"),
    merged: merged === undefined ? null : stopOf(lifeOf(merged)),
    live: live === undefined ? null : stopOf(lifeOf(live)),
    done: at("done"),
    failed: at("failed"),
    stopped: at("stopped"),
    dropped: at("dropped"),
  }).toEqual({
    proposed: "none",
    queued: "none",
    held: "none",
    working: progress,
    drafted: progress,
    review,
    merged: mergedWord,
    live: liveWord,
    done: "none",
    failed: progress,
    stopped: "none",
    dropped: "none",
  });
  expect(
    rows.filter((row) => row.lane === "stopped").map((row) => lifeOf(row).outcome),
  ).toMatchObject([
    {
      glyph: "stopped",
      word: "Stopped",
      reason: "The request changed.",
      at: "2026-11-27T11:00:00Z",
    },
    { glyph: "stopped", word: "Dropped", reason: null, at: "2026-11-27T11:00:00Z" },
  ]);
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |   const line = workLine(row.work, input.goesLive !== false && !endsAtMerged(row.status)); →   const line = workLine(row.work, input.goesLive !== false);
it("MN364: A merged task's line ends at Merged where nothing says it goes live — HQ has not answered its release, or its application has no production Mate delivers to — and keeps Live ahead of it while it waits for the next release; breaks: a task whose release nobody reports stands one stop short of Live forever", () => {
  const merged = (released?: "waiting" | "live" | "final") => {
    const [row] = lifeRows([task({ id: "m", state: "merged", mate: sol })], released);
    return row === undefined ? null : lifeOf(row).stops.map(({ name }) => name);
  };
  expect({
    unanswered: merged(),
    final: merged("final"),
    waiting: merged("waiting"),
    live: merged("live"),
  }).toEqual({
    unanswered: STOP_WORDS.slice(0, 3),
    final: STOP_WORDS.slice(0, 3),
    waiting: [...STOP_WORDS],
    live: [...STOP_WORDS],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     waits: life.yours →     waits: false
it("MN471: A Board row has a phase mark and says a failure in red with its reason; it ends in whom it waits on, the needs-you dot for the reader or a colleague's face named in their words, then where its work stands quietly, never the act it needs; breaks: a row's end reads as a press, or a row blocked on a colleague reads like work under way", () => {
  const mine = { ...put, putBy: "u-mara" };
  const rows = lifeRows(
    [
      task({ id: "a", state: "waiting", mate: sol, detail: "Paid at checkout?", source: mine }),
      task({ id: "b", state: "waiting", mate: sol, detail: "Paid at checkout?", source: put }),
      task({ id: "f", state: "failed", mate: sol, detail: "No catalogue file." }),
      task({ id: "w", state: "working", mate: sol, spentUsd: null }),
    ],
    undefined,
    [{ appId: "shop", appName: "Shop", taskId: "a", title: "Payment", at: NOW_ISO }],
  );
  const look = (id: string) => {
    const row = rows.find((each) => each.id === id);
    if (row === undefined) return null;
    const { word, waits, said, reason } = rowLook({
      item: { kind: "task", life: lifeOf(row), press: { kind: "idle" } },
      age: "4m",
    });
    return { word, waits, said, reason };
  };
  expect({
    asksYou: look("a"),
    asksRhea: look("b"),
    failed: look("f")?.word,
    reason: look("f")?.reason,
    working: look("w"),
  }).toEqual({
    asksYou: {
      word: null,
      waits: { kind: "you" },
      reason: null,
      said: `${STOP_WORDS[0]} · ${NEEDS_YOU_WORD} · Sol asks: Paid at checkout? · 4m`,
    },
    asksRhea: {
      word: null,
      waits: { kind: "person", userId: "u-rhea", name: "Rhea", said: "Waits on Rhea" },
      reason: null,
      said: `${STOP_WORDS[0]} · Waits on Rhea · Sol asks: Paid at checkout? · 4m`,
    },
    failed: { text: "Failed", tone: "failed" },
    reason: "No catalogue file.",
    working: {
      word: null,
      waits: null,
      reason: null,
      said: `${STOP_WORDS[0]} · Sol is at work · 4m`,
    },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | asks: waits ? "you" : null, → asks: waits && status !== "waiting" ? "you" : null,
it("MN365: A task waits on the reader, in the attention's ink and words, only where it asks them: its Mate's question to the person who put it, their crew's question to its taker, the need they put that broke; the same wait on someone else says whom, quietly; breaks: a reader is called to answer a colleague's question, or misses their own", () => {
  const mine = { ...put, putBy: "u-mara" };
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
    [{ appId: "shop", appName: "Shop", taskId: "a", title: "Payment", at: NOW_ISO }],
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
    asksYou: [true, "warning", NEEDS_YOU_WORD],
    asksRhea: [false, "neutral", "Waits on Rhea"],
    yourNeed: [true, "warning", NEEDS_YOU_WORD],
    yourCrew: [true, "warning", NEEDS_YOU_WORD],
    ivosCrew: [false, "neutral", "Waits on Ivo"],
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |       const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood === "working"; →       const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood !== "idle";
it("MN366: A task says its Mate is at work, its stop breathing, only while that is known: a person's Mate while the reader's menu draws it working, a pool Mate while the Board says it works; a person's Mate at rest, or one the menu does not list, says only who has it; breaks: a task reads as under way while its Mate sits idle, or a Mate nobody can see is guessed busy", () => {
  const [ivos] = lifeRows([taken]);
  const [pool] = lifeRows([task({ id: "w", state: "working", mate: sol })]);
  const said = (row: typeof ivos, mood: "working" | "needs" | "idle" | null) => {
    if (row === undefined) return null;
    const life = lifeOf(row, mood);
    return [life.words, life.pulse];
  };
  expect({
    working: said(ivos, "working"),
    resting: said(ivos, "idle"),
    unlisted: said(ivos, null),
    pool: said(pool, null),
  }).toEqual({
    working: ["Fern is at work", true],
    resting: ["With Ivo’s Fern", false],
    unlisted: ["With Ivo’s Fern", false],
    pool: ["Sol is at work", true],
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |     crew: crew === null ? null : crewPiecesCounted(crew.done, crew.total), →     crew: crew === null ? null : { done: crew.done, total: crew.total },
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   if (budget == null || budget <= 0) return { figures: spent, share: undefined }; →   if (budget == null) return { figures: spent, share: undefined };
it("MN474: The head of the Board says the month's spend against the budget with the share of it spent, and the figure alone where no budget is set; breaks: the meter fills against a budget of nothing, or a set budget goes unnamed", () => {
  for (const [spentThisMonthUsd, monthlyBudgetUsd, figures, share] of [
    [12.5, 50, "$12.50 / $50", 0.25],
    [75, 50, "$75.00 / $50", 1.5],
    [1.25, 2.5, "$1.25 / $2.50", 0.5],
    [0.4, null, "$0.40", undefined],
    [0.4, 0, "$0.40", undefined],
  ] as const) {
    expect(spendMeter({ spentThisMonthUsd, monthlyBudgetUsd }), figures).toEqual({
      figures,
      share,
    });
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | row.status === "failed" && row.need === "retry" → row.status === "failed"
it("MN499: A failed task that made no change offers its putter Let its Mate try again in its row while HQ asks them to retry it, and the press is gone while their retry is under way or HQ keeps it pending; breaks: a failed standalone task reads Failed with no way to try again, or a retry already asked offers the press a second time", () => {
  const offer = {
    takeInto: [],
    release: false,
    done: false,
    stop: false,
    dropNeed: false,
    words: "none" as const,
  };
  const failed = task({ id: "404", state: "failed", mate: sol, endedAt: NOW_ISO });
  const primary = (asks: BoardContext["asks"], press: RowPress) => {
    const { lanes } = boardOf([failed], NOW, { appId: "shop", asks });
    const row = Object.values(lanes)
      .flat()
      .find((each) => each.id === failed.id);
    if (row === undefined) throw new Error("Missing failed task");
    return taskVerbs({ row, offer, press }).primary;
  };
  const asked = new Map([["t:404", { kind: "retry" as const, since: NOW_ISO }]]);
  expect({
    asked: primary(asked, { kind: "idle" }),
    retrying: primary(asked, { kind: "working", words: "Asking it to try again…" }),
    pending: primary(new Map(), { kind: "idle" }),
  }).toEqual({ asked: "retry", retrying: null, pending: null });
});

// witness: apps/web/src/components/zerops/projectAutomation/boardHead.logic.ts | current === undefined → true
it("MN502: The Board mounts the project's pill standing on the Board: with the project's current Mate where there is one, so its Mate part goes back to that Mate's conversation in one press, and without a Mate part where there is none; breaks: the Board has no way back to the Mate the person opened last, or lights the Mate instead of the Board", () => {
  const skye = { environmentId: "env-skye", mate: { name: "Skye", projectId: "p-skye" } };
  expect(boardHead(skye).bar).toEqual({ kind: "mate", here: "board", mate: skye });
  expect(boardHead(undefined).bar).toEqual({ kind: "project", here: "board" });
});

// witness: apps/web/src/components/zerops/system/Crumbs.logic.ts | : [overview, { label: here, to: undefined }]; → : [{ ...overview, to: undefined }];
it("MN503: The Board's trail is Overview, which opens, then Board, and names no project: the pill's project part is its way up; breaks: the Board offers the way to its project twice, or its trail ends at Overview", () => {
  expect(pageTrail(boardHead(undefined).trail)).toEqual([
    { label: "Overview", to: { kind: "overview" } },
    { label: "Board", to: undefined },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/takeMenu.logic.ts |   crew.current && crew.line.kind === "give" && crew.line.off === null; →   crew.current && crew.line.kind === "give";
it("MN505: A Backlog task's Take lists under each of the reader's Mates only its crews that can be given a task now, is a plain press only for one Mate with none, and every crew it lists starts with the values its menu says, the crew that ran last's; breaks: Take offers a crew with no lead or at work, hides a free one, or a crew starts with values the menu did not say", () => {
  const crew = (
    crewId: string,
    line: TakeCrew["line"],
    more: {
      readonly ranAt?: string | null;
      readonly current?: boolean;
      readonly budget?: number;
    } = {},
  ): TakeCrew => ({
    crewId,
    name: `${crewId} crew`,
    line,
    current: more.current ?? true,
    values: { budgetUsd: more.budget ?? 5, timeLimitHours: 4, asksFirst: true },
    ranAt: more.ranAt ?? null,
    showsMoney: true,
    showsPlan: false,
  });
  const free = { kind: "give", off: null, need: null } as const;
  const crews: Record<string, ReadonlyArray<TakeCrew>> = {
    lark: [
      crew("free", free, { ranAt: "2026-11-27T09:00:00Z", budget: 10 }),
      crew("latest", free, { ranAt: "2026-11-27T11:00:00Z", budget: 20 }),
      crew("lead-less", { kind: "give", off: "no-lead", need: null }),
      crew("working", { kind: "work" }, { ranAt: "2026-11-27T11:30:00Z" }),
      crew("up-next", { kind: "up-next", task: "Gift wrap", need: null }),
      crew("setting-up", { kind: "setup", need: null }),
      crew("broken", { kind: "setup-failed", handle: "theo", need: null }),
      crew("stale", free, { current: false }),
    ],
    quill: [crew("busy", { kind: "work" })],
  };
  const menuOf = (takeInto: ReadonlyArray<string>) => {
    const menu = takeMenu({
      takeInto,
      mateName: (projectId) => projectId,
      crewsOf: (projectId) => crews[projectId],
    });
    return menu.kind === "press"
      ? { press: menu.mate.projectId }
      : {
          mates: menu.mates.map((mate) => [
            mate.projectId,
            mate.crews.map((each) => [each.crewId, each.start.budgetUsd]),
          ]),
          budget: menu.mayUse?.values.budgetUsd ?? null,
        };
  };
  expect({
    quill: menuOf(["quill"]),
    moss: menuOf(["moss"]),
    lark: menuOf(["lark"]),
    both: menuOf(["quill", "moss"]),
  }).toEqual({
    quill: { press: "quill" },
    moss: { press: "moss" },
    lark: {
      mates: [
        [
          "lark",
          [
            ["free", 20],
            ["latest", 20],
          ],
        ],
      ],
      budget: 20,
    },
    both: {
      mates: [
        ["quill", []],
        ["moss", []],
      ],
      budget: null,
    },
  });
});
