import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import {
  ConversationId,
  EnvironmentId,
  LeaseAlias,
  ItemId,
  McpServerName,
  RequestId,
  runId,
  ThreadId,
  TurnId,
  type McpServerAdd,
  type RunEnd,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";
import { rowKind } from "@t3tools/shared/conversationKind";
import { leaseMayBeOfApp } from "@t3tools/shared/hqChanges";
import { conversationOfBranch } from "@t3tools/shared/primaryConversation";
import {
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";
import { resolveThreadStatus } from "@t3tools/shared/threadStatus";

import {
  ViewUnreadable,
  type ConversationView,
  type MateEngineService,
  type ProposalCards,
  type ViewRequest,
  type ViewRun,
} from "../../engine/MateEngine.ts";
import { rowStateOf } from "../../engine/read/conversationRow.ts";
import { inertMateEngine } from "../../engine/testing/inertEngine.ts";
import {
  chatsSource,
  engineAttentionReads,
  engineChatOf,
  type EngineChat,
} from "../engineOverview.ts";
import { makeMcpSetUp, tellMcpSetUp } from "../mcp/mcpSetUp.ts";
import { TASKS_CONVERSATION_ID, taskConversationId } from "../ZeropsTasks.ts";
import { mateAttentionOf } from "../zeropsAttentionValue.ts";
import { mateOverviewOf } from "./zeropsHqOverview.ts";

const c = ConversationId.make("thread-main");
/** The conversation's id is its V1 thread's: the shells carry it as one. */
const thread = ThreadId.make(c);
const turn = (n: number) => TurnId.make(runId(c, n));
const ana = { kind: "person", subject: "zerops:ana" } as const;
const T = (iso: string) => Date.parse(iso);

const run = (n: number, patch: Partial<ViewRun> = {}): ViewRun => ({
  id: runId(c, n),
  ordinal: n,
  state: "running",
  trigger: { kind: "person", itemId: `${c}/r/${n}/i/1` as never },
  principal: ana,
  end: null,
  endSource: null,
  queuedAt: T("2026-10-07T10:00:00.000Z"),
  admittedAt: T("2026-10-07T10:00:01.000Z"),
  startedAt: T("2026-10-07T10:00:02.000Z"),
  endedAt: null,
  unresponsiveSince: null,
  ...patch,
});

const ended = (n: number, end: RunEnd): ViewRun =>
  run(n, { state: "ended", end, endSource: "agent", endedAt: T("2026-10-07T10:05:00.000Z") });

const view = (patch: Partial<ConversationView> = {}): ConversationView => ({
  conversationId: c,
  seq: 9,
  agent: {
    instanceId: "claudeAgent",
    driver: "claudeAgent",
    model: "m1",
    profile: { kind: "mate" },
  },
  archived: false,
  createdAt: T("2026-10-07T09:00:00.000Z"),
  updatedAt: T("2026-10-07T10:06:00.000Z"),
  activeRun: null,
  leases: [],
  queued: [],
  lastEnded: null,
  pausedUntil: null,
  openRequests: [],
  lastPerson:
    patch.lastPerson === undefined
      ? { text: "Deploy the api", at: T("2026-10-07T10:00:00.000Z") }
      : patch.lastPerson,
  // What the person typed: their latest message, unless a case says a page sent it.
  lastAsked:
    patch.lastAsked === undefined
      ? patch.lastPerson === undefined
        ? { text: "Deploy the api", at: T("2026-10-07T10:00:00.000Z") }
        : patch.lastPerson
      : patch.lastAsked,
  // The latest ask whoever made it: the person's, unless a case says another Mate asked since.
  latestAsk:
    patch.latestAsk !== undefined
      ? patch.latestAsk
      : patch.lastAsked === undefined
        ? patch.lastPerson === undefined
          ? { text: "Deploy the api", at: T("2026-10-07T10:00:00.000Z") }
          : patch.lastPerson
        : patch.lastAsked,
  awaits: [],
  lastAgent: { text: "On it.", at: T("2026-10-07T10:04:00.000Z") },
  liveCall: null,
  background: null,
  about: [],
  ...patch,
});

const request = (ask: ViewRequest["ask"]): ViewRequest => ({
  id: RequestId.make("q1"),
  runId: runId(c, 1),
  at: T("2026-10-07T10:03:00.000Z"),
  ask,
  answerable: true,
});

const auth: ZeropsAgentAuthSnapshot = { agents: [], logins: [] } as never;
const identity = { environmentId: "env-1", serverVersion: "0.14.31" } as never;
const overviewOf = (threads: ReadonlyArray<EngineChat>) =>
  mateOverviewOf({ identity, threads, conversations: [], auth, crew: undefined });

const liveEngine = (views: ReadonlyArray<ConversationView>): MateEngineService => ({
  ...inertMateEngine,
  conversations: Effect.succeed({ views, unread: [], complete: true }),
  conversation: (id) => Effect.succeed(views.find((one) => one.conversationId === id)),
  changes: Stream.make(c),
});

const source = { environmentId: EnvironmentId.make("env-1"), epoch: 3, incarnation: "i" };

// witness: apps/server/src/zerops/engineOverview.ts | const again = request.reopenedAt === undefined ? "" : → const again = request.reopenedAt !== undefined ? "" :
it("HO-ASKAGAIN: A question opened again goes to HQ under a new id, and one still waiting keeps its own; breaks: HQ rings nobody for a question whose answer was lost", () => {
  const question = request({ kind: "question", questions: [], dismissible: true });
  const askOf = (one: ViewRequest) =>
    engineChatOf(view({ activeRun: run(1, { state: "waiting" }), openRequests: [one] })).ask;
  assert.equal(askOf(question), "q1");
  assert.equal(askOf({ ...question, reopenedAt: 12 }), "q1@12");
});

// witness: apps/server/src/zerops/engineOverview.ts | hasPendingApprovals: approval, → hasPendingApprovals: approval && view.activeRun !== null,
it("HO45: HQ's digest and the V1 shell carry the engine row's state, with a plan ask carried as V1 input; breaks: a helper's approval disappears when the turn that asked ends", () => {
  const failed = ended(1, { kind: "failed", reason: "Model not found.", next: null });
  const done = ended(1, { kind: "completed" });
  const rows: ReadonlyArray<
    readonly [Partial<ConversationView>, string | null, string | null, string, string?]
  > = [
    [{}, null, null, "idle"],
    [
      { activeRun: run(1, { state: "sending", startedAt: null }) },
      "starting",
      "running",
      "working",
    ],
    [{ activeRun: run(1) }, "running", "running", "working"],
    [
      {
        lastEnded: done,
        openRequests: [request({ kind: "approval", requestKind: "command", detail: "rm" })],
      },
      "ready",
      "completed",
      "approval",
    ],
    [
      {
        activeRun: run(1, { state: "waiting" }),
        openRequests: [request({ kind: "question", questions: [], dismissible: true })],
      },
      "running",
      "running",
      "input",
    ],
    [
      {
        activeRun: run(1, { state: "waiting" }),
        openRequests: [request({ kind: "plan", planItemId: ItemId.make("plan-1") })],
      },
      "running",
      "running",
      "planReady",
      "input",
    ],
    [{ lastEnded: failed, background: "working" }, "ready", "error", "working"],
    [{ lastEnded: done, runDue: true }, "ready", "completed", "working"],
    [{ lastEnded: done }, "ready", "completed", "idle"],
    [{ lastEnded: ended(1, { kind: "stopped", by: ana }) }, "ready", "interrupted", "idle"],
    [{ lastEnded: failed }, "error", "error", "failed"],
    [
      { lastEnded: ended(1, { kind: "usage-limit", resetsAt: null }), pausedUntil: "unknown" },
      "ready",
      "interrupted",
      "idle",
    ],
    [
      {
        lastEnded: ended(1, {
          kind: "cut-by-restart",
          continuedBy: null,
          notContinued: "a newer person message",
          words: "Fen restarted.",
        }),
      },
      "error",
      "interrupted",
      "failed",
    ],
  ];
  for (const [patch, session, latestTurn, kind, v1 = kind] of rows) {
    const chat = engineChatOf(view(patch));
    const { main, threads } = overviewOf([chat]);
    assert.deepStrictEqual(
      [
        main?.session?.status ?? null,
        main?.latestTurn?.state ?? null,
        threads.list[0]?.kind,
        rowKind(chat.state),
        resolveThreadStatus(chat.shell).kind,
      ],
      [session, latestTurn, kind, kind, v1],
    );
    assert.strictEqual(
      main?.session?.lastError ?? null,
      chat.state.kind === "failed" ? chat.state.errorLine : null,
    );
  }
});

// witness: apps/server/src/zerops/engineOverview.ts | pendingQuestion: state.kind === "waiting" ? lineOf(state.words ?? undefined) : null, → pendingQuestion: state.kind === "waiting" && view.activeRun !== null ? lineOf(state.words ?? undefined) : null,
it("HO19: A value asked of the person reads needs you on its conversation's shell and in the attention wherever the row waits on it, also after the turn that asked ended", () => {
  const rows: ReadonlyArray<Partial<ConversationView>> = [
    { activeRun: run(1, { state: "running" }) },
    { lastEnded: ended(1, { kind: "completed" }) },
  ];
  for (const patch of rows) {
    const asked = view({
      ...patch,
      openRequests: [
        request({
          kind: "vault",
          key: "STRIPE_SECRET_KEY",
          scope: { kind: "shared" },
          sensitive: true,
          reason: "Stripe charges cards.",
        }),
      ],
    });
    const row = rowStateOf(asked);
    const chat = engineChatOf(asked);
    assert.deepStrictEqual(
      [
        row.kind,
        row.kind === "waiting" ? row.on : null,
        chat.shell.hasPendingUserInput,
        chat.shell.pendingQuestion,
        resolveThreadStatus(chat.shell).kind,
        mateAttentionOf([chat], undefined, source).questions.length,
      ],
      ["waiting", "vault", true, "Can you add STRIPE_SECRET_KEY to the vault?", "input", 1],
    );
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | ask.dismissible && answerable && !reasked → ask.dismissible && answerable && reasked
it("HO-MESSAGEASK: If a turn finishes with a question still open and no work left, Needs you keeps the question until the person answers or dismisses it", () => {
  const question = request({
    kind: "question",
    questions: [{ id: "0", header: "Question", question: "Which region?", options: [] }],
    dismissible: true,
  });
  const lastEnded = ended(1, { kind: "completed" });
  const rows: ReadonlyArray<[Partial<ConversationView>, boolean]> = [
    [{ activeRun: run(1), openRequests: [question] }, true],
    [{ lastEnded, openRequests: [question] }, true],
    [{ lastEnded, background: "working", openRequests: [question] }, false],
    [{ lastEnded, openRequests: [{ ...question, answerable: false }] }, false],
    [{ lastEnded, openRequests: [] }, false],
  ];
  for (const [patch, waiting] of rows) {
    const chat = engineChatOf(view(patch));
    const { questions } = mateAttentionOf([chat], undefined, source);
    assert.deepStrictEqual(
      questions,
      waiting ? [{ threadId: thread, kind: "input", turnId: turn(1), id: question.id }] : [],
    );
  }
});

// witness: apps/server/src/zerops/engineOverview.ts | const personText = person === null ? null : userAskPreviewText(person); → const personText = person === null ? null : person.text;
it("HO20: HQ previews the person's ask and the agent's last words as V1's shell does, their markdown read and a picture's label never shown: words beside a picture read alone, and a picture alone reads as its count", () => {
  const plain = overviewOf([engineChatOf(view())]).main;
  assert.deepStrictEqual(plain?.latestUserMessagePreview, { text: "Deploy the api" });
  assert.deepStrictEqual(plain?.latestMessagePreview, { role: "assistant", text: "On it." });

  const people = [
    {
      person: {
        text: "[Picture 1]\nEngine check 9: what number is in the picture?",
        attachments: [{ type: "image", mimeType: "image/png" }],
      },
      said: "Engine check 9: what number is in the picture?",
    },
    {
      person: { text: "[Picture 1]", attachments: [{ type: "image", mimeType: "image/png" }] },
      said: "1 image",
    },
    { person: { text: "Deploy **the api**", attachments: [] }, said: "Deploy the api" },
  ];
  for (const { person, said } of people) {
    const lastPerson = { ...person, at: T("2026-10-07T10:05:00.000Z") };
    const main = overviewOf([engineChatOf(view({ lastPerson }))]).main;
    assert.deepStrictEqual(main?.latestUserMessagePreview, { text: said });
    assert.deepStrictEqual(main?.latestMessagePreview, { role: "user", text: said });
  }

  const lastAgent = { text: "The number is **42**.", at: T("2026-10-07T10:04:00.000Z") };
  const agent = overviewOf([engineChatOf(view({ lastAgent }))]).main;
  assert.deepStrictEqual(agent?.latestMessagePreview, {
    role: "assistant",
    text: "The number is 42.",
  });
});

// witness: packages/shared/src/messagePreview.ts | const words = messagePreviewText(line); → const words = line.trim() === "" ? null : line.trim();
it("HO21: HQ names a conversation by the first line of what the person typed that has words once its markdown is read, never by a page's request", () => {
  const typed = {
    text: "---\nStart two helpers (`sleep 25 && echo done` and **`exit 4`**)\nthen report",
    attachments: [],
    at: T("2026-10-07T10:05:00.000Z"),
  };
  const named = overviewOf([engineChatOf(view({ lastPerson: typed }))]).main;
  assert.strictEqual(named?.title, "Start two helpers (sleep 25 && echo done and exit 4)");

  const lastPerson = { text: "Open crew ports on appdev", at: T("2026-10-07T10:05:00.000Z") };
  const lastAsked = { text: "Build the tea catalog", at: T("2026-10-07T10:00:00.000Z") };
  const paged = overviewOf([engineChatOf(view({ lastPerson, lastAsked }))]).main;
  assert.strictEqual(paged?.title, "Build the tea catalog");
});

// witness: apps/server/src/zerops/engineOverview.ts | return question === undefined || rest !== "" ? rest : question; → return rest;
it("HO22: A task's agent asking a person is previewed by its words before the question, or by the question alone, never by the mark; in the tasks' one conversation only while its latest run is a task's", () => {
  const rows = [
    ["Two carts hold teas.\n\nQUESTION: Which one stays?", "Two carts hold teas."],
    ["QUESTION: Which one stays?", "Which one stays?"],
  ] as const;
  for (const [text, preview] of rows) {
    const shell = engineChatOf(
      view({
        conversationId: taskConversationId("task-1"),
        lastAgent: { text, at: T("2026-10-07T10:04:00.000Z") },
      }),
    );
    assert.strictEqual(shell.shell.latestMessagePreview?.text, preview);
  }

  const lastAgent = {
    text: "Two carts hold teas.\n\nQUESTION: Which one stays?",
    at: T("2026-10-07T10:04:00.000Z"),
  };
  // A person's run there is theirs: its words are read as they are.
  const ofPerson = engineChatOf(
    view({
      conversationId: TASKS_CONVERSATION_ID,
      lastEnded: ended(1, { kind: "completed" }),
      lastAgent,
    }),
  );
  assert.include(ofPerson.shell.latestMessagePreview?.text ?? "", "QUESTION:");
  const task = { kind: "task", taskId: "task-1" } as const;
  const ofTask = engineChatOf(
    view({
      conversationId: TASKS_CONVERSATION_ID,
      lastEnded: { ...ended(1, { kind: "completed" }), principal: task },
      lastAgent,
    }),
  );
  assert.strictEqual(ofTask.shell.latestMessagePreview?.text, "Two carts hold teas.");
});

// witness: apps/server/src/zerops/engineOverview.ts | ? view.activeRun !== null || view.queued.length > 0 → ? view.lastAsked !== null
it("HO23: The tasks' one conversation is titled by the task at work, and Tasks while none is", () => {
  const task = { kind: "task", taskId: "task-2" } as const;
  const lastAsked = {
    text: "#43 The teapot is missing\n\nYou have a task",
    at: T("2026-10-07T10:00:00.000Z"),
  };
  const working = engineChatOf(
    view({
      conversationId: TASKS_CONVERSATION_ID,
      activeRun: run(2, { principal: task }),
      lastAsked,
    }),
  );
  const idle = engineChatOf(
    view({
      conversationId: TASKS_CONVERSATION_ID,
      lastEnded: { ...ended(2, { kind: "completed" }), principal: task },
      lastAsked,
    }),
  );
  assert.deepStrictEqual(
    [working.shell.title, idle.shell.title],
    ["#43 The teapot is missing", "Tasks"],
  );
});

// witness: apps/server/src/zerops/engineOverview.ts | const crewmate = profile?.kind === "crewmate" ? profile : undefined; → const crewmate = profile?.kind === "crewmate" && view.activeRun === null ? profile : undefined;
it("HO24: A crewmate's conversation is never one of the person's chats in HQ's overview, and the crew digest names it, working while its run is on", () => {
  const crewmate = ConversationId.make("crew-main-backend-1");
  const threads = [
    engineChatOf(view()),
    engineChatOf(
      view({
        conversationId: crewmate,
        agent: {
          instanceId: "claudeAgent",
          driver: "claudeAgent",
          model: "m1",
          profile: { kind: "crewmate", id: "backend", name: "Backend" },
        },
        activeRun: run(1),
      }),
    ),
  ];
  const overview = mateOverviewOf({
    identity,
    threads,
    conversations: [],
    auth,
    crew: {
      status: "applied",
      crewmates: [
        {
          handle: "backend",
          displayName: "Backend",
          tint: "teal",
          kind: "writer",
          currentThreadId: crewmate,
          login: { id: "claudeAgent", label: "Claude" },
        },
      ],
      attention: [],
      board: { tasks: [] },
      run: null,
    } as never,
  });
  assert.deepStrictEqual(
    {
      chats: overview.threads.list.map((digest) => digest.id),
      crewmate:
        overview.crew.status === "applied"
          ? [overview.crew.crewmates[0]?.threadId, overview.crew.crewmates[0]?.threadKind]
          : undefined,
    },
    { chats: [thread], crewmate: [crewmate, "working"] },
  );
});

// witness: apps/server/src/zerops/engineOverview.ts | const held = view.pausedUntil !== null || view.archived; → const held = view.archived;
it("HO25: While a usage limit holds a waiting message, HQ shows the pause with its reset and the number of messages it holds, never working, also when the reset is unknown", () => {
  const known = engineChatOf(
    view({
      lastEnded: ended(1, { kind: "usage-limit", resetsAt: T("2026-10-07T15:00:00.000Z") }),
      queued: [run(2, { state: "queued", startedAt: null, admittedAt: null })],
      pausedUntil: T("2026-10-07T15:00:00.000Z"),
    }),
  );
  const main = overviewOf([known]).main;
  assert.deepStrictEqual(
    [resolveThreadStatus(known.shell).kind, main?.session?.status, main?.latestTurn?.state],
    ["idle", "ready", "interrupted"],
  );
  assert.deepStrictEqual(main?.usagePause, { resetsAt: "2026-10-07T15:00:00.000Z" });
  assert.strictEqual(known.shell.usagePause?.held, 1);

  const unknown = engineChatOf(
    view({
      lastEnded: ended(1, { kind: "usage-limit", resetsAt: null }),
      queued: [run(2, { state: "queued", startedAt: null, admittedAt: null })],
      pausedUntil: "unknown",
    }),
  );
  assert.strictEqual(resolveThreadStatus(unknown.shell).kind, "idle");
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | if (kind === "working") working += 1; → if (kind === "working" && !(state.kind === "working" && state.turnDue === true)) working += 1;
it("HO26: A turn due at a run's end, the agent's word on a value the person answered or its own turn on a finished job, counts as working in the attention, never as a result", () => {
  const rows: ReadonlyArray<Partial<ConversationView>> = [{ runDue: true }, { turnDue: true }];
  for (const patch of rows) {
    const chat = engineChatOf(view({ lastEnded: ended(1, { kind: "completed" }), ...patch }));
    const attention = mateAttentionOf([chat], undefined, source);
    assert.deepStrictEqual([attention.working, attention.results], [1, []]);
  }
});

// witness: apps/server/src/engine/read/conversationRow.ts | ${mateMessageVerb(from)} → answered
it.effect(
  "HO-NOANSWER: The conversation subject and overview title say when the sender did not answer",
  () =>
    Effect.gen(function* () {
      const from = { projectId: "p", projectName: "", mateName: "Sender" };
      for (const [end, verb, text] of [
        ["declined", "did not answer", "The sender was removed before it could answer."],
        ["answered", "answered", "The work is ready."],
      ] as const) {
        const latestAsk = {
          text,
          at: T("2026-10-07T10:05:00.000Z"),
          mateMessage: { id: "reply", kind: "answer", inReplyTo: "ask", from, end },
        } as const;
        const chats = chatsSource(liveEngine([view({ latestAsk })]), Effect.succeed(source));
        const { conversations, threads } = yield* chats.current;
        const title = `Sender ${verb}: ${text}`;
        assert.deepStrictEqual(
          [conversations[0]?.subject, threads[0]?.shell.title],
          [title, title],
        );
      }
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | if (view.archived || view.agent?.profile.kind === "crewmate") { → if (view.agent?.profile.kind === "crewmate") {
it.effect(
  "HO27: In mate mode the chats carry the engine's own rows of the person's conversations at the Mate's revision, an archived or a crewmate's conversation left out, and the engine's newest protocol",
  () =>
    Effect.gen(function* () {
      const archived = { ...view(), conversationId: ConversationId.make("gone"), archived: true };
      const chats = chatsSource(
        liveEngine([view({ activeRun: run(1) }), archived]),
        Effect.succeed(source),
      );
      const { threads, conversations: rows } = yield* chats.current;
      assert.strictEqual(threads[0]?.state, rows[0]?.state);
      assert.deepStrictEqual(
        rows.map((row) => [row.conversationId, row.state.kind, row.revision]),
        [[c, "working", { environmentId: "env-1", epoch: 3, seq: 9 }]],
      );
      assert.deepStrictEqual(chats.engine, { protocol: 1 });
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts |         view === undefined || view.archived →         view === undefined
it.effect(
  "HO28: The attention reads the engine's conversations as one project's chats: a request waits, keyed by its conversation, its run and its own id; an archived conversation is none, one that cannot be read is a failed read, and a moved record is its thread's event",
  () =>
    Effect.gen(function* () {
      const reads = engineAttentionReads(
        liveEngine([
          view({
            activeRun: run(1, { state: "waiting" }),
            openRequests: [request({ kind: "approval", requestKind: "command", detail: "rm" })],
          }),
        ]),
      );
      assert.isTrue(Option.isSome(yield* reads.project));
      const attention = mateAttentionOf(yield* reads.threadsOf(), undefined, source);
      assert.strictEqual(attention.mainThreadId, thread);
      assert.strictEqual(attention.waiting, 1);
      assert.deepStrictEqual(attention.questions, [
        { threadId: thread, kind: "approval", turnId: turn(1), id: "q1" },
      ]);

      const url = "https://github.com/acme/shop";
      const repos = engineAttentionReads(
        liveEngine([
          view({
            activeRun: run(1, { state: "waiting" }),
            openRequests: [request({ kind: "origin", url, repo: "shop", reason: null })],
          }),
        ]),
      );
      const [named] = mateAttentionOf(yield* repos.threadsOf(), undefined, source).repos ?? [];
      assert.deepInclude(named, { id: "q1", threadId: thread, on: "origin", repo: "shop", url });

      // The refusal of its last run stands while the next one works, dated by when that run began.
      const refusal = openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, true);
      const again = engineAttentionReads(
        liveEngine([
          view({
            lastEnded: ended(1, { kind: "failed", reason: refusal, next: null }),
            activeRun: run(2),
          }),
        ]),
      );
      assert.deepStrictEqual(
        mateAttentionOf(yield* again.threadsOf(), undefined, source).refusedKeys,
        [{ provider: OPENCODE_KEY_PROVIDERS[0]!.id, since: "2026-10-07T10:00:02.000Z" }],
      );

      const done = view({ lastEnded: ended(1, { kind: "completed" }) });
      const results = mateAttentionOf(
        yield* engineAttentionReads(liveEngine([done])).threadsOf(),
        undefined,
        source,
      ).results;
      assert.deepStrictEqual(results, [
        { threadId: thread, turnId: turn(1), completedAt: "2026-10-07T10:05:00.000Z" },
      ]);
      const archived = engineAttentionReads(liveEngine([{ ...done, archived: true }]));
      assert.isTrue(Option.isNone(yield* archived.thread(thread)));

      const unreadable = engineAttentionReads({
        ...liveEngine([view()]),
        conversation: (id) => Effect.fail(new ViewUnreadable({ conversationId: id })),
      });
      const failed = yield* Effect.result(unreadable.thread(thread));
      assert.strictEqual(Result.isFailure(failed) ? failed.failure._tag : null, "ViewUnreadable");

      const events = yield* Stream.runCollect(
        engineAttentionReads(liveEngine([view()])).domainEvents,
      );
      assert.deepStrictEqual([...events], [{ aggregateKind: "thread", aggregateId: c }]);
    }),
);

// witness: packages/shared/src/primaryConversation.ts | (leases ?? []).some((lease) => lease.branch === branch && mayBeOf(lease.repo)), → (leases ?? []).every((lease) => lease.branch === branch && mayBeOf(lease.repo)),
it("HO-NOTICE: A change's notice goes to the conversation the engine's shells show holding a lease of its branch in any repository of its application, one lease among several; a lease of another application's repository at the same HQ is not it; breaks: a notice about a Draft lands in the main chat instead of the Draft's", () => {
  const leased = (path: string, branch: string) => ({
    alias: LeaseAlias.make(`devpool-${path.length}`),
    pool: "devpool",
    branch,
    repo: `https://hq.example/git/org/${path}.git`,
  });
  const shell = (id: string, leases: ConversationView["leases"]) =>
    engineChatOf(view({ conversationId: ConversationId.make(id), leases })).shell;
  const main = shell("thread-main", []);
  const draft = shell("thread-draft", [
    leased("app-a/web", "mate/p/2"),
    leased("app-a/api", "mate/p/3"),
  ]);
  const elsewhere = shell("thread-elsewhere", [leased("app-b/web", "mate/p/3")]);
  // The notice names the repository the change was opened in, `web`; the Draft's conversation leases its `api`.
  const about = { appId: "app-a", repo: "web" };
  const notice = (repo: string | undefined) => leaseMayBeOfApp(repo, about);
  assert.strictEqual(
    conversationOfBranch([main, draft, elsewhere], "mate/p/3", notice)?.id,
    "thread-draft",
  );
  assert.isUndefined(conversationOfBranch([main, elsewhere], "mate/p/3", notice));
});

// witness: apps/server/src/zerops/engineOverview.ts | [...held.cards, ...cards] → [...cards]
it.effect(
  "HO-SENDS: The attention keeps a conversation's cards to send and the release it asks for while it works on, reading only what its record gained; breaks: the next turn takes a question that still waits for a Send off Needs you",
  () =>
    Effect.gen(function* () {
      const asked: Array<number> = [];
      const reads = engineAttentionReads({
        ...liveEngine([view()]),
        sendCards: (_id, after) => {
          asked.push(after);
          return Effect.succeed({
            cards:
              after === 0 ? [{ id: "p-1", to: "dispo", since: "2026-10-07T10:05:00.000Z" }] : [],
            ...(after === 0 ? { release: { id: "r-1", since: "2026-10-07T10:05:00.000Z" } } : {}),
            upTo: after + 5,
          });
        },
      });
      yield* reads.threadsOf();
      const later = yield* reads.thread(thread);
      assert.deepStrictEqual(asked, [0, 5]);
      assert.deepStrictEqual(
        Option.getOrUndefined(later)?.sends?.map(({ id }) => id),
        ["p-1"],
      );
      assert.strictEqual(Option.getOrUndefined(later)?.release?.id, "r-1");
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | setUp?.servers.has(server) || →
it.effect(
  "HO-PROPOSALS: The attention keeps a conversation's proposed changes across reads that fail, and leaves out a server to add once this Mate has it, reading its conversation again then; breaks: a card with nothing left to press asks the person for 14 days",
  () =>
    Effect.gen(function* () {
      const since = "2026-10-07T10:05:00.000Z";
      const card = (id: string) => ({ id, itemId: `i-${id}`, projectId: "shop", since });
      const cards: ProposalCards = {
        cards: new Map([
          ["i-1", { ask: { ...card("p-1"), kind: "env.set" as const } }],
          ["i-2", { ask: { ...card("p-2"), kind: "mcp.add" as const }, server: "linear" }],
          ["i-3", { ask: { ...card("p-3"), kind: "mcp.add" as const }, server: "figma" }],
        ]),
        upTo: 5,
      };
      let readable: ProposalCards | undefined = undefined;
      const mcp = yield* makeMcpSetUp;
      const reads = engineAttentionReads(
        {
          ...liveEngine([view()]),
          changes: Stream.empty,
          proposalCards: (_id, held) => Effect.succeed(readable ?? held),
        },
        mcp,
      );
      const ids = Effect.map(reads.thread(thread), (chat) =>
        Option.getOrUndefined(chat)?.proposals?.map(({ id }) => id),
      );
      assert.isUndefined(yield* ids);
      readable = cards;
      assert.deepStrictEqual(yield* ids, ["p-1", "p-2", "p-3"]);
      readable = undefined;
      yield* tellMcpSetUp(
        mcp,
        [{ name: McpServerName.make("linear") }],
        [
          {
            proposal: "p-3",
            name: McpServerName.make("figma"),
            state: "added",
          } as McpServerAdd,
        ],
      );
      const moved = yield* Stream.runCollect(Stream.take(reads.domainEvents, 1));
      assert.deepStrictEqual(
        [...moved].map(({ aggregateId }) => aggregateId),
        [thread],
      );
      assert.deepStrictEqual(yield* ids, ["p-1"]);
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | if (view.activeRun !== null || conversationAtWork(state)) return undefined; →
it.effect(
  "HO-RELEASESTANDS: A chat's release is asked for once the run that asked is over, since that run's end, and stays asked through the runs after it; breaks: the phone rings for a card the chat does not show yet, and again after each later turn",
  () =>
    Effect.gen(function* () {
      let now = view({ activeRun: run(1) });
      const reads = engineAttentionReads({
        ...liveEngine([]),
        conversation: () => Effect.sync(() => now),
        sendCards: () =>
          Effect.succeed({
            cards: [],
            release: { id: "r-1", since: "2026-10-07T10:03:00.000Z" },
            upTo: 5,
          }),
      });
      const release = Effect.map(
        reads.thread(thread),
        (chat) => Option.getOrUndefined(chat)?.release,
      );
      assert.isUndefined(yield* release);
      yield* TestClock.setTime(T("2026-10-07T10:05:01.000Z"));
      now = view({ lastEnded: ended(1, { kind: "completed" }) });
      const stands = { id: "r-1", since: "2026-10-07T10:05:01.000Z" };
      assert.deepStrictEqual(yield* release, stands);
      now = view({
        lastEnded: ended(1, { kind: "completed" }),
        activeRun: run(2, { startedAt: T("2026-10-07T10:06:00.000Z") }),
      });
      assert.deepStrictEqual(yield* release, stands);
      // A Mate that starts again in a later run lists it still: HQ rings for no ask it holds.
      const again = engineAttentionReads({
        ...liveEngine([now]),
        sendCards: () => Effect.succeed({ cards: [], release: { ...stands }, upTo: 5 }),
      });
      assert.strictEqual(Option.getOrUndefined(yield* again.thread(thread))?.release?.id, "r-1");
    }),
);

// witness: apps/server/src/zerops/engineOverview.ts | if (!ofRun && !held) return ask; → if (!ofRun) return ask;
it.effect(
  "HO-RELEASERESTS: A release asked for in a run that waits on a question, or whose background work wakes a further run, is asked for once the chat rests; breaks: the phone rings, and the press opens a chat whose card is hidden",
  () =>
    Effect.gen(function* () {
      let now = view({ activeRun: run(1, { state: "waiting" }) });
      const reads = engineAttentionReads({
        ...liveEngine([]),
        conversation: () => Effect.sync(() => now),
        sendCards: () =>
          Effect.succeed({
            cards: [],
            release: { id: "r-1", since: "2026-10-07T10:03:00.000Z" },
            upTo: 5,
          }),
      });
      const release = Effect.map(
        reads.thread(thread),
        (chat) => Option.getOrUndefined(chat)?.release,
      );
      assert.isUndefined(yield* release);
      now = view({ lastEnded: ended(1, { kind: "completed" }), background: "working" });
      assert.isUndefined(yield* release);
      const woken = { startedAt: T("2026-10-07T10:06:00.000Z") };
      now = view({ lastEnded: ended(1, { kind: "completed" }), activeRun: run(2, woken) });
      assert.isUndefined(yield* release);
      yield* TestClock.setTime(T("2026-10-07T10:07:01.000Z"));
      now = view({
        lastEnded: {
          ...ended(2, { kind: "completed" }),
          ...woken,
          endedAt: T("2026-10-07T10:07:00.000Z"),
        },
      });
      assert.deepStrictEqual(yield* release, { id: "r-1", since: "2026-10-07T10:07:01.000Z" });
    }),
);
