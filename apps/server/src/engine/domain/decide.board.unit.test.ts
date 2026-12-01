import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import {
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  runId,
  wakeId,
  type ItemBody,
  type Principal,
  type TurnHandle,
} from "@t3tools/contracts";
import { BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";

import { boardAskOfCall } from "../pump/boardAsk.ts";
import { changeOpenedOfCall } from "../pump/changeOpened.ts";
import { makeEngineWorld } from "../testing/pump/engineWorld.ts";
import type { Command, EffectDraft } from "./command.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, KEPT_ENDED_RUNS, type ConversationState } from "./state.ts";

const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const s1 = SessionId.make("s1");
const s2 = SessionId.make("s2");
const s3 = SessionId.make("s3");

/** A finished zcp call whose answer is `answer`, written as JSON. */
const zcpCall = (answer: unknown, toolName = "zerops_board_propose"): ItemBody => ({
  kind: "call",
  step: "mcp",
  tool: { name: toolName, server: "zerops" },
  words: null,
  state: "done",
  endedAt: 1,
  result: { toolName, resultText: JSON.stringify(answer) },
});

// witness: apps/server/src/engine/pump/boardAsk.ts | return cut.title === "" || cut.brief === "" ? null : cut; → return cut.title === "" ? null : cut;
it("ED146: A zcp call proposes work for the Board only from `zerops_board_propose` answering a title and a brief, both trimmed and cut to what HQ takes; an answer missing either, or any other tool's, asks nothing", () => {
  const proposed = (board: Record<string, unknown>) => ({
    proposed: { board },
    nextActions: "Say it in one sentence.",
  });
  const long = "t".repeat(BOARD_TITLE_MAX + 30);
  const rows: ReadonlyArray<readonly [ItemBody, unknown]> = [
    [
      zcpCall(proposed({ title: " Cache the menu ", brief: " The menu reads every visit. " })),
      { kind: "board", title: "Cache the menu", brief: "The menu reads every visit." },
    ],
    [
      zcpCall(proposed({ title: long, brief: "Why." })),
      { kind: "board", title: "t".repeat(BOARD_TITLE_MAX), brief: "Why." },
    ],
    [zcpCall(proposed({ title: "Cache the menu", brief: "  " })), null],
    [zcpCall(proposed({ title: "Cache the menu" })), null],
    [zcpCall(proposed({ brief: "The menu reads every visit." })), null],
    [zcpCall(proposed({ title: "Cache the menu", brief: "Why." }), "zerops_mirror"), null],
  ];
  for (const [body, ask] of rows) expect(boardAskOfCall(body)).toEqual(ask);
});

// witness: apps/server/src/engine/pump/boardAsk.ts | typeof need === "string" && need.trim() !== "" && need.trim() !== key → typeof need === "string" && need.trim() !== ""
it("ED150: A plan zcp proposes for the Board opens one plan ask with its tasks in its order, each keeping its key and needing only others, each once; a plan of one task is a single task's ask, and one with two tasks under one key, or more tasks than HQ takes, asks nothing; breaks: a plan's task names itself among its needs and HQ refuses the whole plan as a cycle, or a plan HQ refuses reaches the person's card", () => {
  const plan = (tasks: ReadonlyArray<unknown>) =>
    zcpCall({ proposed: { board: { plan: tasks } }, nextActions: "Say it in one sentence." });
  const task = (key: string, needs?: ReadonlyArray<string>) => ({
    key,
    title: ` Step ${key} `,
    brief: `Do ${key}.`,
    ...(needs === undefined ? {} : { needs }),
  });
  expect({
    ordered: boardAskOfCall(plan([task("a"), task("b", ["a", "b", "a"]), task("c", ["b"])])),
    one: boardAskOfCall(plan([task("a")])),
    twice: boardAskOfCall(plan([task("a"), task("a")])),
    tooMany: boardAskOfCall(plan(Array.from({ length: 21 }, (_, at) => task(`k${String(at)}`)))),
  }).toEqual({
    ordered: {
      kind: "board-plan",
      tasks: [
        { key: "a", title: "Step a", brief: "Do a.", needs: [] },
        { key: "b", title: "Step b", brief: "Do b.", needs: ["a"] },
        { key: "c", title: "Step c", brief: "Do c.", needs: ["b"] },
      ],
    },
    one: { kind: "board", title: "Step a", brief: "Do a." },
    twice: null,
    tooMany: null,
  });
});

const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});

