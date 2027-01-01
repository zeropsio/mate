import {
  LANE_WORDS,
  NEEDS_YOU_WORD,
  STOP_WORDS,
  WORK_CARD_WORDS,
  WORK_PHASE_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { APPROVAL_WORDS } from "@t3tools/client-runtime/zerops/work/taskStanding";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { HqAppTask } from "@t3tools/shared/hqIntake";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  activeTask,
  boardLanes,
  boardOf,
  type BoardContext,
  LANES,
  mainHistoryLinks,
  rowLead,
  rowLook,
  sheetPress,
  wordsEdit,
  taskConversationRoute,
  taskRowPress,
  taskSheetChange,
  taskVerbs,
} from "./projectAutomation/taskBoard.logic.ts";
import { poolMateMark, type RowPress } from "./projectAutomation/projectAutomation.logic.ts";
import { takeMenu } from "./projectAutomation/takeMenu.logic.ts";
import type { TakeCrew } from "../../zerops/crew/useBoardCrewGive.ts";
import { ASK_CHANGED_WORDS } from "@t3tools/client-runtime/zerops/hq";
import { sheetFacts, taskAsker, taskLife, taskSheetPath } from "./board/taskLife.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import type { MateBoardPut } from "@t3tools/client-runtime/data/projections/work";
import { boardAskState, taskBeside } from "./board/boardAsk.logic.ts";
import { mateSpent } from "./project/projectPage.logic.ts";
import { usageMateTasks } from "../usage/usageAutomated.logic.ts";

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
  ...hqFiled(
    patch.id,
    patch.title ?? `Task ${patch.id}`,
    patch.state,
    patch.change ?? null,
    patch.work,
  ),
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
/** A merged task as HQ files it once its Work says its change runs in production. */
const inProduction = (merged: HqAppTask): HqAppTask => ({
  ...merged,
  work: { ...merged.work, state: "live" },
  lane: "live",
});
const linked = task({
  id: "2",
  state: "review",
  source: { ...put, mateProjectId: "p-fern", conversationId: "c-fern" },
  taker: ivo,
  takenAt: "2026-11-26T12:00:00Z",
  change: { repo: "shop", number: 7 },
});

