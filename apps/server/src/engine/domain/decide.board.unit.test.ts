// @effect-diagnostics globalConsole:off -- the printed take table is ED-TAKE-TABLE's receipt in its output.
import { expect, it } from "vite-plus/test";
import {
  CommandId,
  BootId,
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
import type { Command, EffectDraft } from "./command.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, KEPT_ENDED_RUNS, type ConversationState } from "./state.ts";
import { TAKE_MOVES, type TakeEvent, type TakeState } from "./takeTable.ts";

const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const s1 = SessionId.make("s1");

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

// witness: apps/server/src/engine/pump/boardAsk.ts | if (named === null) return null; → if (named === null) return { kind: "board", title: "", brief: "" };
it("ED-FOR-COLLEAGUE: A task the Chief proposes for another Mate keeps that Mate's project and name, trimmed, so its card puts it on that Mate's Board; a `for` without either, or a plan for another Mate, asks nothing; breaks: a Chief's proposal opens a card that puts on no Board, or on the Chief's own", () => {
  const ask = (board: Record<string, unknown>) =>
    boardAskOfCall(zcpCall({ proposed: { board }, nextActions: "Say it in one sentence." }));
  const words = { title: "Cache the menu", brief: "The menu reads every visit." };
  expect({
    named: ask({ ...words, for: { projectId: " p-wren ", mateName: " Wren " } }),
    noName: ask({ ...words, for: { projectId: "p-wren" } }),
    blank: ask({ ...words, for: { projectId: "p-wren", mateName: "  " } }),
    notARecord: ask({ ...words, for: "Wren" }),
    plan: ask({
      plan: [
        { key: "a", ...words },
        { key: "b", ...words },
      ],
      for: { projectId: "p-wren", mateName: "Wren" },
    }),
  }).toEqual({
    named: { kind: "board", ...words, for: { projectId: "p-wren", mateName: "Wren" } },
    noName: null,
    blank: null,
    notARecord: null,
    plan: null,
  });
});

const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});

/** Decides each command in `conversation` under a literal clock: the state, the effects asked, the refusals. */
const play = (
  conversation: ConversationId,
  steps: ReadonlyArray<Command>,
  principal: Principal = ana,
  delayLast = 0,
) => {
  let state: ConversationState = initialState(conversation);
  const effects: Array<EffectDraft> = [];
  const refused: Array<number> = [];
  const notes: Array<string> = [];
  steps.forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(
        command._tag === "StartBriefAgain"
          ? `login-brief:${command.runId}:${command.take}`
          : `c${index}`,
      ),
      conversationId: conversation,
      principal,
      command,
    };
    const now = T0 + index + (index === steps.length - 1 ? delayLast : 0);
    const decided = decide(state, envelope, now);
    if (decided._tag === "Reject") {
      refused.push(index);
      return;
    }
    effects.push(...decided.step.effects);
    for (const event of decided.step.events)
      if (event._tag === "ItemClosed" && event.body.kind === "note") notes.push(event.body.text);
    state = fold(state, stampEvents(state.headSeq, envelope, decided.step.events, now));
  });
  return { state, effects, refused, notes };
};

const SOURCE = {
  kind: "conversation",
  putBy: "ben",
  mateProjectId: "mate-ben",
  conversationId: "ben-chat",
  title: "Cache the menu",
} as const;

/** A lease the agent acquired. */
const leased = (alias: string, branch: string): Extract<Command, { _tag: "BindLease" }> => ({
  _tag: "BindLease",
  lease: { alias, pool: "webpool", branch, acquiredAt: "2026-11-28T08:42:00.123456789Z" },
});

/** A brief of the person's Take of `taskId` from the Board. */
const take = (taskId: string): Extract<Command, { _tag: "Send" }> => ({
  _tag: "Send",
  text: "Also the footer.",
  from: { kind: "task", taskId, source: SOURCE },
});

/** The first run that opens a session can follow several refused runs. */
const begun = (conversation: ConversationId, ordinal: number): ReadonlyArray<Command> => {
  const run = runId(conversation, ordinal);
  return [
    settled(run, "run.prepare"),
    settled(run, "session.open", {
      sessionId: "s1",
      driver: "claude",
      model: null,
      nativeRef: "native-1",
      capabilities: { steer: false, selfTurns: true },
    }),
    settled(run, "provider.send", { providerTurnId: `t${ordinal}` }),
  ];
};

/** A conversation with its first run at work, then `rest`. */
const atWork = (
  conversation: ConversationId,
  first: Command,
  rest: ReadonlyArray<Command>,
  principal: Principal = ana,
) => play(conversation, [first, ...begun(conversation, 1), ...rest], principal);

/** The turn of the conversation's `ordinal`th run ended, done. */
const turnEnded = (
  conversation: ConversationId,
  ordinal: number,
  reason?: "no_reply",
): Command => ({
  _tag: "ProviderSignals",
  sessionId: s1,
  signals: [
    {
      kind: "turn-ended",
      turn: runId(conversation, ordinal) as string as TurnHandle,
      outcome: { kind: "completed", ...(reason === undefined ? {} : { reason }) },
      source: "agent",
    },
  ],
});

/** The conversation's `ordinal`th run, queued behind the one before, admitted and started. */
const started = (conversation: ConversationId, ordinal: number): ReadonlyArray<Command> => {
  const run = runId(conversation, ordinal);
  return [
    settled(run, "run.prepare"),
    settled(run, "provider.send", { providerTurnId: `t${ordinal}` }),
  ];
};