const opened = (run: string, sessionId: SessionId, takenTask?: string): Command =>
  settled(run, "session.open", {
    sessionId,
    driver: "claude",
    model: null,
    nativeRef: "native-1",
    capabilities: { steer: false },
    ...(takenTask === undefined ? {} : { takenTask }),
  });

/** Decides each command in `conversation` under a literal clock: the state, the effects asked, the refusals. */
const play = (
  conversation: ConversationId,
  steps: ReadonlyArray<Command>,
  principal: Principal = ana,
) => {
  let state: ConversationState = initialState(conversation);
  const effects: Array<EffectDraft> = [];
  const refused: Array<number> = [];
  steps.forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(`c${index}`),
      conversationId: conversation,
      principal,
      command,
    };
    const decided = decide(state, envelope, T0 + index);
    if (decided._tag === "Reject") {
      refused.push(index);
      return;
    }
    effects.push(...decided.step.effects);
    state = fold(state, stampEvents(state.headSeq, envelope, decided.step.events, T0 + index));
  });
  return { state, effects, refused };
};

const TAKEN = {
  taskId: "task-7",
  task: {
    kind: "conversation",
    putBy: "ben",
    mateProjectId: "mate-ben",
    conversationId: "ben-chat",
    title: "Cache the menu",
  },
} as const;

const HQ_ADDRESS = "https://hq.example.zerops.app";

/** A lease the agent acquired, of HQ's repository `repo` where one is named. */
const leased = (
  alias: string,
  branch: string,
  repo?: string,
): Extract<Command, { _tag: "BindLease" }> => ({
  _tag: "BindLease",
  lease: {
    alias,
    pool: "webpool",
    branch,
    acquiredAt: "2026-11-28T08:42:00.123456789Z",
    ...(repo === undefined ? {} : { repo: `${HQ_ADDRESS}/git/acme/app-1/${repo}` }),
  },
});

/** A brief of the person's Take of `taskId` from the Board. */
const take = (taskId: string): Command => ({
  _tag: "Send",
  text: "Also the footer.",
  ...TAKEN,
  taskId,
});

/** A conversation with its first run at work, then `rest`. */
const atWork = (
  conversation: ConversationId,
  first: Command,
  rest: ReadonlyArray<Command>,
  principal: Principal = ana,
) => {
  const r1 = runId(conversation, 1);
  return play(
    conversation,
    [
      first,
      settled(r1, "run.prepare"),
      opened(r1, s1, first._tag === "Send" && conversation !== "tasks" ? first.taskId : undefined),
      settled(r1, "provider.send", { providerTurnId: "t1" }),
      ...rest,
    ],
    principal,
  );
};

/** The turn of the conversation's `ordinal`th run ended, done. */
const turnEnded = (conversation: ConversationId, ordinal: number, sessionId = s1): Command => ({
  _tag: "ProviderSignals",
  sessionId,
  signals: [
    {
      kind: "turn-ended",
      turn: runId(conversation, ordinal) as string as TurnHandle,
      outcome: { kind: "completed" },
      source: "agent",
    },
  ],
});

/** The conversation's `ordinal`th run, queued behind the one before, admitted and started. */
const started = (
  conversation: ConversationId,
  ordinal: number,
  launch?: { previous: SessionId; session: SessionId; takenTask?: string },
): ReadonlyArray<Command> => {
  const run = runId(conversation, ordinal);
  return [
    settled(run, "run.prepare"),
    ...(launch === undefined
      ? []
      : [settled(launch.previous, "session.close"), opened(run, launch.session, launch.takenTask)]),
    settled(run, "provider.send", { providerTurnId: `t${ordinal}` }),
  ];
};

const switchToB = { previous: s1, session: s2, takenTask: "task-8" };
const switchOffTask = { previous: s2, session: s3 };