const HELPER = {
  takeInto: [],
  release: false,
  done: false,
  stop: false,
  dropNeed: false,
  words: "none" as const,
  putBack: false,
};
const pool = { kind: "pool" as const, mateProjectId: "p-sol" };
const hook = {
  kind: "webhook" as const,
  name: "Shop alerts",
  title: "Checkout is slow",
  url: null,
  author: null,
};
/** What the Board offers a reader HQ asks nothing of, on a task a webhook or a schedule made. */
const helped = (record: HqAppTask, puts: boolean, facts: BoardContext = {}) => {
  const { lanes } = boardOf([record], NOW, { appId: "a-shop", puts, ...facts });
  const row = Object.values(lanes).flat()[0];
  if (row === undefined) throw new Error("Missing task");
  const life = taskLife({ proposal: null, row, holder: "Sol", mood: null });
  return {
    primary: taskVerbs({ row, offer: HELPER, press: { kind: "idle" } }).primary,
    answer: row.answer ?? null,
    row: life.standing ?? life.reason,
  };
};

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | (may && !later && → (false && !later &&
it("MN-SOURCEHELP: Whoever may put a task on the application answers a webhook's or a schedule's question, and tries its failed task again, though HQ asks somebody else; one who may not sees whom it is asked of and no press; breaks: a developer who knows the answer has no button for it", () => {
  const asks = task({
    id: "h1",
    state: "waiting",
    source: hook,
    taker: pool,
    detail: "Which shop?",
    response: { kind: "answer", askedOf: "owners-admins", since: NOW_ISO },
  });
  const failed = task({
    id: "h2",
    state: "failed",
    source: hook,
    taker: pool,
    detail: "The key was refused",
    endedAt: NOW_ISO,
    response: { kind: "retry", askedOf: "schedule-maker", maker: "u-nina", since: NOW_ISO },
  });
  const ownersLine = "Waits for an Owner or Admin.";
  expect({
    helper: helped(asks, true),
    reader: helped(asks, false),
    retry: helped(failed, true),
    retryReader: helped(failed, false, { personName: () => "Nina" }),
    retryNameless: helped(failed, false).row,
  }).toEqual({
    helper: {
      primary: "answer",
      answer: { appId: "a-shop", taskId: "h1", at: NOW_ISO },
      row: ownersLine,
    },
    reader: { primary: null, answer: null, row: ownersLine },
    retry: {
      primary: "retry",
      answer: null,
      row: "The key was refused",
    },
    retryReader: {
      primary: null,
      answer: null,
      row: "The key was refused. Nina, who made this schedule, can try again.",
    },
    retryNameless: "The key was refused. Whoever made this schedule can try again.",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | status === "failed" && (task.repair === "key" || task.repair === "limit") → false
it("MN-REPAIR: A failed task whose key was refused or whose limit is spent leads an Owner or Admin to Settings, and tells everybody else who repairs it, with no Try again until it can succeed; breaks: Try again is pressed and the task fails on the same key", () => {
  const failed = (repair?: "key" | "limit", response = true) =>
    task({
      id: "r",
      state: "failed",
      source: hook,
      taker: pool,
      detail: "The key was refused",
      endedAt: NOW_ISO,
      ...(response
        ? { response: { kind: "retry", askedOf: "owners-admins", since: NOW_ISO } as const }
        : {}),
      ...(repair === undefined ? {} : { repair }),
    });
  const seen = (record: HqAppTask, repairs: boolean) => {
    const { primary, row } = helped(record, true, { repairs });
    return [primary, row];
  };
  expect({
    key: seen(failed("key"), true),
    limit: seen(failed("limit"), true),
    others: seen(failed("key"), false),
    othersLimit: seen(failed("limit", false), false),
    repaired: seen(failed(), false),
  }).toEqual({
    key: ["repair", "The key was refused"],
    limit: ["repair", "The key was refused"],
    others: [
      null,
      "The key was refused. An Owner or Admin replaces the key in Settings › Automation.",
    ],
    othersLimit: [
      null,
      "The key was refused. An Owner or Admin raises the limit in Settings › Automation.",
    ],
    repaired: ["retry", "The key was refused"],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const asked = mine ? undefined : askedWords(response, may, context); → const asked = askedWords(response, may, context);
it("MN-SOURCEASKED: A schedule's open question names who made the schedule to everybody but that person, and nobody by name where the name is not known; breaks: the maker reads that the task waits for somebody, or a colleague cannot tell whom to ask", () => {
  const asks = task({
    id: "q",
    state: "waiting",
    source: hook,
    taker: pool,
    detail: "Which shop?",
    response: { kind: "answer", askedOf: "schedule-maker", maker: "u-nina", since: NOW_ISO },
  });
  const names = { personName: (id: string) => (id === "u-nina" ? "Nina" : undefined) };
  expect({
    colleague: helped(asks, true, { ...names, viewerId: "u-mara" }).row,
    nameless: helped(asks, true, { viewerId: "u-mara" }).row,
    maker: helped(asks, true, { ...names, viewerId: "u-nina" }).row,
  }).toEqual({
    colleague: "Waits for Nina, who made this schedule.",
    nameless: "Waits for whoever made this schedule.",
    maker: null,
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const later = asksMe?.basis !== undefined && asksMe.basis !== task.basis; → const later = asksMe?.basis !== undefined && task.basis === undefined;
it("MN-QUESTIONSHOWN: An answer names the question its field stands under, whichever of the Board and what waits on the reader is read first; breaks: an answer to the question shown is taken for the next one", () => {
  const asking = task({
    id: "q2",
    state: "waiting",
    source: put,
    taker: pool,
    detail: "Which shop?",
    basis: "b-first",
  });
  const wait = (basis: string) => ({
    answers: new Map([["q2", { appId: "a-shop", taskId: "q2", at: NOW_ISO, basis }]]),
  });
  const { basis: _answered, ...answered } = asking;
  expect({
    asking: helped(asking, true, wait("b-first")).answer?.basis,
    // What is typed is kept by the later question's time: words for this one would go out as its answer.
    next: helped(asking, true, wait("b-next")).answer,
    // HQ marks a question until its first answer: the next one's words are still to be read.
    answered: helped(answered, true, wait("b-next")).answer,
  }).toEqual({ asking: "b-first", next: null, answered: null });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (who === undefined || response === undefined) return undefined; → if (who === undefined || response === undefined) return "Waits for an Owner or Admin.";
it("MN-SOURCEOTHER: A task HQ says no response of keeps the controls it had, from a chat, from a webhook of an older HQ, or whose response is asked of nobody it names; breaks: a colleague's own question is answered over their head, or a removed maker's task says it asks somebody", () => {
  const asking = { id: "o", state: "waiting" as const, taker: pool, detail: "Which shop?" };
  const none = { primary: null, answer: null, row: null };
  expect({
    chat: helped(task({ ...asking, source: put }), true),
    olderHook: helped(task({ ...asking, source: hook }), true),
    ofNobody: helped(
      task({ ...asking, source: hook, response: { kind: "answer", since: NOW_ISO } }),
      false,
    ),
  }).toEqual({ chat: none, olderHook: none, ofNobody: none });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | offer.done && row.answered → offer.done
it("MN389: A taken task promotes Mark done in its detail once HQ asks its taker for it, its Mate having replied, led by the way to that reply in its chat. While HQ asks nothing of it, Mark done stays among the taker's other choices; breaks: a task its Mate is still working on offers Mark done as the reader's next move, or one its Mate answered offers Mark done with no way to what it said", () => {
  const offer = {
    takeInto: [],
    release: true,
    done: true,
    stop: false,
    dropNeed: false,
    words: "none" as const,
    putBack: false,
  };
  const press = (record: HqAppTask, asked: boolean) => {
    const work = asked
      ? { ...record.work, ask: { kind: "mark-done" as const, since: NOW_ISO } }
      : record.work;
    const board = boardOf([{ ...record, work }], NOW, {
      viewerId: ivo.userId,
      working: () => !asked,
    });
    const [row] = board.lanes.progress;
    if (row === undefined) throw new Error("Missing taken task");
    const { primary, done, reply } = taskVerbs({ row, offer, press: { kind: "idle" } });
    return { primary, done, reply };
  };
  // HQ links Ivo's task to his Fern, where its conversation opens.
  const reached = { ...taken, link: `${DEFAULT_HOSTED_APP_URL}/mate/p-fern` };
  expect({ asked: press(reached, true), notAsked: press(reached, false) }).toEqual({
    asked: { primary: "done", done: false, reply: true },
    notAsked: { primary: null, done: true, reply: false },
  });
});

// witness: apps/web/src/zerops/taskStatus.ts |   return workReference(task.work.key).change; →   return (task as HqAppTask).change?.number ?? null;
it("MN500: A task its taker still holds whose every Draft closed unmerged is its own work again, as HQ's verdict names it: its row names no Draft, its own sheet opens and Mark done is its taker's next move, while a task whose Draft is open keeps that Draft's sheet; breaks: a task whose Draft was dropped stands In progress forever behind a dropped Draft's sheet that offers no press", () => {
  const offer = {
    takeInto: [],
    release: true,
    done: true,
    stop: true,
    dropNeed: false,
    words: "none" as const,
    putBack: false,
  };
  // Ivo's Fern opened Draft #7 for the task, then dropped it: HQ still lists the Draft.
  const withDraft = { ...taken, change: { repo: "shop", number: 7 } };
  // HQ asks the taker to mark the task done once its Mate replied, its Draft dropped: its own Work.
  const read = (key: string) => {
    const ask = key === "t:1" ? { kind: "mark-done" as const, since: NOW_ISO } : null;
    const record = {
      ...withDraft,
      work: { key, title: "Work title", state: "making" as const, stands: null, ask },
    };
    const board = boardOf([record], NOW, { viewerId: ivo.userId, working: () => false });
    const [row] = board.lanes.progress;
    if (row === undefined) throw new Error("Missing taken task");
    return {
      said: row.change?.said ?? null,
      sheet: taskSheetChange(row) ?? null,
      primary: taskVerbs({ row, offer, press: { kind: "idle" } }).primary,
    };
  };
  expect({ dropped: read("t:1"), open: read("c:7") }).toEqual({
    dropped: { said: null, sheet: null, primary: "done" },
    open: { said: "#7", sheet: { number: 7 }, primary: null },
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
  // Its linked change's Work, as HQ's verdict on the task's own record says it.
  const draft = {
    ...linked,
    work: { ...shopWork, key: "c:7", state: "making" as const },
    lane: "making" as const,
  };
  const accepted = {
    ...draft,
    work: { ...draft.work, state: "checked" as const },
    lane: "checked" as const,
  };
  const before = boardOf([taken, draft], NOW, context);
  const { lanes } = boardOf([taken, accepted], NOW, context);
  expect(before.lanes.review).toEqual([]);
  expect(before.lanes.progress.find((row) => row.id === linked.id)?.linkedStanding).toBe("making");
  expect(boardOf([linked], NOW, context).lanes.review).toEqual([]);
  const shown = (rows: typeof lanes.progress) =>
    rows.map((row) => ({
      id: row.id,
      taker: row.holder?.name,
      who: row.who,
      cost: row.cost,
      origin: row.origin.words,
      back: row.origin.conversation,
    }));
  expect(shown(lanes.progress)).toEqual([
    {
      id: "1",
      taker: "Ivo",
      who: "2h",
      cost: "",
      origin: "Put on board by Rhea",
      back: { mateProjectId: "p-moss", conversationId: "c-moss" },
    },
  ]);
  expect(shown(lanes.review)).toEqual([
    {
      id: "2",
      taker: "Ivo",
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
      row.asks === null ? [] : [[row.id, row.asks, row.broken.map((need) => need.taskId)]],
    ),
    held: lanes.queued.find((row) => row.id === "b")?.needs.map((need) => need.title),
    waiters: lanes.progress.map((row) => [row.id, row.waiters.map((waiter) => waiter.taskId)]),
  }).toEqual({
    queued: ["d", "b", "c"],
    waiting: [["c", "you", ["s"]]],
    held: ["Model cards"],
    waiters: [["a", ["b", "c"]]],
  });
});

const sol = { projectId: "p-sol", name: "Sol" };
/** HQ's Work verdict on shop #4, as its task's own record carries it. */
const shopWork = {
  key: "c:4",
  title: "Work title",
  state: "checked" as const,
  stands: { stage: false, release: null, reason: null, liveIn: null, since: null },
};

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   { id: "queued", name: LANE_WORDS[0] }, →   { id: "review", name: LANE_WORDS[0] },
it("MN146: The Board draws Backlog, Drafts, Pull requests, main, Production, Done and Stopped in that order. Each piece of work stands in its own phase or outcome lane", () => {
  expect(LANES.map((lane) => lane.id)).toEqual([
    "queued",
    "progress",
    "review",
    "merged",
    "live",
    "done",
    "stopped",
  ]);
  expect(LANES.map((lane) => lane.name)).toEqual([...LANE_WORDS, "Done", "Stopped"]);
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
          title: "Work title",
          state: "making",
          stands: null,
          ask: { kind: "answer", since: NOW_ISO },
        },
      }),
      task({
        id: "rev",
        state: "review",
        mate: sol,
        change: { repo: "shop", number: 4 },
        work: shopWork,
      }),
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
        work: { key: "t:next", title: "Work title", state: "notStarted", stands: null },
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
        history: [
          {
            kind: "taken",
            at: "2026-11-26T12:00:00.000Z",
            by: ivo.userId,
            mateProjectId: ivo.mateProjectId,
          },
        ],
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | author === null || author === context.viewerName → true
it("MN-MESSAGE-REFUSED: A task's sheet says by name that its Mate could not take the latest message and shows its words, beside what the Mate did and never in its place; a colleague reads whose message it was; breaks: a person waits for an answer to words the Mate never read, or reads somebody else's words as their own", () => {
  const of = (viewerId: string, more: Partial<HqAppTask>) =>
    boardOf(
      [task({ id: "1", state: "done", mate: sol, source: put, result: "It works.", ...more })],
      NOW,
      {
        appId: "shop",
        viewerName: viewerId === "u-rhea" ? "Rhea" : "Mara",
      },
    ).lanes.done[0];
  const heard = Schema.Struct({
    messageRefusal: HqAppTask.fields.messageRefusal,
    refusedMessage: HqAppTask.fields.refusedMessage,
  });
  const messageRefusal = "Sol couldn't take your message.";
  const refused = { messageRefusal, refusedMessage: { text: "Use the blue one.", author: "Rhea" } };
  const [author, colleague, silent] = [
    of("u-rhea", refused),
    // HQ says the words to whom it shows them, and whose message it was to everyone else.
    of(
      "u-mara",
      Schema.decodeUnknownSync(heard)({ messageRefusal, refusedMessage: { author: "Rhea" } }),
    ),
    of("u-rhea", {}),
  ];
  expect([author?.result, author?.refused, colleague?.refused, silent?.refused]).toEqual([
    "It works.",
    { words: "Sol couldn't take your message.", text: "Use the blue one." },
    { words: "Sol couldn't take Rhea's message.", text: null },
    undefined,
  ]);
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     } else if (event.kind === "released") →     } else if (event.kind === "ready")
it("MN-RETAKEN: A task's history says every take, by who into which Mate, and every put back on the Board, by who, in order; breaks: a task taken into one Mate, put back and taken into another reads as if only its last taker ever had it", () => {
  const { lanes } = boardOf(
    [
      task({
        id: "1",
        state: "taken",
        source: put,
        createdAt: "2026-11-27T09:00:00Z",
        taker: { kind: "person", userId: "u-rhea", mateProjectId: "p-wren" },
        takenAt: "2026-11-27T11:00:00Z",
        history: [
          { kind: "taken", at: "2026-11-27T09:10:00.000Z", by: "u-ivo", mateProjectId: "p-fern" },
          { kind: "released", at: "2026-11-27T10:00:00.000Z", by: "u-ivo" },
          { kind: "taken", at: "2026-11-27T11:00:00.000Z", by: "u-rhea", mateProjectId: "p-wren" },
        ],
      }),
    ],
    NOW,
    {
      appId: "shop",
      viewerId: "u-rhea",
      personName: (userId) => (userId === "u-ivo" ? "Ivo" : undefined),
      mateName: (projectId) => ({ "p-fern": "Fern", "p-wren": "Wren" })[projectId],
    },
  );
  expect(lanes.progress[0]?.history.map((event) => event.words)).toEqual([
    "Put on board by you",
    "Taken by Ivo into Fern",
    "Put back by Ivo",
    "Taken by you into Wren",
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |         event.by === undefined →         event.by === null
it("MN-MATELEFT: A task HQ put back as its Mate left the application, removed, moved or detached, or lost its store, says so and that it is open again, naming nobody; breaks: its history ends at the take, or says someone put it back", () => {
  const { lanes } = boardOf(
    [
      task({
        id: "1",
        state: "queued",
        source: put,
        createdAt: "2026-11-27T09:00:00Z",
        history: [
          { kind: "taken", at: "2026-11-27T09:10:00.000Z", by: "u-rhea", mateProjectId: "p-fern" },
          { kind: "released", at: "2026-11-27T10:00:00.000Z" },
        ],
      }),
    ],
    NOW,
    { appId: "shop", viewerId: "u-rhea" },
  );
  expect(lanes.queued[0]?.history.map((event) => event.words)).toEqual([
    "Put on board by you",
    "Taken by you",
    "Its Mate left this project or lost its data, the task is open again",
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

// witness: apps/web/src/components/zerops/projectAutomation/projectAutomation.logic.ts |   if (input.working || (input.task !== null && input.task.done !== true)) return "working"; →   if (input.working) return "working";
it("MN567: A face in the Board's head shows its automated Mate free to take the next task only when it is: one at work, on a task, or asking never reads free; breaks: the Board says a Mate is free while HQ will hand it nothing, so a queued task looks stuck for no reason", () => {
  const cases = [
    { working: false, task: null, mark: "idle" },
    { working: false, task: { done: true as const }, mark: "idle" },
    { working: false, task: {}, mark: "working" },
    { working: true, task: null, mark: "working" },
    { working: false, task: { waiting: true }, mark: "needs" },
  ] as const;
  for (const { mark, ...input } of cases) {
    expect(poolMateMark(input), JSON.stringify(input)).toBe(mark);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const change = taskWorkChange(task); → const change = task.pullRequest === null ? taskWorkChange(task) : null;
it("MN489: A task's sheet says under its stops, in words, who holds it, opening its conversation, its change in Mate by the number its card tags, that change's pull request on GitHub as a link out, and where it came from only where that was outside the team, the person who put it named in its title row instead; a task that has only a pull request is linked by that alone; breaks: a task GitHub mirrors names its pull request in place of its change in Mate, its sheet is not its change's, or who put it is read only in its folded History", () => {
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
  const prOnly = task({
    ...mirrored,
    id: "p",
    pullRequest: { ...pr, number: 12 },
    change: null,
    work: { ...mirrored.work, key: "t:p" },
  });
  const queued = task({ id: "q", state: "queued", source });
  // An issue a GitHub source sent: where it came from is a link out, said in its head.
  const issue = task({
    id: "i",
    state: "queued",
    label: "Issue #31",
    url: "https://github.com/acme/shop/issues/31",
  });
  const board = boardOf([mirrored, prOnly, queued, issue], NOW, {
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
      put: said.put?.words ?? null,
      asker: taskAsker(row.origin)?.words ?? null,
    };
  };
  expect({
    mirrored: facts("m"),
    prOnly: facts("p"),
    queued: facts("q"),
    issue: facts("i"),
  }).toEqual({
    mirrored: {
      work: { number: 20, appId: "a-shop" },
      holder: { kind: "mate", words: "Sol", who: "Sol", opens: "/mate/p-sol" },
      change: "#20",
      pullRequest: pr.url,
      put: null,
      asker: "Rhea",
    },
    prOnly: {
      work: null,
      holder: { kind: "mate", words: "Sol", who: "Sol", opens: "/mate/p-sol" },
      change: null,
      pullRequest: pr.url,
      put: null,
      asker: "Rhea",
    },
    queued: {
      work: null,
      holder: null,
      change: null,
      pullRequest: null,
      put: null,
      asker: "Rhea",
    },
    issue: {
      work: null,
      holder: null,
      change: null,
      pullRequest: null,
      put: "Issue #31",
      asker: null,
    },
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
  const line = (holder: string, who: string) => ({
    holder: { kind: "mate", words: holder, who, opens: null },
    change: "#20",
    pullRequest: { label: "PR #386", href: pr.url },
    put: null,
  });
  expect({ reader: facts("you"), colleague: facts("Rhea"), unnamed: facts(null) }).toEqual({
    reader: line("Your Lark", "Lark"),
    colleague: line("Rhea’s Lark", "Lark"),
    unnamed: line("Lark", "Lark"),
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

// witness: packages/shared/src/hqIntake.ts |   (task.startedAt === null || saysNotBegun(task.stands)); →   true;
it("MN160: A task a person took while their Mate was on another stands queued behind it in the Board's Drafts until HQ says its brief reached that Mate; breaks: the row says its Mate works on a task whose brief still waits", () => {
  // Ivo took task 1 into his Fern's main conversation; its brief waits behind Fern's turn.
  const started = (startedAt: string | null) => ({ ...taken, startedAt });
  const onBoard = (startedAt: string | null) =>
    boardOf([started(startedAt)], NOW, {}).lanes.progress.map((row) => ({
      lane: row.lane,
      briefQueued: row.briefQueued,
    }));
  expect({
    waiting: onBoard(null),
    reached: onBoard("2026-11-27T10:01:00Z"),
  }).toEqual({
    waiting: [{ lane: "progress", briefQueued: true }],
    reached: [{ lane: "progress", briefQueued: false }],
  });
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts | if (row.stands !== undefined) → if (row.stands !== undefined && !row.briefQueued)
it("MN-NOTBEGUN: A taken task its Mate could not begin says HQ's reason, never Up next, in its row on the Board and in its sheet, also where the menu draws that Mate free or at work; one that waits for its Mate's update says so quietly, and a crew's words stand before HQ's; breaks: a task stands Up next, or With its Mate, for days and nobody is told why it will not start", () => {
  const says = { word: "not-begun", moving: false, since: null, seen: null };
  const line = "The Mate could not begin it. Sign in again.";
  const failed = { ...says, label: "Not begun", line, tone: "danger" as const };
  const unknown = {
    ...says,
    label: "Not begun",
    line: "The Mate has it and has not begun. Tell it in the chat, or put it back.",
    tone: "warning" as const,
  };
  const update = {
    ...says,
    word: "mate-old",
    label: "Waits for an update",
    line: "The Mate gets it after its update.",
    tone: "neutral" as const,
    moving: true,
  };
  const queued = {
    ...update,
    word: "up-next",
    label: "Up next",
    line: "The Mate starts it after what it is on.",
  };
  const unheard = {
    ...queued,
    word: "not-heard",
    line: "The Mate has not picked it up yet. It is told again by itself.",
  };
  const shown = (
    record: HqAppTask,
    working: boolean,
    crewOn: Parameters<typeof taskLife>[0]["crewOn"] = null,
  ) => {
    const [row] = boardOf([record], NOW, { working: () => working }).lanes.progress;
    if (row === undefined) throw new Error("Missing the taken task");
    const life = taskLife({
      proposal: null,
      row,
      holder: "The Mate",
      mood: working ? "working" : "idle",
      crewOn,
    });
    const look = rowLook({ item: { kind: "task", life, press: { kind: "idle" } }, age: "" });
    return {
      atWork: row.atWork,
      row: [look.word, look.reason],
      sheet: [life.words, life.reason],
    };
  };
  const waits = { ...taken, startedAt: null };
  const said = {
    atWork: false,
    row: [{ text: "Not begun", tone: "failed" }, line],
    sheet: ["Not begun", line],
  };
  const quiet = (words: string) => ({ text: words, tone: "quiet" });
  const upNext = (reason: string | null) => ({
    atWork: false,
    row: [quiet("Up next"), null],
    sheet: ["Up next", reason],
  });
  expect({
    free: shown({ ...waits, stands: failed }, false),
    busy: shown({ ...waits, stands: failed }, true),
    // An older Mate's task reads as started from its take.
    startedAtTake: shown({ ...taken, stands: failed }, true),
    unknown: shown({ ...waits, stands: unknown }, false),
    update: shown({ ...taken, stands: update }, false),
    queued: shown({ ...waits, stands: queued }, true),
    unheard: shown({ ...waits, stands: unheard }, false),
    unsaid: shown(waits, true),
    crew: shown({ ...waits, stands: failed }, true, {
      kind: "up-next",
      crew: "Signup",
      after: null,
    }).row,
  }).toEqual({
    free: said,
    busy: said,
    startedAtTake: said,
    unknown: {
      atWork: false,
      row: [quiet("Not begun"), unknown.line],
      sheet: ["Not begun", unknown.line],
    },
    update: {
      atWork: false,
      row: [quiet("Waits for an update"), null],
      sheet: ["Waits for an update", update.line],
    },
    queued: upNext(queued.line),
    unheard: upNext(unheard.line),
    unsaid: upNext(null),
    crew: [quiet("Up next for Signup"), null],
  });
});

// witness: packages/shared/src/hqIntake.ts |   stands !== undefined && NOT_BEGUN.has(stands.word); →   stands !== undefined;
it("MN-BEGUNSTANDS: A started task HQ says another word of stays at work on the Board, with HQ's words beside it; breaks: HQ says where every task stands and each one under way is drawn as not begun", () => {
  const stands = {
    word: "with-mate",
    label: "With its Mate",
    line: "The Mate works on it.",
    tone: "neutral" as const,
    moving: true,
    since: null,
    seen: null,
  };
  const row = (record: HqAppTask) => boardOf([record], NOW, { working: () => true }).lanes.progress;
  expect(row({ ...taken, stands })).toEqual([{ ...row(taken)[0], stands }]);
  expect(row(taken)).toMatchObject([{ briefQueued: false, atWork: true }]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   merged: ["merged", "merged"], →   merged: ["done", "merged"],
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
  }).toEqual({
    merged: ["m"],
    progress: ["f", "w"],
    stopped: ["c"],
    done: [],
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | nowMs - Date.parse(endedAt ?? "") < LIVE_SHOWN_MS → Number.isFinite(Date.parse(endedAt ?? ""))
it("MN234: A task whose change runs in production stands under Live, between Merged and Done, and shows the ones that merged this week until the earlier ones are asked for; breaks: work in production reads as still waiting for a release, or a long run of live tasks buries Done", () => {
  const board = boardOf(
    [
      // HQ's Work on each says its change runs in production, but #4's.
      inProduction(mergedTask("a", 1, "2026-11-26T12:00:00Z")),
      inProduction(mergedTask("b", 2, "2026-11-22T12:00:00Z")),
      inProduction(mergedTask("c", 3, "2026-11-10T12:00:00Z")),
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
  }).toEqual({
    after: ["merged", "live", "done", "stopped"],
    merged: ["d"],
    live: ["a", "b", "c"],
    shown: 2,
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const fold = week === null ? null : Math.max(week, RECENT_SHOWN); → const fold = week === null ? null : week;
it("MN343: A Merged or Live lane that merged nothing this week still shows its latest five, the rest behind Show earlier; breaks: the Board draws a lane heading over nothing but a Show 8 earlier", () => {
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
  expect({ shown: merged?.items.length, earlier: merged?.earlier }).toEqual({
    shown: 5,
    earlier: 3,
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const fold = week === null ? null : Math.max(week, RECENT_SHOWN); → const fold = week === null ? null : RECENT_SHOWN;
it("MN491: A Done lane past its latest five shows every task of the week and offers only earlier ones behind Show earlier; breaks: this week's last two stand behind Show earlier", () => {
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
    return { shown: lane?.items.length, earlier: lane?.earlier };
  };
  const earlier = Array.from(
    { length: 8 },
    (_, index) => `2026-11-0${String(index + 1)}T12:00:00Z`,
  );
  expect([
    done(earlier),
    done([...earlier.slice(0, 6), "2026-11-26T12:00:00Z", "2026-11-27T09:00:00Z"]),
    done(earlier.slice(0, 3)),
    done([
      earlier[0] ?? "",
      ...Array.from({ length: 7 }, (_, index) => `2026-11-2${String(index + 1)}T12:00:00Z`),
    ]),
  ]).toEqual([
    { shown: 5, earlier: 3 },
    { shown: 5, earlier: 3 },
    { shown: 3, earlier: 0 },
    { shown: 7, earlier: 1 },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |   merged: ["merged", "merged"], →   merged: ["live", "merged"],
it("MN235: A merged task with unknown production standing stays under Merged. The Board says Live when HQ has production evidence", () => {
  const { lanes } = boardOf([mergedTask("m", 9, "2026-11-27T11:00:00Z")], NOW, {
    appId: "shop",
    released: () => "merged",
  });
  expect({
    merged: lanes.merged.map((row) => row.id),
  }).toEqual({
    merged: ["m"],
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
  }).toEqual({
    merged: ["a", "b"],
    elsewhere: [0, 0],
    shown: 1,
  });
});

// witness: apps/web/src/zerops/taskSession.logic.ts | const status = recorded === undefined ? undefined : releasedStatus(recorded, input.released); → const status = recorded;
it("MN236: A merged task stands the same in its conversation's chapter and on Usage as on the Board, Live or Merged, and its chapter says nothing of it until HQ answered where its change stands; breaks: a chapter says a task waits for a release that went live, or says Merged and then changes its mind", () => {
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
    return session.status;
  };
  const usage = (released: "live" | "waiting" | "merged") =>
    usageMateTasks({
      tasks: [merged],
      mateProjectId: sol.projectId,
      since: null,
      until: "2026-11-28T00:00:00Z",
      nowMs: NOW,
      facts: { released: () => released },
    })[0]?.row.status;
  expect({
    chapter: [chapter("live"), chapter("waiting"), chapter("merged"), chapter(undefined)],
    usage: [usage("live"), usage("waiting"), usage("merged")],
  }).toEqual({
    chapter: ["live", "unreleased", "merged", null],
    usage: ["live", "unreleased", "merged"],
  });
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts |   if (appId === null || taskId === null) return null; →   if (appId === null) return null;
it("MN355: A Board task a conversation names — the task its Board card put, each task of a plan it put, the task a crew run is for — opens beside the conversation by its title, and a proposal not on the Board yet has no task to open; breaks: a put task's card has no way to its task, or a proposal's title opens a task that does not exist", () => {
  // Put: HQ named the task's id, and the conversation's Mate is of the application "shop".
  expect(taskBeside("shop", "t-7")).toEqual({ groupId: "shop", taskId: "t-7" });
  // Proposed, not put yet: no id, nothing to open.
  expect(taskBeside("shop", null)).toBeNull();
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const stands = newer ? undefined : taskSays(task); → const stands = task.state === "queued" ? undefined : taskSays(task);
it("MN-QUEUE-WORD: The Board says why a task waits in line and keeps its position, target, Take and Stop", () => {
  const key = {
    word: "no-key",
    label: "Waits for a key",
    line: "An AI key is missing.",
    tone: "warning" as const,
    moving: false,
    since: null,
    seen: null,
  };
  const budget = {
    ...key,
    word: "month-spent",
    label: "Waits for budget",
    line: "This month's budget for automated work is spent.",
  };
  const busy = {
    ...key,
    word: "mate-busy",
    label: "Mate busy",
    line: "The Mate is working on another task.",
    tone: "neutral" as const,
    moving: true,
  };
  const offer = {
    takeInto: ["p-fern"],
    stop: true,
    release: false,
    done: false,
    dropNeed: false,
    words: "none" as const,
    putBack: false,
  };
  const waiting = (position: number, stands?: HqAppTask["stands"]) =>
    task({
      id: String(position),
      state: "queued",
      position,
      forMate: sol.projectId,
      ...(stands && { stands }),
    });
  const rows = lifeRows([
    waiting(3, busy),
    waiting(2, budget),
    waiting(1, key),
    waiting(4),
    waiting(5, { ...key, word: "mate-old" }),
  ]);
  const shown = rows.map((row) => {
    const life = taskLife({ proposal: null, row, holder: null, mood: null, forMate: sol.name });
    const press = { kind: "idle" } as const;
    const look = rowLook({ item: { kind: "task", life, press }, age: "" });
    expect(taskVerbs({ row, offer, press })).toMatchObject({ primary: "take", stop: true });
    expect(row.briefQueued).toBe(false);
    return [row.id, look.word?.text, look.reason, life.words, life.reason];
  });
  expect(shown).toEqual([
    ["1", key.label, key.line, "Next in line for Sol", key.line],
    ["2", budget.label, budget.line, "2nd in line for Sol", budget.line],
    ["3", busy.label, null, "3rd in line for Sol", busy.line],
    ["4", undefined, null, "4th in line for Sol", null],
    ["5", "Waits for a key", key.line, "5th in line for Sol", key.line],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts |       if (stopped) return { words: mateStoppedWords(mate), tone: "neutral", fact: null }; →       if (!stopped) return { words: mateStoppedWords(mate), tone: "neutral", fact: null };
it("MN-MATESTOPPED: A task next in line for a stopped Mate, or held by one, says that Mate is stopped in place of its place in line, Up next, at work or With it, and nothing breathes; one whose Mate runs says where it stands; breaks: a stopped Mate's task reads Next in line or With Fern for ever, as if it would move", () => {
  const [queued] = lifeRows([task({ id: "q", state: "queued", position: 1, mate: sol })]);
  const [held] = lifeRows([taken]);
  if (queued === undefined || held === undefined) throw new Error("Missing the Board's rows");
  const life = (row: typeof queued, stopped: boolean) => {
    const said = taskLife({
      proposal: null,
      row,
      holder: row.holder?.kind === "pool" ? row.holder.name : (row.holder?.mate ?? null),
      mood: "working",
      stopped,
    });
    return [said.words, said.pulse];
  };
  expect([life(queued, true), life(held, true), life(queued, false), life(held, false)]).toEqual([
    ["Sol is stopped", false],
    ["Fern is stopped", false],
    ["Next in line", false],
    ["Fern is at work", true],
  ]);
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |   if (life.stops.length === 0) return null; →   if (life.stops.length < 0) return null;
it("MN-DONE-NO-PATH: A task marked done with no change stands its outcome in its sheet with no path of stops, as its card does, while a task a Mate works on lights its path's first stop and one in Backlog leaves it unlit; breaks: the sheet says Done just now under four hollow stops that say nothing was reached", () => {
  const rows = lifeRows([
    task({ id: "q", state: "queued", position: 1, source: put }),
    task({ id: "w", state: "working", mate: sol }),
    task({ id: "done", state: "done", mate: sol, endedAt: "2026-11-27T11:00:00Z" }),
  ]);
  const sheet = (id: string) => {
    const row = rows.find((each) => each.id === id);
    if (row === undefined) throw new Error(`Missing task ${id}`);
    const life = lifeOf(row);
    return { path: taskSheetPath(life), outcome: life.outcome?.word ?? null };
  };
  expect({ queued: sheet("q"), working: sheet("w"), done: sheet("done") }).toEqual({
    queued: { path: { at: null }, outcome: null },
    working: { path: { at: 0 }, outcome: null },
    done: { path: null, outcome: "Done" },
  });
});

// witness: apps/web/src/components/zerops/board/taskLife.logic.ts |   const line = workLine(row.work, row.reach); →   const line = workLine("making", row.reach);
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
      work: shopWork,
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
  const [live] = lifeRows([inProduction(task({ id: "l", state: "merged", mate: sol }))], "live");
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | ? item.life.outcome.reason → ? null
it("MN-STOPPED-WORDS: A row under the Stopped heading never says Stopped again: a stopped task says why it stopped, who stopped it where a person did, and a dropped one says Dropped; breaks: one act reads Stopped twice and the row never says who stopped it", () => {
  const rows = lifeRows([
    task({ id: "mine", state: "stopped", mate: sol, stoppedBy: "u-mara" }),
    task({ id: "said", state: "stopped", mate: sol, detail: "The request changed." }),
    task({ id: "dropped", state: "closed", mate: sol }),
  ]);
  const stopped = LANES.find((lane) => lane.id === "stopped")?.name;
  const word = (id: string) => {
    const row = rows.find((each) => each.id === id);
    if (row === undefined) throw new Error(`Missing task ${id}`);
    return rowLook({
      item: { kind: "task", life: lifeOf(row), press: { kind: "idle" } },
      age: "3h",
      heading: stopped,
    }).word?.text;
  };
  expect({ mine: word("mine"), said: word("said"), dropped: word("dropped") }).toEqual({
    mine: "You stopped it",
    said: "The request changed",
    dropped: "Dropped",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     waits: life.waitsOn === null ? null : { kind: "person", ...life.waitsOn, said: life.words }, →     waits: null,
it("MN569: A Board row has a phase mark and says a failure in red with its reason; it ends in the colleague it waits on, their face named in their words, never the reader, whose turn the mark on its phase glyph says, then where its work stands quietly, never the act it needs; breaks: a row's end reads as a press, or a row blocked on a colleague reads like work under way", () => {
  const mine = { ...put, putBy: "u-mara" };
  const rows = lifeRows(
    [
      task({ id: "a", state: "waiting", mate: sol, detail: "Paid at checkout?", source: mine }),
      task({ id: "b", state: "waiting", mate: sol, detail: "Paid at checkout?", source: put }),
      task({ id: "f", state: "failed", mate: sol, detail: "No catalogue file." }),
      task({ id: "w", state: "working", mate: sol, spentUsd: null }),
    ],
    undefined,
    new Map([["a", { appId: "shop", taskId: "a", at: NOW_ISO }]]),
  );
  // Under way with no Draft yet, each says so, as the pill's list does.
  const NO_DRAFT_YET = { text: MATE_BAR_WORDS.noDraft, tone: "quiet" };
  const look = (id: string) => {
    const row = rows.find((each) => each.id === id);
    if (row === undefined) return null;
    const { asks, word, waits, said, reason } = rowLook({
      item: { kind: "task", life: lifeOf(row), press: { kind: "idle" } },
      age: "4m",
    });
    return { asks, word, waits, said, reason };
  };
  expect({
    asksYou: look("a"),
    asksRhea: look("b"),
    failed: look("f")?.word,
    reason: look("f")?.reason,
    working: look("w"),
  }).toEqual({
    asksYou: {
      asks: true,
      word: NO_DRAFT_YET,
      waits: null,
      reason: null,
      said: `${STOP_WORDS[0]} · ${NEEDS_YOU_WORD} · Sol asks: Paid at checkout? · 4m`,
    },
    asksRhea: {
      asks: false,
      word: NO_DRAFT_YET,
      waits: { kind: "person", userId: "u-rhea", name: "Rhea", said: "Waits on Rhea" },
      reason: null,
      said: `${STOP_WORDS[0]} · Waits on Rhea · Sol asks: Paid at checkout? · 4m`,
    },
    failed: { text: "Failed", tone: "failed" },
    reason: "No catalogue file.",
    working: {
      asks: false,
      word: NO_DRAFT_YET,
      waits: null,
      reason: null,
      said: `${STOP_WORDS[0]} · Sol is at work · 4m`,
    },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | asks: waits || answered ? "you" : null, → asks: (waits && status !== "waiting") || answered ? "you" : null,
it("MN365: A task waits on the reader, in its words while its line keeps its phase's ink, only where it asks them: its Mate's question to the person who put it, their crew's question to its taker, the need they put that broke; the same wait on someone else says whom, quietly; breaks: a reader is called to answer a colleague's question, or misses their own", () => {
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
    new Map([["a", { appId: "shop", taskId: "a", at: NOW_ISO }]]),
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
    asksYou: [true, "neutral", NEEDS_YOU_WORD],
    asksRhea: [false, "neutral", "Waits on Rhea"],
    yourNeed: [true, "neutral", NEEDS_YOU_WORD],
    yourCrew: [true, "neutral", NEEDS_YOU_WORD],
    ivosCrew: [false, "neutral", "Waits on Ivo"],
  });
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts |       const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood === "working"; →       const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood !== "idle";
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | (row.need === "retry" || → (true ||
it("MN499: A failed task that made no change offers its putter Let its Mate try again in its row while HQ asks them to retry it, and the press is gone while their retry is under way or HQ keeps it pending; breaks: a failed standalone task reads Failed with no way to try again, or a retry already asked offers the press a second time", () => {
  const offer = {
    takeInto: [],
    release: false,
    done: false,
    stop: false,
    dropNeed: false,
    words: "none" as const,
    putBack: false,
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | const approves = row.status === "approval" && row.need === "approve"; → const approves = row.status === "approval";
it("MN559: A task from outside the team held for approval stands in Backlog and, to a reader HQ asks to approve it, reads Waits on you to approve with Accept and Dismiss beside it in its panel; to anyone else it reads Waits for approval with no press; breaks: a developer is offered an Accept HQ refuses, or an Owner never sees the outsider's task waiting on them", () => {
  const offer = {
    takeInto: [],
    release: false,
    done: false,
    stop: false,
    dropNeed: false,
    words: "none" as const,
    putBack: false,
  };
  const held = task({
    id: "9",
    state: "approval",
    label: "#help on Discord",
    source: {
      kind: "discord-thread",
      server: "Shop",
      channel: "help",
      url: "https://discord.com/channels/1/2/3",
      title: "Task 9",
      author: "Wren",
    },
  });
  const seen = (asks: BoardContext["asks"]) => {
    const { lanes } = boardOf([held], NOW, { appId: "shop", asks });
    const row = lanes.queued.find((each) => each.id === held.id);
    if (row === undefined) throw new Error("Missing held task in Backlog");
    const { primary, dismiss } = taskVerbs({ row, offer, press: { kind: "idle" } });
    const life = taskLife({ proposal: null, row, holder: null, mood: null });
    // The approver judges who asked: the source's author stands in its fact.
    return {
      primary,
      dismiss,
      words: life.words,
      yours: life.yours,
      asker: life.fact?.includes("Wren"),
    };
  };
  expect({
    owner: seen(new Map([["t:9", { kind: "approve" as const, since: NOW_ISO }]])),
    developer: seen(new Map()),
  }).toEqual({
    owner: {
      primary: "approve",
      dismiss: true,
      words: APPROVAL_WORDS.yours,
      yours: true,
      asker: true,
    },
    developer: {
      primary: null,
      dismiss: false,
      words: APPROVAL_WORDS.others,
      yours: false,
      asker: true,
    },
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | input.press.kind === "asking" && !stop → input.press.kind === "asking" && stop
it("MN-STOP-OFFER: A task's sheet withdraws its open Stop confirmation when another window finishes or stops the task, or the reader loses the offer; breaks: Stop stays on a finished task and hides Put back in line on a dropped one", () => {
  const press = taskRowPress({ taskId: taken.id, asking: taken.id, action: undefined });
  const shown = (state: HqAppTask["state"], stop: boolean) => {
    const [row] = lifeRows([task({ id: taken.id, state, brief: "Check the total." })]);
    if (row === undefined) throw new Error("Missing task");
    const offer = {
      takeInto: [],
      release: false,
      done: false,
      stop,
      dropNeed: false,
      words: "none" as const,
      putBack: state === "closed",
    };
    const verbs = taskVerbs({ row, offer, press });
    return [verbs.press.kind, verbs.stop, verbs.putBack];
  };
  expect({
    open: shown("taken", true),
    lost: shown("taken", false),
    stopping: shown("stopping", true),
    finished: shown("done", false),
    dropped: shown("closed", false),
  }).toEqual({
    open: ["asking", true, false],
    lost: ["idle", false, false],
    stopping: ["idle", false, false],
    finished: ["idle", false, false],
    dropped: ["idle", false, true],
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     row.wordsMark !== openedMark → row.wordsMark === openedMark
it("MN-ASK-CHANGED: The sheet of a task that waits for approval says beside its Accept that the request changed once its words are no longer those it opened on, never over a write under way, nor where HQ marks no words or the task waits no more; breaks: an Owner accepts what was added under their eyes without a word that it is new", () => {
  const rest: RowPress = { kind: "idle" };
  const working: RowPress = { kind: "working", words: "Accepting…" };
  const waits = (wordsMark?: string) => ({ status: "approval" as const, wordsMark });
  expect([
    sheetPress(rest, waits("new"), "old"),
    sheetPress(rest, waits("old"), "old"),
    sheetPress(working, waits("new"), "old"),
    sheetPress(rest, waits("new"), undefined),
    sheetPress(rest, { status: "queued" }, "old"),
  ]).toEqual([{ kind: "refused", words: ASK_CHANGED_WORDS }, rest, working, rest, rest]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts |     ...(title === opened.title ? {} : { title }), →     title,
it("MN-EDIT-SEEN: An edit of a task sends what the person changed since its fields opened, with HQ's mark of the words they opened on, and nothing where they changed nothing; breaks: saving a new brief also writes back a title somebody rewrote meanwhile", () => {
  const opened = { title: "Fix the price", brief: "Old brief", wordsMark: "m-old" };
  const { wordsMark: _none, ...unmarked } = opened;
  expect([
    wordsEdit(opened, { title: "Fix the price", brief: " New brief " }),
    wordsEdit(opened, { title: "Fix the price ", brief: "Old brief" }),
    wordsEdit({ ...opened, brief: null }, { title: "New title", brief: "" }),
    wordsEdit(unmarked, { title: "New title", brief: "Old brief" }),
  ]).toEqual([
    { brief: "New brief", wordsMark: "m-old" },
    null,
    { title: "New title", wordsMark: "m-old" },
    { title: "New title" },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/takeMenu.logic.ts |       off: stopped ? MATE_STOP_WORDS.stopped : null, →       off: null,
it("MN-TAKESTOPPED: Take lists a stopped Mate of the reader's off, with Stopped under its name and none of its crews, and never takes a task into it with a plain press, while a running Mate beside it takes the task; breaks: a task taken into a stopped Mate waits for ever with nothing saying why", () => {
  const menuOf = (takeInto: ReadonlyArray<string>) =>
    takeMenu({
      takeInto,
      mateName: (projectId) => projectId,
      faceOf: () => undefined,
      working: () => false,
      stopped: (projectId) => projectId === "lark",
      crewsOf: () => [],
    });
  const offs = (menu: ReturnType<typeof menuOf>) =>
    menu.kind === "press"
      ? { press: menu.mate.projectId }
      : { mates: menu.mates.map(({ projectId, off }) => [projectId, off]) };
  expect([
    offs(menuOf(["lark"])),
    offs(menuOf(["quill", "lark"])),
    offs(menuOf(["quill"])),
  ]).toEqual([
    { mates: [["lark", "Stopped"]] },
    {
      mates: [
        ["quill", null],
        ["lark", "Stopped"],
      ],
    },
    { press: "quill" },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/takeMenu.logic.ts |     listed[0]?.crews?.length === 0 →     (listed[0]?.crews?.length ?? 0) === 0
it("MN-TAKEREADING: Take opens the menu until the only running Mate confirms it has no crews; breaks: an early press assigns the task before the reader can choose a crew", () => {
  const kind = (crews: ReadonlyArray<TakeCrew> | undefined) =>
    takeMenu({
      takeInto: ["only"],
      mateName: (projectId) => projectId,
      faceOf: () => undefined,
      working: () => false,
      stopped: () => false,
      crewsOf: () => crews,
    }).kind;
  expect([kind(undefined), kind([])]).toEqual(["menu", "press"]);
});

// witness: apps/web/src/components/zerops/projectAutomation/takeMenu.logic.ts |       crews: stopped ? [] : input.crewsOf(projectId), →       crews: stopped ? [] : input.crewsOf(projectId)?.filter((crew) => offOf(crew) === null),
it("MN505: A Backlog task's Take lists under each of the reader's Mates every crew it has, those that cannot be given a task now (no lead, at work, up next, setting up, unread, or a start the Mate would refuse) listed off, and is a plain press only for one Mate with no crew at all; breaks: one Mate's Take is a plain press or a menu by what its crews are doing, or offers a crew whose work would land outside main", () => {
  const crew = (
    crewId: string,
    line: TakeCrew["line"],
    more: {
      readonly current?: boolean;
      readonly held?: string;
    } = {},
  ): TakeCrew => ({
    crewId,
    name: `${crewId} crew`,
    line,
    current: more.current ?? true,
    held: more.held ?? null,
    meter: "plan",
    hasLead: true,
  });
  const free = { kind: "give", off: null, need: null } as const;
  const crews: Record<string, ReadonlyArray<TakeCrew>> = {
    lark: [
      crew("free", free),
      crew("latest", free),
      crew("lead-less", { kind: "give", off: "no-lead", need: null }),
      crew("working", { kind: "work" }),
      crew("up-next", { kind: "up-next", task: "Gift wrap", need: null }),
      crew("setting-up", { kind: "setup", need: null }),
      crew("broken", {
        kind: "setup-failed",
        handle: "theo",
        said: "Theo's copy is missing",
        need: null,
      }),
      crew("stale", free, { current: false }),
      crew("held", free, { held: "appdev is on Draft #3" }),
    ],
    quill: [crew("busy", { kind: "work" })],
    moss: [],
  };
  const menuOf = (takeInto: ReadonlyArray<string>) => {
    const menu = takeMenu({
      takeInto,
      mateName: (projectId) => projectId,
      faceOf: () => undefined,
      working: () => false,
      stopped: () => false,
      crewsOf: (projectId) => crews[projectId],
    });
    return menu.kind === "press"
      ? { press: menu.mate.projectId }
      : {
          mates: menu.mates.map((mate) => [
            mate.projectId,
            mate.crews.map((each) => [each.crewId, each.off === null ? "gives" : "off"]),
          ]),
        };
  };
  expect({
    quill: menuOf(["quill"]),
    moss: menuOf(["moss"]),
    lark: menuOf(["lark"]),
    both: menuOf(["quill", "moss"]),
  }).toEqual({
    quill: { mates: [["quill", [["busy", "off"]]]] },
    moss: { press: "moss" },
    lark: {
      mates: [
        [
          "lark",
          [
            ["free", "gives"],
            ["latest", "gives"],
            ["lead-less", "off"],
            ["working", "off"],
            ["up-next", "off"],
            ["setting-up", "off"],
            ["broken", "off"],
            ["stale", "off"],
            ["held", "off"],
          ],
        ],
      ],
    },
    both: {
      mates: [
        ["quill", [["busy", "off"]]],
        ["moss", []],
      ],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts |         : row.need === "merge" →         : row.need !== "fix"
it("MN540: A checked change reads Ready to merge only to its merger: a task whose change HQ asks the reader to merge says Ready to merge, and to anyone else it says its stop; breaks: every colleague reads Ready to merge on work only its merger may merge", () => {
  const checked = task({
    id: "r",
    state: "review",
    mate: sol,
    change: { repo: "shop", number: 4 },
    work: shopWork,
  });
  const words = (asks?: BoardContext["asks"]) => {
    const row = boardOf([checked], NOW, {
      appId: "shop",
      viewerId: "u-mara",
      ...(asks === undefined ? {} : { asks }),
    }).lanes.review[0];
    return row === undefined
      ? null
      : taskLife({ proposal: null, row, holder: null, mood: null }).words;
  };
  expect(words(new Map([[shopWork.key, { kind: "merge" }]]))).toBe(WORK_CARD_WORDS.readyToMerge);
  expect(words()).toBe(WORK_PHASE_WORDS[2]);
});

// witness: packages/client-runtime/src/zerops/work/taskStanding.ts |       if (card?.word !== undefined) →       if (false)
it("MN-MATEUPDATE: A task up for review whose change's Accept HQ withholds until its Mate is updated (its card's mark) says Needs a Mate update in place of Ready to accept, and its row names its change by application for that mark; breaks: the pill says Ready to accept on a Draft nobody can accept", () => {
  const ready = task({
    id: "r",
    state: "review",
    mate: sol,
    change: { repo: "shop", number: 4 },
    work: { ...shopWork, state: "making" },
  });
  const row = Object.values(
    boardOf([ready], NOW, { appId: "shop", viewerId: "u-mara" }).lanes,
  ).flat()[0];
  if (row === undefined) throw new Error("no row");
  const words = (word?: string) =>
    taskLife({
      proposal: null,
      row,
      holder: null,
      mood: null,
      card: word === undefined ? { tone: "ok" } : { tone: "ok", word },
    }).words;
  expect([row.change?.work, words(), words(WORK_CARD_WORDS.mateUpdate)]).toEqual([
    { number: 4, appId: "shop" },
    WORK_CARD_WORDS.readyToAccept,
    WORK_CARD_WORDS.mateUpdate,
  ]);
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts | case "notDeveloper": → case "notDeveloper": return null;
it("MN-FOR-COLLEAGUE: A task proposed for another Mate waits on Put on board while the reader may put it there, held while that is read; where its Mate is gone, in no project, or in one the reader does not develop in, its card says so in plain words with no press to put it, and its line names whom it is for, on the Board too; breaks: a Chief's card offers Put on board where HQ refuses it, or calls a Mate gone while it is read", () => {
  const open = {
    state: "open" as const,
    put: { kind: "idle" as const },
    refusal: null,
    by: null,
    at: null,
  };
  const card = (put: MateBoardPut) => boardAskState({ ...open, forPut: { mateName: "Wren", put } });
  expect({
    ready: card({ kind: "ready", appId: "a-store", appName: "Store" }),
    reading: card({ kind: "reading" }),
    gone: card({ kind: "gone" }),
    unplaced: card({ kind: "unplaced" }),
    notDeveloper: card({ kind: "notDeveloper", appName: "Store" }),
    unnamedApp: card({ kind: "notDeveloper", appName: undefined }),
    line: taskLife({ proposal: "asking", forMate: "Wren", row: null, holder: null, mood: null })
      .words,
    declinedLine: taskLife({
      proposal: "declined",
      forMate: "Wren",
      row: null,
      holder: null,
      mood: null,
    }).words,
  }).toEqual({
    ready: { kind: "waiting" },
    reading: { kind: "waiting" },
    gone: { kind: "othersToAnswer", words: "Wren is gone, so this task has no Board to go on." },
    unplaced: { kind: "othersToAnswer", words: "Wren is in no project now, so it has no Board." },
    notDeveloper: {
      kind: "othersToAnswer",
      words: "Only people who develop in Store put tasks on its Board.",
    },
    unnamedApp: {
      kind: "othersToAnswer",
      words: "Only people who develop in Wren's project put tasks on its Board.",
    },
    line: "For Wren, not on the Board yet",
    declinedLine: "Not now",
  });
  const landed = boardOf([task({ id: "70", state: "queued", position: 1 })], NOW, {
    appId: "shop",
  }).lanes.queued[0];
  if (landed === undefined) throw new Error("Missing the put task in Backlog");
  expect(
    taskLife({ proposal: null, forMate: "Wren", row: landed, holder: null, mood: null }).words,
  ).toBe("Next in line for Wren");
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | repo: name, view: "commits" → repo: name
it("MN-MAINHISTORY: The main lane's History opens main's commits in Git, one way per repository of the project, and stands nowhere while they are unread or none; breaks: History lands on a repository's front page or on a list of repositories, where its commits were asked for", () => {
  expect(mainHistoryLinks("shop", undefined)).toEqual([]);
  expect(mainHistoryLinks("shop", [])).toEqual([]);
  expect(mainHistoryLinks("shop", [{ name: "app" }, { name: "docs" }])).toEqual([
    { appId: "shop", repo: "app", view: "commits" },
    { appId: "shop", repo: "docs", view: "commits" },
  ]);
});

// witness: apps/web/src/zerops/taskSession.logic.ts | mine === undefined ? (record?.spentUsd ?? null) : (mine.spentUsd ?? null) → mine?.spentUsd ?? record?.spentUsd ?? null
it("MN-MONEY: An omitted latest price leaves the duration alone even over a priced Board record, and zero still shows", () => {
  const record = task({ id: "v1", state: "working", workedMs: 12000 });
  const session = taskSession({
    source: put,
    taskId: record.id,
    record,
    working: true,
    released: undefined,
    canStop: false,
    current: { id: record.id, title: record.title, url: null, workedMs: 15000 },
  });
  expect([session.workedMs, session.spentUsd]).toEqual([15000, null]);
  expect(mateSpent(undefined, "v1")).toBeUndefined();
  expect(mateSpent(new Map([["v1", null]]), "v1")).toBeUndefined();
  expect(mateSpent(new Map([["v1", 0]]), "v1")).toContain("$0.00");
  expect([null, 0].map((spentUsd) => lifeRows([{ ...record, spentUsd }])[0]?.cost)).toEqual([
    "—",
    "$0.00",
  ]);
});