// witness: apps/server/src/engine/domain/decide.runs.ts | state.leases.map(({ lease }) => lease.alias) → state.leases.slice(0, 1).map(({ lease }) => lease.alias)
it("ED158: The where preface names every bound alias for task runs, untasked runs and continuations.", () => {
  const chat = ConversationId.make("ana-chat");
  const withA = [leased("webpool-3", "feat-x"), turnEnded(chat, 1)];
  const firstB = [...withA, take("task-8")];
  const withB = [...firstB, ...started(chat, 2), leased("webpool-4", "feat-y"), turnEnded(chat, 2)];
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
      turnEnded(chat, previous + 1),
    ] satisfies ReadonlyArray<Command>;
  }).flat();
  const rows = [
    { name: "first run of B", steps: firstB, ordinal: 2, leases: ["webpool-3"] },
    {
      name: "later run of B",
      steps: [...withB, take("task-8")],
      ordinal: 3,
      leases: ["webpool-3", "webpool-4"],
    },
    {
      name: "untasked run",
      steps: [...withB, { _tag: "Send", text: "Check the menu." }],
      ordinal: 3,
      leases: ["webpool-3", "webpool-4"],
    },
    {
      name: "continuing B",
      steps: [...withB, ...continuations],
      ordinal: 3 + KEPT_ENDED_RUNS,
      leases: ["webpool-3", "webpool-4"],
    },
  ] satisfies ReadonlyArray<{
    readonly name: string;
    readonly steps: ReadonlyArray<Command>;
    readonly ordinal: number;
    readonly leases: ReadonlyArray<string>;
  }>;
  for (const { name, steps, ordinal, leases } of rows) {
    const { effects } = atWork(chat, take("task-7"), steps);
    const admission = effects.find(
      (effect) => effect.kind === "run.prepare" && effect.runId === runId(chat, ordinal),
    );
    expect(admission?.payload, name).toHaveProperty("where", { leases });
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

// witness: apps/server/src/engine/domain/decide.lease.ts | leaseId: leaseHoldingId(command.lease), → leaseId: alias,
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

// witness: apps/server/src/engine/domain/decide.lease.ts | const taskId = command.task === undefined ? taskActedFor(b.state, run) : command.task; → const taskId = command.task ?? acquiringRun(b.state, command.providerTurnId)?.taskId ?? null;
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

// witness: apps/server/src/engine/domain/decide.lease.ts | const taskId = command.task === undefined ? taskActedFor(b.state, run) : command.task; → const taskId = acquiringRun(b.state, command.providerTurnId)?.taskId ?? null;
it("ED162: The next lease in a group tells zcp the task of the earlier lease using the new holding's ID.", () => {
  const chat = ConversationId.make("ana-chat");
  const { effects } = atWork(chat, take("task-7"), [
    leased("webpool-3", "feat-x"),
    turnEnded(chat, 1),
    take("task-8"),
    ...started(chat, 2),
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
    ...started(chat, 2),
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
    ...started(chat, 2),
    turnEnded(chat, 2),
    { _tag: "Send", text: "Read the notes." },
    ...started(chat, 3),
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
    ...started(chat, 2),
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

// witness: apps/server/src/engine/domain/decide.taskChange.ts | if (taskId === null || isMateTaskConversation(b.state.conversationId)) return; → if (taskId === null) return;
it("ED153: HQ is told a taken task's start, in its conversation, when its brief reaches the agent, never while it waits behind the turn under way; a message no task was taken with, and a task's brief in the Mate's tasks conversation, tell none; breaks: the Board says a task waiting in line is in progress, or a pool task is told started by a person's Take", () => {
  const chat = ConversationId.make("ana-chat");
  const brief = {
    _tag: "Send",
    text: "The menu reads every visit; cache it.",
    from: { kind: "task", taskId: "task-7", source: SOURCE },
  } as const;
  const waiting = atWork(chat, brief, [take("task-8")]);
  const reached = atWork(chat, brief, [take("task-8"), turnEnded(chat, 1), ...started(chat, 2)]);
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

const loginRefused = (conversation: ConversationId, ordinal: number): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(runId(conversation, ordinal), "run.prepare", 1),
  outcome: { kind: "failed", reason: "expired-login", refused: true },
});

const tryAgain = (conversation: ConversationId, ordinal: number): Command => ({
  _tag: "Send",
  text: "Try again.",
  continues: runId(conversation, ordinal),
});

// witness: apps/server/src/engine/domain/evolve.ts | taskId: own ? (taskIdFrom(body.from) ?? run.taskId) : run.taskId, → taskId: own ? (taskIdFrom(body.from) ?? null) : run.taskId,
it("ED-BRIEFAGAIN: After one or two refusals, Try again tells HQ the start once and gives the agent and lease the task, while other words do neither", () => {
  const chat = ConversationId.make("chat");
  const refused = [take("task-7"), loginRefused(chat, 1)];
  const once = play(chat, [
    ...refused,
    tryAgain(chat, 1),
    ...begun(chat, 2),
    leased("copy-1", "work-1"),
  ]);
  expect(leaseTasks(once.effects)).toMatchObject([{ payload: { taskId: "task-7" } }]);
  const twice = play(chat, [
    ...refused,
    tryAgain(chat, 1),
    loginRefused(chat, 2),
    tryAgain(chat, 2),
    ...begun(chat, 3),
  ]);
  expect(twice.state.takes).toMatchObject([
    { taskId: "task-7", state: "chapter", title: SOURCE.title },
  ]);
  const typed = play(chat, [...refused, { _tag: "Send", text: "Hello." }, ...begun(chat, 2)]);
  const heard = ({ effects }: { readonly effects: ReadonlyArray<EffectDraft> }) => ({
    starts: starts(effects),
    told: chapterTaskIds(effects),
  });
  const begunOnce = {
    starts: [{ taskId: "task-7", conversationId: "chat" }],
    told: ["task-7"],
  };
  expect({ once: heard(once), twice: heard(twice), typed: heard(typed) }).toEqual({
    once: begunOnce,
    twice: begunOnce,
    typed: { starts: [], told: [null] },
  });
});

// witness: apps/server/src/engine/domain/takeTable.ts | number ?? (goesOn ? take.number : undefined) → undefined
it("ED-TAKENUMBER: Try again tells HQ the start with the number its task's brief came with, and a brief without one names none; breaks: HQ cannot tell which take of the task began", () => {
  const chat = ConversationId.make("chat");
  const toldOf = (brief: Command) =>
    starts(
      play(chat, [brief, loginRefused(chat, 1), tryAgain(chat, 1), ...begun(chat, 2)]).effects,
    );
  const start = { taskId: "task-7", conversationId: "chat" };
  expect([
    toldOf({ ...take("task-7"), takenFromHq: true, take: 41 }),
    toldOf({ ...take("task-7"), takenFromHq: true }),
  ]).toEqual([[{ ...start, take: 41 }], [start]]);
});

// witness: apps/server/src/engine/domain/decide.taskChange.ts | take.briefSeq <= run.sinceSeq → true
it("ED-BRIEFPUTBACK: After Put back, Try again names no task, binds no task to the lease and reports no start, even if a fresh take arrives while it waits", () => {
  const chat = ConversationId.make("chat");
  const refused = [
    take("task-1"),
    ...begun(chat, 1),
    turnEnded(chat, 1),
    take("task-7"),
    loginRefused(chat, 2),
  ];
  const putBack: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 2) };
  const acquires = [...started(chat, 3), leased("copy-1", "work-1")];
  const before = play(chat, [...refused, putBack, tryAgain(chat, 2), ...acquires]);
  const retaken = play(chat, [
    ...refused,
    putBack,
    tryAgain(chat, 2),
    { ...take("task-7"), takenFromHq: true },
    ...acquires,
  ]);
  expect(retaken.state.takes.at(-1)).toMatchObject({ taskId: "task-7", state: "taken" });
  const kept = {
    refused: [],
    starts: [{ taskId: "task-1", conversationId: "chat" }],
    told: ["task-1", null],
    leases: [null],
    leaseTold: [],
  };
  expect(
    [before, retaken].map(({ effects, state, refused }) => ({
      refused,
      starts: starts(effects),
      told: chapterTaskIds(effects),
      leases: state.leases.map(({ taskId }) => taskId),
      leaseTold: effects.filter(({ kind }) => kind === "lease.task"),
    })),
  ).toEqual([kept, kept]);
});

// witness: apps/server/src/engine/domain/takeTable.ts | briefSeq: goesOn ? take.briefSeq : briefSeq, → briefSeq,
it("ED-WORDKEEPSTASK: A word said on a task while its run is at work leaves the run its task, so a lease the run then takes is bound to it; breaks: a person's follow-up strips the running work of its task, and its Draft belongs to none", () => {
  const chat = ConversationId.make("chat");
  const word: Command = {
    _tag: "Send",
    text: "Also the footer.",
    from: {
      kind: "task-message",
      taskId: "task-7",
      message: { id: "comment:7", from: "comment", author: "ben", text: "Also the footer." },
    },
  };
  const { state, refused } = play(chat, [
    take("task-7"),
    ...begun(chat, 1),
    word,
    leased("copy-1", "work-1"),
  ]);
  expect({ refused, leases: state.leases.map(({ taskId }) => taskId) }).toEqual({
    refused: [],
    leases: ["task-7"],
  });
});

// witness: apps/server/src/engine/domain/takeTable.ts | ...takes.filter((each) => each.taskId !== taskId), → ...takes,
it("ED151: A task taken into a conversation under way joins the tasks taken into it from the Take on, queued or not, and a task taken into it again comes last, listed once; breaks: a Take into the Mate's main conversation is refused, a queued Take is stranded, or a task taken twice stands twice on its conversation's row", () => {
  const conversationId = ConversationId.make("ana-chat");
  const chat = atWork(conversationId, { _tag: "Send", text: "Cache the menu." }, [
    take("task-7"),
    take("task-8"),
    { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(conversationId, 2) },
    { ...take("task-7"), takenFromHq: true },
  ]);
  expect({
    takenTasks: chat.state.takes.map(({ taskId }) => taskId),
    refused: chat.refused,
  }).toEqual({
    takenTasks: ["task-8", "task-7"],
    refused: [],
  });
});

/** The Board task id each send of `effects` tells the agent its turn's chapter stands in. */
const chapterTaskIds = (effects: ReadonlyArray<EffectDraft>) =>
  effects
    .filter((effect) => effect.kind === "provider.send")
    .map(
      (effect) => /\(id ([^)]+)\)/u.exec((effect.payload as { text: string }).text)?.[1] ?? null,
    );

// witness: apps/server/src/engine/domain/decide.taskChange.ts | const chapter = chapterOf(takesOnSend(state, run)); → const chapter = run.taskId === null ? undefined : chapterOf(takesOnSend(state, run));
it("ED187: Each turn of a taken task's chapter tells the agent that task's id, from its brief's turn until another task's brief reaches the agent, however many turns later; a turn before the conversation's first Take, and every turn of the Mate's tasks conversation, names none; breaks: a Draft opened for unrelated work after a task's answer is linked to that task, or a Draft doing the task's work, opened many turns after its brief, never names it", () => {
  const chat = ConversationId.make("ana-chat");
  const follow = (text: string): Command => ({ _tag: "Send", text });
  const conversation = atWork(chat, follow("Look at the menu."), [
    take("task-7"),
    turnEnded(chat, 1),
    ...started(chat, 2),
    turnEnded(chat, 2),
    follow("Tidy the readme."),
    ...started(chat, 3),
    turnEnded(chat, 3),
    take("task-8"),
    ...started(chat, 4),
    turnEnded(chat, 4),
    follow("Open the Draft now."),
    ...started(chat, 5),
  ]);
  // More turns than the conversation keeps ended runs: the brief's run has left the state.
  const later = Array.from({ length: KEPT_ENDED_RUNS + 1 }, (_, index) => [
    follow(`Go on with step ${String(index + 1)}.`),
    ...started(chat, index + 3),
    turnEnded(chat, index + 3),
  ]).flat();
  const long = atWork(chat, follow("Look at the menu."), [
    take("task-7"),
    turnEnded(chat, 1),
    ...started(chat, 2),
    turnEnded(chat, 2),
    ...later,
  ]);
  const tasks = atWork(ConversationId.make("tasks"), take("task-8"), [], {
    kind: "task",
    taskId: "task-8",
  });
  expect({
    conversation: chapterTaskIds(conversation.effects),
    long: chapterTaskIds(long.effects).at(-1),
    tasks: chapterTaskIds(tasks.effects),
  }).toEqual({
    conversation: [null, "task-7", "task-7", "task-8", "task-8"],
    long: "task-7",
    tasks: [null],
  });
});

// witness: apps/server/src/engine/domain/evolve.ts | return { ...state, takes: takeReleased(state.takes, event.taskId) }; → return state;
it("ED188: A taken task HQ stops or puts back ends its chapter: later turns name no task until a task's brief, the same task's again included, reaches the agent, and a stop of a task other than the chapter's leaves the chapter as it is; breaks: the agent names on its Draft a task that is no longer its Mate's, and HQ refuses to open the Draft", () => {
  const chat = ConversationId.make("ana-chat");
  const follow = (text: string): Command => ({ _tag: "Send", text });
  const release = (taskId: string, ordinal: number): Command => ({
    _tag: "ReleaseTaskTake",
    taskId,
    runId: runId(chat, ordinal),
  });
  const { effects } = atWork(chat, take("task-7"), [
    turnEnded(chat, 1),
    release("task-8", 1),
    follow("Check the footer."),
    ...started(chat, 2),
    turnEnded(chat, 2),
    release("task-7", 1),
    follow("Tidy the readme."),
    ...started(chat, 3),
    turnEnded(chat, 3),
    { ...take("task-7"), takenFromHq: true },
    ...started(chat, 4),
    turnEnded(chat, 4),
    follow("Open the Draft now."),
    ...started(chat, 5),
  ]);
  expect(chapterTaskIds(effects)).toEqual(["task-7", "task-7", null, "task-7", "task-7"]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (run.state !== "ended") stop(b, run.id); → if (run.state !== "ended" && run.startedAt === null) stop(b, run.id);
it("ED-RELEASESTOPS: A taken task HQ stops or puts back while its Mate is at work on it stops that turn, as the person's Stop would; breaks: the Mate works on and opens a Draft for a task the person took from it", () => {
  const chat = ConversationId.make("ana-chat");
  const { effects } = atWork(chat, take("task-7"), [
    { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 1) },
  ]);
  expect(
    effects.filter((effect) => effect.kind === "provider.interrupt").map(({ runId }) => runId),
  ).toEqual([runId(chat, 1)]);
});

const checksFinished = (chat: ConversationId, ordinal: number): Command => ({
  _tag: "ProviderSignals",
  sessionId: s1,
  signals: [
    {
      kind: "work-upserted",
      work: "checks",
      origin: runId(chat, ordinal) as string as TurnHandle,
      workKind: "shell",
      status: "completed",
      betweenTurns: true,
    },
  ],
});

const ownTurn: Command = {
  _tag: "ProviderSignals",
  sessionId: s1,
  signals: [
    { kind: "turn-started", turn: "own" as TurnHandle, origin: "self", providerTurnId: "own" },
  ],
};

// witness: apps/server/src/engine/domain/decide.send.ts | trigger.cause === "self" && run.taskId === taskId → trigger.cause === "self" && run.taskId !== taskId
it("ED-RELEASESELF: Putting a task back interrupts the agent's own turn only when it carries that take", () => {
  const chat = ConversationId.make("chat");
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 2) };
  const brief = take("task-7");
  const rows = [
    {
      steps: [...started(chat, 2), turnEnded(chat, 2), checksFinished(chat, 2)],
      interrupts: [runId(chat, 3)],
    },
    { steps: [loginRefused(chat, 2)], interrupts: [] },
  ];
  for (const { steps, interrupts } of rows) {
    const { effects, state } = atWork(chat, { _tag: "Send", text: "Hello." }, [
      turnEnded(chat, 1),
      brief,
      ...steps,
      ownTurn,
      release,
    ]);
    expect(state.runs[runId(chat, 3)]?.joins).toBe(runId(chat, 2));
    expect(
      effects.filter((effect) => effect.kind === "provider.interrupt").map(({ runId }) => runId),
    ).toEqual(interrupts);
  }
});

const scheduled = (
  chat: ConversationId,
  ordinal: number,
  recurring: boolean,
  job = "job1",
  cron = "0 * * * *",
): Command => ({
  _tag: "ProviderSignals",
  sessionId: s1,
  signals: [
    {
      kind: "item-closed",
      turn: runId(chat, ordinal) as string as TurnHandle,
      key: job,
      body: {
        kind: "call",
        step: "tool",
        tool: { name: "CronCreate" },
        words: null,
        state: "done",
        endedAt: T0,
      },
      data: {
        toolName: "CronCreate",
        input: { cron, prompt: "Look again", recurring },
        result: {
          content: `Scheduled ${recurring ? "recurring job" : "one-shot task"} ${job} (hourly)`,
        },
      },
    },
  ],
});

// witness: apps/server/src/engine/domain/decide.signals.ts | live.trigger.kind !== "wake" → live.trigger.kind !== "wake" && !live.personBody?.from
it("ED-TASKNOREPLY: A task brief its agent answers with no words says so in the conversation", () => {
  const chat = ConversationId.make("chat");
  const { state, notes } = atWork(chat, { _tag: "Send", text: "Hello." }, [
    turnEnded(chat, 1),
    take("task-7"),
    ...started(chat, 2),
    turnEnded(chat, 2, "no_reply"),
  ]);
  expect(state.runs[runId(chat, 2)]?.end?.kind).toBe("completed");
  expect(notes).toEqual(["The agent finished without a reply."]);
});

// witness: apps/server/src/engine/domain/evolve.ts | return task === latest.taskId ? task : null; → return latest.taskId;
it("ED-RELEASEREMINDER: Putting a task back leaves an earlier one-shot reminder running whether it starts before or after release", () => {
  const chat = ConversationId.make("chat");
  const schedule = scheduled(chat, 1, false);
  const fire: Command = { _tag: "WakeFired", wakeId: wakeId(chat, "agent-schedule", "job1") };
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 2) };
  const rows = [
    [release, fire, ownTurn],
    [ownTurn, release, fire],
  ];
  for (const steps of rows) {
    const { state, effects, refused } = atWork(chat, { _tag: "Send", text: "Remind me." }, [
      schedule,
      turnEnded(chat, 1),
      take("task-7"),
      ...started(chat, 2),
      turnEnded(chat, 2),
      ...steps,
    ]);
    expect(refused).toEqual([]);
    expect(effects.filter((effect) => effect.kind === "provider.interrupt")).toEqual([]);
    expect(state.activeRunId).toBe(runId(chat, 3));
    expect(state.runs[runId(chat, 3)]).toMatchObject({ joins: runId(chat, 2), taskId: null });
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | wake.dueAt < next.dueAt → wake.dueAt > next.dueAt
it("ED-RELEASEOTHERREMINDER: A returned task's own recurring schedule leaves another job's reminder running", () => {
  const chat = ConversationId.make("chat");
  const fire: Command = { _tag: "WakeFired", wakeId: wakeId(chat, "agent-schedule", "job1") };
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 2) };
  for (const steps of [
    [release, fire, ownTurn],
    [ownTurn, release, fire],
  ]) {
    const { state, effects } = atWork(chat, { _tag: "Send", text: "Remind me." }, [
      scheduled(chat, 1, false),
      turnEnded(chat, 1),
      take("task-7"),
      ...started(chat, 2),
      scheduled(chat, 2, true, "job2", "0 0 1 1 *"),
      turnEnded(chat, 2),
      ...steps,
    ]);
    expect(effects.filter((effect) => effect.kind === "provider.interrupt")).toEqual([]);
    expect(state.runs[runId(chat, 3)]).toMatchObject({ joins: runId(chat, 2), taskId: null });
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | ? ownTurnTask(state, previousRun) → ? null
it("ED-RELEASEOWNSCHEDULE: Putting a task back stops the turn a schedule of that task's own run opens", () => {
  const chat = ConversationId.make("chat");
  const fire: Command = { _tag: "WakeFired", wakeId: wakeId(chat, "agent-schedule", "job1") };
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 2) };
  for (const recurring of [false, true]) {
    for (const steps of [
      [release, ownTurn],
      [release, fire, ownTurn],
      [ownTurn, release],
    ]) {
      const { effects } = atWork(chat, { _tag: "Send", text: "Hello." }, [
        turnEnded(chat, 1),
        take("task-7"),
        ...started(chat, 2),
        scheduled(chat, 2, recurring),
        turnEnded(chat, 2),
        ...steps,
      ]);
      expect(
        effects.filter((effect) => effect.kind === "provider.interrupt").map(({ runId }) => runId),
      ).toEqual([runId(chat, 3)]);
    }
  }
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | taskActedFor(b.state, b.run(joined.joins)) === null → taskActedFor(b.state, b.run(run)) === null
it("ED-RETAKESELF: A late turn of the released take stops before the new brief starts", () => {
  const chat = ConversationId.make("chat");
  const steps: ReadonlyArray<Command> = [
    turnEnded(chat, 1),
    { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 1) },
    { ...take("task-7"), takenFromHq: true, take: 2 },
    checksFinished(chat, 1),
    ownTurn,
  ];
  const { state, effects } = atWork(chat, take("task-7"), steps);
  expect(state.queue).toEqual([runId(chat, 2)]);
  expect(effects.filter((effect) => effect.kind === "provider.interrupt")).toMatchObject([
    { runId: runId(chat, 3) },
  ]);
  const resumed = atWork(chat, take("task-7"), [
    ...steps,
    {
      _tag: "ProviderSignals",
      sessionId: s1,
      signals: [
        {
          kind: "turn-ended",
          turn: "own" as TurnHandle,
          outcome: { kind: "completed" },
          source: "agent",
        },
      ],
    },
  ]);
  expect(resumed.state.activeRunId).toBe(runId(chat, 2));
});

// witness: apps/server/src/engine/domain/decide.send.ts | isUsageWake(trigger.cause) → trigger.cause === "usage-resume"
it("ED-RELEASEHELD: A taken task HQ stops or puts back while a usage limit holds its work, or once the limit's try goes on with it, starts no more; breaks: the Mate opens a Draft hours later for a task the person took from it", () => {
  const chat = ConversationId.make("ana-chat");
  const limited = (ordinal: number): Command => ({
    _tag: "ProviderSignals",
    sessionId: SessionId.make("s1"),
    signals: [
      {
        kind: "usage-limit",
        turn: runId(chat, ordinal) as string as TurnHandle,
        resetsAt: null,
        parks: false,
      },
    ],
  });
  const probe = (ordinal: number): Command => ({
    _tag: "WakeFired",
    wakeId: wakeId(chat, "usage-probe", runId(chat, ordinal)),
  });
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 1) };
  const held = atWork(chat, take("task-7"), [limited(1), release, probe(1)]);
  expect(held.state.runs[runId(chat, 1)]?.stopAsked).not.toBeNull();
  expect(held.state.runs[runId(chat, 2)]).toBeUndefined();
  const tried = atWork(chat, take("task-7"), [limited(1), probe(1), ...started(chat, 2), release]);
  expect(tried.state.runs[runId(chat, 2)]?.stopAsked).not.toBeNull();
  const heldAgain = atWork(chat, take("task-7"), [
    limited(1),
    probe(1),
    ...started(chat, 2),
    limited(2),
    release,
    probe(2),
  ]);
  expect(heldAgain.state.runs[runId(chat, 2)]?.stopAsked).not.toBeNull();
  expect(heldAgain.state.runs[runId(chat, 3)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.send.ts | (startsForPerson(trigger) && run.taskId === taskId) → (startsForPerson(trigger) && run.taskId !== taskId)
it("ED-RELEASERETRY: Putting a task back stops the Try again that works on its refused brief, queued, at work or gone on after a second refusal, and leaves a run of other words alone; breaks: the Mate works on a task the person took from it", () => {
  const chat = ConversationId.make("chat");
  const release: Command = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 1) };
  const refused = [take("task-7"), loginRefused(chat, 1)];
  const stopped = (ordinal: number, commands: ReadonlyArray<Command>) =>
    play(chat, [...commands, release]).state.runs[runId(chat, ordinal)]?.stopAsked != null;
  expect({
    queued: stopped(2, [...refused, tryAgain(chat, 1)]),
    atWork: stopped(2, [...refused, tryAgain(chat, 1), ...begun(chat, 2)]),
    twice: stopped(3, [
      ...refused,
      tryAgain(chat, 1),
      loginRefused(chat, 2),
      tryAgain(chat, 2),
      ...begun(chat, 3),
    ]),
    otherWords: stopped(2, [...refused, { _tag: "Send", text: "Hello." }, ...begun(chat, 2)]),
  }).toEqual({ queued: true, atWork: true, twice: true, otherWords: false });
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (run.taskId !== taskId) continue; → if (run.taskId === taskId) continue;
it("ED-RELEASEUNTOLD: A taken task HQ stops or puts back drops the start HQ has not heard yet, and another task's release leaves it; breaks: the old start reaches HQ after the task is taken again, which then counts as started before its brief arrives", () => {
  const chat = ConversationId.make("ana-chat");
  const owed = (taskId: string) =>
    Object.values(
      atWork(chat, take("task-7"), [{ _tag: "ReleaseTaskTake", taskId, runId: runId(chat, 1) }])
        .state.effects,
    ).filter(({ kind }) => kind === "task.started").length;
  expect([owed("task-8"), owed("task-7")]).toEqual([1, 0]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (b.state.queue.length > 0) return; → void 0;
it("ED-RELEASEWAITS: A taken task put back while a usage limit holds its work leaves another message waiting for the limit's try, which sends it and not the task; breaks: the message goes into the limit before it lifts", () => {
  const chat = ConversationId.make("ana-chat");
  const before: ReadonlyArray<Command> = [
    { _tag: "Send", text: "Look at the menu." },
    {
      _tag: "ProviderSignals",
      sessionId: SessionId.make("s1"),
      signals: [
        {
          kind: "usage-limit",
          turn: runId(chat, 1) as string as TurnHandle,
          resetsAt: null,
          parks: false,
        },
      ],
    },
    { _tag: "ReleaseTaskTake", taskId: "task-7", runId: runId(chat, 1) },
  ];
  const waits = atWork(chat, take("task-7"), before);
  expect(waits.state.runs[runId(chat, 1)]?.stopAsked).not.toBeNull();
  expect(waits.state.activeRunId).toBeNull();
  expect(waits.state.queue).toEqual([runId(chat, 2)]);
  const tried = atWork(chat, take("task-7"), [
    ...before,
    { _tag: "WakeFired", wakeId: wakeId(chat, "usage-probe", runId(chat, 1)) },
  ]);
  expect(tried.state.activeRunId).toBe(runId(chat, 2));
  expect(tried.state.runs[runId(chat, 3)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/takeTable.ts | if (take === undefined || TAKE_MOVES.sent[take.state] !== "chapter") return takes; → if (take === undefined) return takes;
it("ED-TAKE-TABLE: Every state of a take meets every event that befalls its task as the take table declares: its brief, a run of it reaching the agent, another task's run reaching the agent, and HQ releasing it; breaks: a rule outside the table moves a take, as a continuation of a released task's run naming that task to the agent again", () => {
  const chat = ConversationId.make("ana-chat");
  const look: Command = { _tag: "Send", text: "Look at the menu." };
  const release = (ordinal: number): Command => ({
    _tag: "ReleaseTaskTake",
    taskId: "task-7",
    runId: runId(chat, ordinal),
  });
  // A continuation of the conversation's first run carries its task without the brief.
  const continued = (next: number): ReadonlyArray<Command> => [
    {
      _tag: "ArmWake",
      kind: "restart-continuation",
      key: "resume",
      dueAt: T0,
      joins: runId(chat, 1),
      text: "Continue.",
    },
    { _tag: "WakeFired", wakeId: wakeId(chat, "restart-continuation", "resume") },
    ...started(chat, next),
  ];
  const ended = turnEnded(chat, 1);
  // Each cell: the conversation's first message, what brings task-7's take to the column's state,
  // then the event, all played on a first run at work.
  type Cell = readonly [Command, ReadonlyArray<Command>, ReadonlyArray<Command>];
  const cells: {
    readonly [E in TakeEvent]: { readonly [S in keyof (typeof TAKE_MOVES)[E]]: Cell };
  } = {
    briefed: {
      none: [look, [ended], [take("task-7")]],
      taken: [take("task-8"), [take("task-7")], [take("task-7")]],
      chapter: [take("task-7"), [ended], [take("task-7")]],
      released: [take("task-7"), [ended, release(1)], [take("task-7")]],
    },
    sent: {
      taken: [take("task-8"), [take("task-7")], [ended, ...started(chat, 2)]],
      chapter: [take("task-7"), [ended], continued(2)],
      released: [take("task-7"), [ended, release(1)], continued(2)],
    },
    overtaken: {
      taken: [look, [take("task-8"), take("task-7")], [ended, ...started(chat, 2)]],
      chapter: [take("task-7"), [ended], [take("task-8"), ...started(chat, 2)]],
      released: [take("task-7"), [ended, release(1)], [take("task-8"), ...started(chat, 2)]],
    },
    released: {
      taken: [take("task-8"), [take("task-7")], [release(2)]],
      chapter: [take("task-7"), [ended], [release(1)]],
      released: [take("task-7"), [ended, release(1)], [release(1)]],
    },
  };
  const states = ["none", "taken", "chapter", "released"] as const;
  const takeOf = (first: Command, rest: ReadonlyArray<Command>) => {
    const played = atWork(chat, first, rest);
    const state = played.state.takes.find(({ taskId }) => taskId === "task-7")?.state ?? "none";
    return played.refused.length > 0 ? `refused ${state}` : state;
  };
  const undeclared: Array<string> = [];
  const rows = (Object.keys(TAKE_MOVES) as ReadonlyArray<TakeEvent>).map((event) => [
    event,
    ...states.map((state) => {
      const moves = TAKE_MOVES[event] as Partial<Record<TakeState | "none", TakeState>>;
      const cell = (cells[event] as Partial<Record<TakeState | "none", Cell>>)[state];
      const declared = moves[state];
      if (declared === undefined && cell === undefined) return "-";
      if (cell === undefined) return `${declared ?? "-"}, never played`;
      const [first, before, then] = cell;
      const reached = takeOf(first, before);
      const seen = takeOf(first, [...before, ...then]);
      if (reached !== state || seen !== declared)
        undeclared.push(
          `${event} in ${state}: reached ${reached}, declared ${declared ?? "nothing"}, moved to ${seen}`,
        );
      return seen;
    }),
  ]);
  const table = [["event \\ take", ...states], ...rows];
  const widths = table[0]!.map((_, column) => Math.max(...table.map((row) => row[column]!.length)));
  console.log(
    [
      ...table.map((row) => row.map((cell, column) => cell.padEnd(widths[column]!)).join(" | ")),
      ...undeclared,
      `undeclared pairs: ${undeclared.length}`,
    ].join("\n"),
  );
  expect(undeclared).toEqual([]);
});

const loginChat = ConversationId.make("brief");
const original = runId(loginChat, 1);
const assigned = {
  _tag: "AssignAgent",
  agent: { instanceId: "first", driver: "claude", model: null, profile: { kind: "mate" } },
} as const;
const expired = [
  assigned,
  { ...take("task-7"), takenFromHq: true, take: 41 },
  {
    _tag: "EffectSettled",
    effectId: effectId(original, "run.prepare", 1),
    outcome: {
      kind: "failed",
      reason: "Sign in again.",
      refused: true,
      admission: { loginId: "claude-code", reason: "expired-login" },
    },
  },
] as const;
const resume = { _tag: "StartBriefAgain", runId: original, take: 41 } as const;
const hold = (held: boolean) => ({ _tag: "HoldForCrew", held }) as const;

// witness: apps/server/src/engine/domain/decide.runs.ts | { briefLogin: brief.loginId } → {}
it("ED-LOGIN-BRIEF: Signing in sends the refused brief on its own login and binds its task to the Draft", () => {
  expect(
    play(loginChat, [assigned, expired[1], loginRefused(loginChat, 1), resume]).refused,
  ).toEqual([3]);
  const { state, effects } = play(loginChat, [
    ...expired,
    resume,
    ...begun(loginChat, 2),
    leased("copy-1", "work-1"),
  ]);
  expect(effects.filter((e) => e.kind === "run.prepare").at(-1)?.payload).toMatchObject({
    briefLogin: "claude-code",
    principal: ana,
  });
  expect(state.runs[runId(loginChat, 2)]?.joins).toBe(original);
  expect(starts(effects)).toEqual([{ taskId: "task-7", conversationId: loginChat, take: 41 }]);
  expect(leaseTasks(effects)).toMatchObject([{ payload: { taskId: "task-7" } }]);
});

// witness: apps/server/src/engine/domain/loginBrief.ts | now >= run.endedAt + 86_400_000 → now > run.endedAt + 86_400_000
it("ED-LOGIN-LATER: New words, a different agent or a full day since refusal cancel the automatic retry even in the queue", () => {
  const day = 86_400_000;
  const retry = (delay: number) => play(loginChat, [...expired, resume], ana, delay - 1).refused;
  expect([retry(day - 1), retry(day)]).toEqual([[], [3]]);
  const other = { ...assigned, agent: { ...assigned.agent, instanceId: "second" } };
  expect(play(loginChat, [...expired, other, assigned, resume]).refused).toEqual([5]);
  const waiting = [...expired, hold(true), resume];
  for (const later of [{ _tag: "Send", text: "Something else." }, other] as const) {
    const { state } = play(loginChat, [...waiting, later, hold(false)]);
    expect(state.runs[runId(loginChat, 2)]?.end?.kind).toBe("stopped");
  }
  expect(
    play(loginChat, [...waiting, hold(false)], ana, day).state.runs[runId(loginChat, 2)]?.end?.kind,
  ).toBe("stopped");
});

// witness: apps/server/src/engine/domain/loginBrief.ts | take?.state !== "taken" → take === undefined
it("ED-LOGIN-OVER: Put back, Done, merge or a different take leave the old brief silent after sign-in", () => {
  const release = { _tag: "ReleaseTaskTake", taskId: "task-7", runId: original } as const;
  expect(play(loginChat, [...expired, release, resume]).refused).toEqual([4]);
  expect(play(loginChat, [...expired, { ...resume, take: 42 }]).refused).toEqual([3]);
  expect(
    play(loginChat, [...expired, hold(true), resume, release, hold(false)]).state.runs[
      runId(loginChat, 2)
    ]?.end?.kind,
  ).toBe("stopped");
});

// witness: apps/server/src/engine/domain/decide.send.ts | trigger: () => ({ kind: "wake", cause: SIGNED_IN_WAKE, wakeId: null }), → trigger: (itemId) => ({ kind: "person", itemId }),
it("ED-LOGIN-ITSELF: A brief that starts again after a sign-in says its own words and no message in its person's name; breaks: the conversation shows words nobody wrote", () => {
  const said = (steps: ReadonlyArray<Command>) => {
    const { state, effects } = play(loginChat, steps);
    return {
      words: effects.filter((e) => e.kind === "run.prepare").at(-1)?.payload,
      people: Object.values(state.runs).filter((run) => run.trigger.kind === "person").length,
      items: Object.keys(state.items).length,
    };
  };
  const before = said(expired);
  const { words, ...rest } = said([...expired, resume]);
  expect(rest).toEqual({ people: before.people, items: before.items });
  expect(JSON.stringify(words)).not.toContain("Try again");
  const { effects } = play(loginChat, [...expired, resume, ...begun(loginChat, 2)]);
  const sent = effects.filter((e) => e.kind === "provider.send").at(-1)?.payload;
  const first = play(loginChat, [assigned, expired[1], ...begun(loginChat, 1)]).effects;
  expect(sent).toMatchObject({
    text: (first.filter((e) => e.kind === "provider.send").at(-1)?.payload as { text: string })
      .text,
  });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | (afterSignIn(before) && before.startedAt === null); → false;
it("ED-LOGIN-REFUSED: Try again after the sign-in failed the brief once more still gives the agent the brief; breaks: the agent hears only Try again", () => {
  const { effects } = play(loginChat, [
    ...expired,
    resume,
    loginRefused(loginChat, 2),
    tryAgain(loginChat, 2),
    ...begun(loginChat, 3),
  ]);
  const sent = effects.filter((e) => e.kind === "provider.send").at(-1)?.payload;
  expect(JSON.stringify(sent)).toContain("Also the footer.");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | : run.sendAttempts > 0 → : false
it("ED-LOGIN-CUT: A brief started after a sign-in and cut by a restart before its agent read it goes again on the same login; breaks: the task stops and nobody is told", () => {
  const { state, effects } = play(loginChat, [
    ...expired,
    resume,
    ...begun(loginChat, 2),
    { _tag: "Recovered", bootId: BootId.make("boot"), cutEffects: [] },
  ]);
  expect(state.runs[runId(loginChat, 2)]?.end).toBeNull();
  const asked = effects.filter((e) => e.kind === "run.prepare" && e.runId === runId(loginChat, 2));
  expect(asked.map((e) => e.payload)).toMatchObject([
    { briefLogin: "claude-code" },
    { briefLogin: "claude-code" },
  ]);
});

// witness: apps/server/src/engine/domain/loginBrief.ts | other.joins === id && other.id !== retry?.id → false
it("ED-LOGIN-ONCE: A manual retry or the first sign-in consumes the automatic attempt even when stopped before admission", () => {
  for (const first of [resume, tryAgain(loginChat, 1)]) {
    const { refused, state } = play(loginChat, [
      ...expired,
      hold(true),
      first,
      resume,
      { _tag: "Stop", runId: runId(loginChat, 2) },
      resume,
    ]);
    expect(refused).toEqual([5, 7]);
    expect(state.nextRunOrdinal).toBe(3);
  }
});