// witness: apps/server/src/engine/domain/state.ts | : (state.leases.find(({ taskId }) => taskId === run.taskId)?.lease ?? null); → : workingLease(state);
it("ED158: A task run starts without a branch preface until its task has a lease. Its preface then selects the task's lease, including on a continuation after the brief's run leaves state. A run without a task uses the conversation's first lease.", () => {
  const chat = ConversationId.make("ana-chat");
  const withA = [leased("webpool-3", "feat-x"), turnEnded(chat, 1)];
  const firstB = [...withA, take("task-8")];
  const withB = [
    ...firstB,
    ...started(chat, 2, switchToB),
    leased("webpool-4", "feat-y"),
    turnEnded(chat, 2, s2),
  ];
  const continuations = Array.from({ length: KEPT_ENDED_RUNS + 1 }, (_, index) => {
    const previous = index + 2;
    const key = `resume-${previous}`;
    return [
      {
        _tag: "ArmWake",
        kind: "restart-continuation",
        key,
        dueAt: T0,
        joins: runId(chat, previous),
        text: "Continue.",
      },
      { _tag: "WakeFired", wakeId: wakeId(chat, "restart-continuation", key) },
      ...started(chat, previous + 1),
      turnEnded(chat, previous + 1, s2),
    ] satisfies ReadonlyArray<Command>;
  }).flat();
  const rows = [
    { name: "first run of B", steps: firstB, ordinal: 2, where: undefined },
    {
      name: "later run of B",
      steps: [...withB, take("task-8")],
      ordinal: 3,
      where: { lease: "webpool-4" },
    },
    {
      name: "untasked run",
      steps: [...withB, { _tag: "Send", text: "Check the menu." }],
      ordinal: 3,
      where: { lease: "webpool-3" },
    },
    {
      name: "continuing B",
      steps: [...withB, ...continuations],
      ordinal: 3 + KEPT_ENDED_RUNS,
      where: { lease: "webpool-4" },
    },
  ] satisfies ReadonlyArray<{
    readonly name: string;
    readonly steps: ReadonlyArray<Command>;
    readonly ordinal: number;
    readonly where: { readonly lease: string } | undefined;
  }>;
  for (const { name, steps, ordinal, where } of rows) {
    const { effects } = atWork(chat, take("task-7"), steps);
    const admission = effects.find(
      (effect) => effect.kind === "run.prepare" && effect.runId === runId(chat, ordinal),
    );
    expect(admission, name).toBeDefined();
    if (where === undefined) {
      expect(admission?.payload, name).not.toHaveProperty("where");
    } else {
      expect(admission?.payload, name).toHaveProperty("where", where);
    }
  }
});

const leaseTasks = (effects: ReadonlyArray<EffectDraft>) =>
  effects.filter((effect) => effect.kind === "lease.task");

// witness: apps/server/src/engine/domain/decide.lease.ts | return run !== undefined && isLive(run) ? run : undefined; → return run !== undefined && isLive(run) && String(state.conversationId) !== "tasks" ? run : undefined;
it("ED159: An automated Mate binds the lease with the task whose run acquired it and tells zcp that task.", () => {
  const chat = ConversationId.make("tasks");
  const taskId = "task-8";
  const { state, effects } = atWork(chat, take(taskId), [leased("webpool-4", "feat-y")], {
    kind: "task",
    taskId,
  });
  expect(state.leases).toMatchObject([{ taskId, lease: { alias: "webpool-4" } }]);
  expect(leaseTasks(effects)).toMatchObject([
    { payload: { taskId, leaseId: "webpool-4/2026-11-28T08:42:00.123456789Z" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | leaseId: acquiredAt === undefined ? null : `${alias}/${acquiredAt}`, → leaseId: alias,
it("ED160: A new task-bound lease queues one replay-safe tell with the holding's exact ID.", () => {
  const { effects } = atWork(ConversationId.make("ana-chat"), take("task-7"), [
    leased("webpool-3", "feat-x"),
  ]);
  expect(leaseTasks(effects)).toMatchObject([
    {
      class: "replay-safe",
      lane: "workspace",
      payload: { leaseId: "webpool-3/2026-11-28T08:42:00.123456789Z", taskId: "task-7" },
    },
  ]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | const taskId = command.task === undefined ? (run?.taskId ?? null) : command.task; → const taskId = command.task ?? acquiringRun(b.state, command.providerTurnId)?.taskId ?? null;
it("ED161: A lease bound without a task queues no tell, even when it succeeds an untasked lease during a task run.", () => {
  const chat = ConversationId.make("ana-chat");
  const rows = [
    {
      message: { _tag: "Send", text: "Check the menu." },
      binding: leased("webpool-3", "feat-x"),
    },
    { message: take("task-7"), binding: { ...leased("webpool-4", "feat-y"), task: null } },
  ] satisfies ReadonlyArray<{ readonly message: Command; readonly binding: Command }>;
  for (const { message, binding } of rows) {
    const { effects, state } = atWork(chat, message, [binding]);
    expect(state.leases).toMatchObject([{ taskId: null }]);
    expect(leaseTasks(effects)).toEqual([]);
  }
});

// witness: apps/server/src/engine/domain/decide.lease.ts | const taskId = command.task === undefined ? (run?.taskId ?? null) : command.task; → const taskId = acquiringRun(b.state, command.providerTurnId)?.taskId ?? null;
it("ED162: The next lease in a group tells zcp the task of the earlier lease using the new holding's ID.", () => {
  const chat = ConversationId.make("ana-chat");
  const { effects } = atWork(chat, take("task-7"), [
    leased("webpool-3", "feat-x"),
    turnEnded(chat, 1),
    take("task-8"),
    ...started(chat, 2, switchToB),
    { _tag: "UnbindLease", ended: "webpool-3" },
    { ...leased("webpool-4", "feat-x"), task: "task-7" },
  ]);
  expect(leaseTasks(effects).map(({ payload }) => payload)).toEqual([
    { leaseId: "webpool-3/2026-11-28T08:42:00.123456789Z", taskId: "task-7" },
    { leaseId: "webpool-4/2026-11-28T08:42:00.123456789Z", taskId: "task-7" },
  ]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | if (b.state.leases.some(({ lease }) => lease.alias === command.lease.alias)) return; → if (b.state.leases.some(({ lease }) => lease === command.lease)) return;
it("ED163: A repeated binding of the same lease queues no second tell.", () => {
  const chat = ConversationId.make("ana-chat");
  const { effects, state } = atWork(chat, take("task-7"), [
    leased("webpool-3", "feat-x"),
    turnEnded(chat, 1),
    take("task-8"),
    ...started(chat, 2, switchToB),
    leased("webpool-3", "feat-x"),
  ]);
  expect(leaseTasks(effects).map(({ payload }) => payload)).toEqual([
    { leaseId: "webpool-3/2026-11-28T08:42:00.123456789Z", taskId: "task-7" },
  ]);
  expect(state.leases).toMatchObject([{ taskId: "task-7" }]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | run.providerTurnId === providerTurnId → run.id === state.activeRunId
it("ED164: A task acquiring another task's branch records a change refusal on its own run, naming that task by its title or as another task when none is held, never by its id, and queues no tell or binding, even when the group gained a lease or the run has since ended.", () => {
  const chat = ConversationId.make("ana-chat");
  const { state } = atWork(chat, take("task-7"), [
    leased("webpool-3", "feat-x"),
    turnEnded(chat, 1),
    take("task-8"),
    ...started(chat, 2, switchToB),
    turnEnded(chat, 2, s2),
    { _tag: "Send", text: "Read the notes." },
    ...started(chat, 3, switchOffTask),
  ]);
  const heldTasks = [{ taskId: "task-7", title: "Phone menu" }];
  const titled = 'This work went onto the branch of "Phone menu".';
  const cases = [
    { command: { _tag: "LeaseReused", heldTasks, providerTurnId: "t2" }, refused: titled },
    {
      command: { ...leased("apipool-1", "feat-x"), heldTasks, providerTurnId: "t2" },
      refused: titled,
    },
    {
      command: {
        _tag: "LeaseReused",
        heldTasks: [{ taskId: "task-7", title: null }],
        providerTurnId: "t2",
      },
      refused: "This work went onto the branch of another task.",
    },
    { command: { _tag: "LeaseReused", heldTasks, providerTurnId: "t1" }, refused: null },
    { command: { _tag: "LeaseReused", heldTasks, providerTurnId: "t3" }, refused: null },
  ] satisfies ReadonlyArray<{ readonly command: Command; readonly refused: string | null }>;
  for (const { command, refused } of cases) {
    const decision = decide(
      state,
      { command, commandId: CommandId.make("acquire"), conversationId: chat, principal: ana },
      T0 + 100,
    );
    if (decision._tag === "Reject") throw new Error("The acquisition observation was rejected");
    expect(decision.step.effects).toEqual([]);
    if (refused === null) {
      expect(decision.step.events).toEqual([]);
      continue;
    }
    expect(decision.step.events.map(({ _tag }) => _tag)).toEqual(["ItemOpened", "ItemClosed"]);
    expect(decision.step.events[1]).toMatchObject({
      runId: runId(chat, 2),
      body: { kind: "marker", marker: { kind: "change.refused", reason: refused } },
    });
  }
});

// witness: apps/server/src/engine/domain/decide.effects.ts | return leaseTaskSettled(b, effect.runId, outcome); → return leaseTaskSettled(b, b.state.activeRunId, outcome);
it("ED165: A final zcp lease task refusal keeps its receipt and says why on the acquiring run without ending the run or asking another effect.", () => {
  const chat = ConversationId.make("ana-chat");
  const { state, effects } = atWork(chat, take("task-7"), [
    leased("webpool-3", "feat-x"),
    turnEnded(chat, 1),
    take("task-8"),
    ...started(chat, 2, switchToB),
  ]);
  const [tell] = leaseTasks(effects);
  if (tell === undefined) throw new Error("The binding did not ask for a tell");
  for (const [code, words] of [
    ["task_differs", "This lease already belongs to another task."],
    ["lease_not_found", "zcp could not find the lease for this task."],
  ] as const) {
    const outcome = { kind: "ok", value: { result: { outcome: "refused", code } } } as const;
    const decision = decide(
      state,
      {
        command: { _tag: "EffectSettled", effectId: tell.effectId, outcome },
        commandId: CommandId.make("tell-settled"),
        conversationId: chat,
        principal: { kind: "engine" },
      },
      T0 + 100,
    );
    if (decision._tag === "Reject") throw new Error("The effect outcome was rejected");
    expect(decision.step.effects).toEqual([]);
    expect(decision.step.events.map(({ _tag }) => _tag)).toEqual([
      "EffectOutcomeRecorded",
      "ItemOpened",
      "ItemClosed",
    ]);
    expect(decision.step.events[0]).toMatchObject({ kind: "lease.task", outcome });
    expect(decision.step.events[2]).toMatchObject({
      runId: runId(chat, 1),
      body: { kind: "marker", marker: { kind: "change.refused", reason: words } },
    });
  }
});

const starts = (effects: ReadonlyArray<EffectDraft>) =>
  effects.filter((effect) => effect.kind === "task.started").map((effect) => effect.payload);

// witness: apps/server/src/engine/domain/decide.taskChange.ts | body?.taskId === undefined || isMateTaskConversation(b.state.conversationId) → body?.taskId === undefined
it("ED153: HQ is told a taken task's start, in its conversation, when its brief reaches the agent, never while it waits behind the turn under way; a message no task was taken with, and a task's brief in the Mate's tasks conversation, tell none; breaks: the Board says a task waiting in line is in progress, or a pool task is told started by a person's Take", () => {
  const chat = ConversationId.make("ana-chat");
  const brief = { _tag: "Send", text: "The menu reads every visit; cache it.", ...TAKEN } as const;
  const waiting = atWork(chat, brief, [take("task-8")]);
  const reached = atWork(chat, brief, [
    take("task-8"),
    turnEnded(chat, 1),
    ...started(chat, 2, switchToB),
  ]);
  const plain = atWork(ConversationId.make("ben-chat"), { _tag: "Send", text: "Cache it." }, []);
  const pool = atWork(ConversationId.make("tasks"), brief, []);
  expect({
    waiting: starts(waiting.effects),
    reached: starts(reached.effects),
    plain: starts(plain.effects),
    pool: starts(pool.effects),
  }).toEqual({
    waiting: [{ taskId: "task-7", conversationId: "ana-chat" }],
    reached: [
      { taskId: "task-7", conversationId: "ana-chat" },
      { taskId: "task-8", conversationId: "ana-chat" },
    ],
    plain: [],
    pool: [],
  });
});

// witness: apps/server/src/engine/domain/evolve.ts | return { ...state, takenTasks: [...state.takenTasks.filter((id) => id !== taskId), taskId] }; → return { ...state, takenTasks: [...state.takenTasks, taskId] };
it("ED151: A task taken into a conversation under way joins the tasks taken into it from the Take on, queued or not, and a task taken into it again comes last, listed once; breaks: a Take into the Mate's main conversation is refused, a queued Take is stranded, or a task taken twice stands twice on its conversation's row", () => {
  const chat = atWork(ConversationId.make("ana-chat"), { _tag: "Send", text: "Cache the menu." }, [
    take("task-7"),
    take("task-8"),
    take("task-7"),
  ]);
  expect({ takenTasks: chat.state.takenTasks, refused: chat.refused }).toEqual({
    takenTasks: ["task-8", "task-7"],
    refused: [],
  });
});

/** A change kiln#`number` on `branch` the agent opened in the turn of the conversation's `ordinal`th run. */
const changeOpened = (
  conversation: ConversationId,
  ordinal: number,
  number: number,
  branch = "menu-cache",
  sessionId = s1,
): Command => ({
  _tag: "ProviderSignals",
  sessionId,
  signals: [
    {
      kind: "change-opened",
      turn: runId(conversation, ordinal) as string as TurnHandle,
      hq: HQ_ADDRESS,
      appId: "app-1",
      repo: "kiln",
      number,
      branch,
    },
  ],
});

const links = (effects: ReadonlyArray<EffectDraft>) =>
  effects.filter((effect) => effect.kind === "task.change").map((effect) => effect.payload);

// witness: packages/shared/src/hqChanges.ts | if (matched === null || Number(matched[3]) !== number) return null; → if (matched === null) return null;
it("ED167: A change the agent opened is read off zcp's `open-change` answer as the HQ, application and repository its address names and the number it answers, only where both agree, with the branch it names; any other answer or tool names no change", () => {
  const opened = (pullRequest: unknown, pullRequestUrl: unknown) => ({
    service: "appdev",
    branch: "menu-cache",
    pullRequest,
    pullRequestUrl,
    created: true,
    message: "Change #4 is open.",
  });
  const HQ = "https://hq.example.invalid/changes/app-1";
  const change = { hq: "https://hq.example.invalid", appId: "app-1", number: 4 };
  const { branch: _branch, ...unbranched } = opened(4, `${HQ}/kiln/4`);
  const rows: ReadonlyArray<readonly [ItemBody, unknown]> = [
    [
      zcpCall(opened(4, `${HQ}/kiln/4`), "zerops_workflow"),
      { ...change, repo: "kiln", branch: "menu-cache" },
    ],
    [
      zcpCall(opened(4, `${HQ}/kiln%20two/4`), "zerops_workflow"),
      { ...change, repo: "kiln two", branch: "menu-cache" },
    ],
    [zcpCall(unbranched, "zerops_workflow"), { ...change, repo: "kiln" }],
    [zcpCall(opened(4, `${HQ}/kiln/5`), "zerops_workflow"), null],
    [zcpCall(opened(4, "https://hq.example.invalid/apps/app-1"), "zerops_workflow"), null],
    [zcpCall(opened("4", `${HQ}/kiln/4`), "zerops_workflow"), null],
    [zcpCall(opened(4, `${HQ}/kiln/4`), "zerops_deploy"), null],
  ];
  for (const [body, change] of rows)
    expect(changeOpenedOfCall(body, { action: "open-change" })).toEqual(change);
});

// witness: apps/server/src/engine/pump/changeOpened.ts | if (args.action !== CHANGE_OPEN_ACTION) return null; → if (args.action === "close-change") return null;
it("ED168: Only the agent's `open-change` call links a change to a taken task: its `describe-change`, a call without its action, or any other action naming the same change in the same fields links nothing; breaks: describing or closing a change links it to the task again, or a closed change is linked as if opened", () => {
  const answer = {
    service: "appdev",
    branch: "menu-cache",
    pullRequest: 4,
    pullRequestUrl: "https://hq.example.invalid/changes/app-1/kiln/4",
  };
  const body = zcpCall(answer, "zerops_workflow");
  const rows: ReadonlyArray<readonly [unknown, unknown]> = [
    [
      { action: "open-change" },
      {
        hq: "https://hq.example.invalid",
        appId: "app-1",
        repo: "kiln",
        number: 4,
        branch: "menu-cache",
      },
    ],
    [{ action: "describe-change" }, null],
    [{ action: "update-change" }, null],
    [{}, null],
    [undefined, null],
  ];
  for (const [args, change] of rows) expect(changeOpenedOfCall(body, args)).toEqual(change);
});

// witness: apps/server/src/engine/domain/decide.taskChange.ts | if (tasked) return; → if (!tasked) return;
it("ED169: A change no lease bound with a task covers — work on a dev pair, another repository's lease of its branch, or a lease no taken task's run acquired — is linked to the task of the run whose turn opened it: its taken brief, or that of the run the agent's own turn carries on, never a brief waiting behind that turn; a change on the branch of a lease bound with a task is left to zcp, whose open carries that task; breaks: a person's Take on their Mate, working on its dev pair, never ends when its change merges", () => {
  const chat = ConversationId.make("ana-chat");
  const own = "own" as TurnHandle;
  const scene = atWork(
    chat,
    { _tag: "Send", text: "The menu reads every visit; cache it.", ...TAKEN },
    [
      changeOpened(chat, 1, 4),
      take("task-8"),
      changeOpened(chat, 1, 5),
      turnEnded(chat, 1),
      // Bound while no run is under way: no task's run acquired it.
      leased("webpool-2", "pair-work"),
      ...started(chat, 2, switchToB),
      leased("webpool-3", "feat-x", "other"),
      changeOpened(chat, 2, 6, "feat-x", s2),
      changeOpened(chat, 2, 7, "pair-work", s2),
      leased("webpool-4", "feat-y", "kiln"),
      changeOpened(chat, 2, 10, "feat-y", s2),
      turnEnded(chat, 2, s2),
      {
        _tag: "ProviderSignals",
        sessionId: s2,
        signals: [
          {
            kind: "turn-started",
            turn: own,
            origin: "self",
            providerTurnId: "t3",
            reportsOn: runId(chat, 2),
          },
        ],
      },
      {
        _tag: "ProviderSignals",
        sessionId: s2,
        signals: [
          {
            kind: "change-opened",
            turn: own,
            hq: HQ_ADDRESS,
            appId: "app-1",
            repo: "kiln",
            number: 8,
            branch: "menu-cache",
          },
          { kind: "turn-ended", turn: own, outcome: { kind: "completed" }, source: "agent" },
        ],
      },
    ],
  );
  expect(links(scene.effects)).toEqual([
    { taskId: "task-7", repo: "kiln", number: 4 },
    { taskId: "task-7", repo: "kiln", number: 5 },
    { taskId: "task-8", repo: "kiln", number: 6 },
    { taskId: "task-8", repo: "kiln", number: 7 },
    { taskId: "task-8", repo: "kiln", number: 8 },
  ]);
});

// witness: apps/server/src/engine/domain/decide.taskChange.ts | if (other.taskId === null || other.turn === null || other.ordinal >= run.ordinal) continue; → if (other.taskId === null || other.turn === null || other.ordinal <= run.ordinal) continue;
it("ED170: A change a person's follow-up opens is linked to the task taken last before it in its conversation, the chapter it stands in; one opened before the conversation's first Take, or while a Take waits behind the turn, is linked to none; breaks: a Take whose Draft opens after the person answers its Mate stays In progress after its change merges", () => {
  const chat = ConversationId.make("ana-chat");
  const scene = atWork(chat, { _tag: "Send", text: "Look at the menu." }, [
    changeOpened(chat, 1, 10),
    take("task-8"),
    changeOpened(chat, 1, 11),
    turnEnded(chat, 1),
    ...started(chat, 2, switchToB),
    turnEnded(chat, 2, s2),
    { _tag: "Send", text: "There's room now: open the Draft." },
    ...started(chat, 3, switchOffTask),
    changeOpened(chat, 3, 12, "menu-cache", s3),
  ]);
  expect(links(scene.effects)).toEqual([{ taskId: "task-8", repo: "kiln", number: 12 }]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | ...(takenTask === null ? {} : { takenTask }), → ...(takenTask === null ? {} : { takenTask: b.state.takenTasks.at(-1) }),
it("ED171: A provider session launches with the taken task of the run it opens for, including a continuation, and omits the task for ordinary work and the automated Mate's conversation.", () => {
  const chat = ConversationId.make("ana-chat");
  const restart = wakeId(chat, "restart-continuation", "again");
  const first = play(chat, [
    take("task-7"),
    take("task-8"),
    settled(runId(chat, 1), "run.prepare"),
  ]);
  const continued = atWork(chat, take("task-7"), [
    turnEnded(chat, 1),
    {
      _tag: "ProviderSignals",
      sessionId: s1,
      signals: [{ kind: "session-exited", reason: "exit" }],
    },
    {
      _tag: "ArmWake",
      kind: "restart-continuation",
      key: "again",
      dueAt: T0,
      joins: runId(chat, 1),
      text: "Continue.",
    },
    { _tag: "WakeFired", wakeId: restart },
    settled(runId(chat, 2), "run.prepare"),
  ]);
  const plain = atWork(chat, { _tag: "Send", text: "Check the menu." }, []);
  const automated = atWork(ConversationId.make("tasks"), take("task-8"), [], {
    kind: "task",
    taskId: "task-8",
  });
  for (const [scene, tasks] of [
    [first, ["task-7"]],
    [continued, ["task-7", "task-7"]],
    [plain, [undefined]],
    [automated, [undefined]],
  ] as const) {
    expect(
      scene.effects
        .filter((e) => e.kind === "session.open")
        .map((e) => (e.payload as { takenTask?: string }).takenTask),
    ).toEqual(tasks);
  }
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (takenTask !== undefined && takenTask !== (session.takenTask ?? null)) return "settings"; → if (takenTask != null && takenTask !== (session.takenTask ?? null)) return "settings";
it("ED172: When the next admitted run works a different taken task or no longer works one, the provider session closes before another send. A run for the same task keeps its session.", () => {
  const chat = ConversationId.make("ana-chat");
  const { effects } = atWork(chat, take("task-7"), [
    take("task-7"),
    turnEnded(chat, 1),
    ...started(chat, 2),
    turnEnded(chat, 2),
    take("task-8"),
    ...started(chat, 3, switchToB),
    turnEnded(chat, 3, s2),
    { _tag: "Send", text: "Check the menu." },
    ...started(chat, 4, switchOffTask),
  ]);
  expect(
    effects
      .filter(({ kind }) => kind.startsWith("session.") || kind === "provider.send")
      .map(({ kind, payload }) => {
        const { sessionId, takenTask } = payload as { sessionId?: string; takenTask?: string };
        return [kind, sessionId ?? takenTask];
      }),
  ).toEqual([
    ["session.open", "task-7"],
    ["provider.send", "s1"],
    ["provider.send", "s1"],
    ["session.close", "s1"],
    ["session.open", "task-8"],
    ["provider.send", "s2"],
    ["session.close", "s2"],
    ["session.open", undefined],
    ["provider.send", "s3"],
  ]);
});

// witness: apps/server/src/engine/pump/changeOpened.ts | if (answer === null || (typeof answer.task === "string" && answer.task !== "")) return null; → if (answer === null) return null;
it("ED173: An opening answer that confirms its task needs no separate task link. An older opening answer can still name the change for the separate link.", () => {
  const opened = {
    pullRequest: 4,
    pullRequestUrl: "https://hq.example.invalid/changes/app-1/kiln/4",
  };
  for (const [answer, change] of [
    [opened, { hq: "https://hq.example.invalid", appId: "app-1", repo: "kiln", number: 4 }],
    [{ ...opened, task: "task-7" }, null],
  ] as const) {
    expect(
      changeOpenedOfCall(zcpCall(answer, "zerops_workflow"), { action: "open-change" }),
    ).toEqual(change);
  }
});

// witness: apps/server/src/engine/effects/sessionOpen.ts | : { launchEnvironment: { ZCP_TAKEN_TASK_ID: payload.takenTask } }), → : { launchEnvironment: { ZCP_TAKEN_TASK_ID: "" } }),
it.effect(
  "ED174: The Mate supplies the taken task UUID as `ZCP_TAKEN_TASK_ID` in the provider session's launch environment before sending its brief.",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      yield* world.tell({
        _tag: "ChooseAgent",
        instanceId: "codex",
        driver: "codex",
        model: "model",
        resumes: false,
      });
      const task = "f0f88f88-c5a4-4a2d-8da8-60a716f6eecc";
      yield* world.tell(take(task));
      expect(world.provider.starts[0]).toMatchObject({
        launchEnvironment: { ZCP_TAKEN_TASK_ID: task },
      });
    }),
);

// witness: apps/server/src/engine/domain/decide.taskChange.ts | : (run.taskId ?? run.preparedTakenTask ?? null); → : run.taskId;
it("ED175: A follow-up carries the task taken last before it only when HQ still holds that task on this Mate. A follow-up after the task ends can open a change as ordinary work.", () => {
  const chat = ConversationId.make("ana-chat");
  const run = runId(chat, 2);
  for (const [confirmed, expected] of [
    ["task-8", ["provider.send"]],
    [null, ["session.close", "session.open", "provider.send"]],
  ] as const) {
    const { effects } = atWork(chat, take("task-8"), [
      turnEnded(chat, 1),
      { _tag: "Send", text: "Open the Draft now." },
      settled(run, "run.prepare", { takenTask: confirmed }),
      ...(confirmed === null
        ? [
            settled(s1, "session.close"),
            opened(run, s2),
            settled(run, "provider.send", { providerTurnId: "t2" }),
            changeOpened(chat, 2, 12, "menu-cache", s2),
          ]
        : []),
    ]);
    const admission = effects.findIndex(
      ({ kind, runId }) => kind === "run.prepare" && runId === run,
    );
    expect(effects[admission]?.payload).toMatchObject({ followUpTask: "task-8" });
    expect(effects.slice(admission + 1).map(({ kind }) => kind)).toEqual(expected);
    if (confirmed === null) {
      expect(
        effects.find(({ kind, runId }) => kind === "session.open" && runId === run)?.payload,
      ).not.toHaveProperty("takenTask");
    }
  }
});
