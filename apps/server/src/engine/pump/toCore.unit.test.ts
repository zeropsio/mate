import { expect, it } from "vite-plus/test";
import {
  ApprovalRequestId,
  EventId,
  ProviderDriverKind,
  ProviderItemId,
  type ProviderRuntimeEvent,
  requestId,
  SessionId,
  TurnId,
  type TurnHandle,
  userInputResolution,
  userInputSuperseded,
} from "@t3tools/contracts";

import type { ItemKey } from "../bridge/spi3.ts";
import { makeTranslator, translate } from "../bridge/translate.ts";
import { hostEvent, hostThread } from "../testing/pump/hostHarness.ts";
import { play, r, running, settled, signal, T } from "../testing/scene.ts";
import { mapToRuntimeEvents } from "../../provider/Layers/CodexAdapter.ts";
import {
  CODEX_APPROVAL_DECLINED,
  mcpElicitationDeclinedWords,
} from "../../provider/Layers/CodexSessionRuntime.ts";
import { makeToCore } from "./toCore.ts";

// witness: apps/server/src/provider/Layers/CodexAdapter.ts | if (lifecycle !== "item.completed") return undefined; → if (lifecycle === "item.updated") return undefined;
it("PU-CODEXCOMPACTION: The run counts each Codex compaction once when it completes. Breaks: a crewmate rotates its session too soon.", () => {
  const turn = T(1);
  const ids = { threadId: "t", turnId: "T1" };
  const notification = (method: string, time: object, id?: string, size?: number) =>
    mapToRuntimeEvents(
      {
        id: EventId.make(`${method}:${id ?? "thread"}`),
        kind: "notification",
        provider: ProviderDriverKind.make("codex"),
        threadId: hostThread,
        createdAt: "2026-12-22T00:00:00.000Z",
        method,
        ...(id === undefined
          ? {}
          : { turnId: TurnId.make(ids.turnId), itemId: ProviderItemId.make(id) }),
        payload:
          id === undefined ? ids : { ...ids, ...time, item: { type: "contextCompaction", id } },
      },
      hostThread,
      size,
    ).map((event) => ({ kind: "event", event }) as const);
  const start = notification("item/started", { startedAtMs: 0 }, "c");
  const end = notification("item/completed", { completedAtMs: 1 }, "c", 4_200);
  const second = [
    ...notification("item/started", { startedAtMs: 2 }, "d"),
    ...notification("item/completed", { completedAtMs: 3 }, "d"),
  ];
  const notice = notification("thread/compacted", {});
  for (const [events, sizes] of [
    [end, [4_200]],
    [start, []],
    [[...start, ...end], [4_200]],
    [[...end, ...start], [4_200]],
    [[...notice, ...end], [4_200]],
    [[...end, ...notice], [4_200]],
    [
      [...end, ...second],
      [4_200, undefined],
    ],
  ] as const) {
    const signals = translate({ driver: "codex", threadId: hostThread }, [
      { kind: "start", session: SessionId.make("s1"), from: "fresh" },
      { kind: "started" },
      { kind: "send", turn, mode: "new" },
      { kind: "sent", turn, nativeTurn: ids.turnId },
      ...events,
    ]);
    const core = makeToCore();
    const batch = signals.flatMap((each) => core.step(each, 0).signals);
    const scene = play([...running, signal(...batch)]);
    for (const tag of ["ItemOpened", "ItemClosed"]) {
      expect(scene.events.filter((event) => event._tag === tag)).toMatchObject(
        sizes.map(() => ({ body: { kind: "marker", marker: { kind: "compacted" } } })),
      );
    }
    expect(
      signals.flatMap((each) => (each.type === "context.compacted" ? [each.afterTokens] : [])),
    ).toEqual(sizes);
  }
});

// witness: apps/server/src/engine/bridge/translate.ts | turn?.native !== String(event.turnId) → turn === undefined
it("PU-PARK-RESET: Only a refusal of the open Claude turn parks it, until its own reset or for an unknown time", () => {
  const turn = "r1" as TurnHandle;
  const session = SessionId.make("s1");
  const blocked = { window: "5-hour", resetsAt: "2026-10-07T01:00:00.000Z" };
  const update = (turnId: string | undefined, payload: object) =>
    ({
      kind: "event",
      event: hostEvent("account.rate-limits.updated", {
        provider: "claudeAgent",
        turnId,
        payload: { limits: { windows: [] }, ...payload },
      }),
    }) as const;
  const reset = Date.parse(blocked.resetsAt);
  for (const known of [true, false]) {
    const refusal = update("T1", { refused: true, ...(known ? { blocked } : {}) });
    const steps = translate({ driver: "claudeAgent", threadId: hostThread }, [
      { kind: "start", session, from: "fresh" },
      { kind: "started" },
      { kind: "send", turn, mode: "new" },
      update(undefined, { blocked }),
      { kind: "sent", turn, nativeTurn: "T1" },
      update("other", { blocked, refused: true }),
      update("T1", { refused: false }),
      refusal,
      refusal,
    ]);
    const core = makeToCore();
    const limits = steps
      .flatMap((step) => core.step(step, 0).signals)
      .filter((signal) => signal.kind === "usage-limit");
    expect(limits).toEqual([
      { kind: "usage-limit", parks: false, window: "5-hour", resetsAt: reset },
      {
        kind: "usage-limit",
        parks: true,
        turn,
        ...(known ? { window: "5-hour" } : {}),
        resetsAt: known ? reset : null,
      },
    ]);
  }
});

const codexQuestion = (threadId: string, turnId: TurnId) => {
  const base = {
    provider: ProviderDriverKind.make("codex"),
    threadId: hostThread,
    createdAt: "2026-10-07T00:00:00.000Z",
  };
  const itemId = ProviderItemId.make("call");
  const question = {
    id: "manager",
    header: "Packages",
    question: "Which package manager?",
    options: [
      { label: "pnpm", description: "Use the lockfile" },
      { label: "npm", description: "Create a new lockfile" },
    ],
  };
  const ask = mapToRuntimeEvents(
    {
      ...base,
      id: EventId.make("ask"),
      kind: "request",
      method: "item/tool/requestUserInput",
      turnId,
      itemId,
      requestId: ApprovalRequestId.make("ask"),
      payload: { threadId, turnId, itemId, isBlocking: true, questions: [question] },
    },
    hostThread,
    undefined,
  );
  const exit = mapToRuntimeEvents(
    {
      ...base,
      id: EventId.make("exit"),
      kind: "session",
      method: "session/exited",
      message: "Codex App Server exited with code 1.",
    },
    hostThread,
    undefined,
  );
  return { ask, exit };
};

const questionBatch = (driver: "codex" | "claudeAgent" | "opencode") => {
  const bridge = makeTranslator({ driver, threadId: hostThread });
  const core = makeToCore();
  bridge.step({ kind: "start", session: SessionId.make("s1"), from: "fresh" });
  bridge.step({ kind: "started" });
  bridge.step({ kind: "send", turn: T(1), mode: "new" });
  bridge.step({ kind: "sent", turn: T(1), nativeTurn: "T1" });
  return (...events: ReadonlyArray<ProviderRuntimeEvent>) =>
    signal(
      ...events.flatMap((event) =>
        bridge.step({ kind: "event", event }).flatMap((step) => core.step(step, 0).signals),
      ),
    );
};

// witness: apps/server/src/engine/bridge/translate.ts | if (request.turn === turn && request.byHelper !== true) forgetRequest(request); → if (request.turn === turn && request.byHelper !== true) closeRequest(request, "cancelled");
it("PU-CRASHASK: If Codex exits, only an unanswered question returns for the person to answer by message", () => {
  const batch = questionBatch("codex");
  const { ask, exit } = codexQuestion("thread", TurnId.make("T1"));
  const asked = batch(...ask);
  const crashed = batch(...exit);
  const answer = (ordinal: number) => ({
    _tag: "Answer" as const,
    requestId: requestId(r(1), ordinal),
    answer: { answers: { manager: "pnpm" } },
    summary: "Answered",
  });
  const cut = play([...running, asked, crashed]);
  expect(cut.state.runs[r(1)]?.end?.kind).toBe("crashed");
  expect(Object.values(cut.state.requests)).toMatchObject([
    { answerable: true, dismissible: true },
  ]);
  expect(play([answer(2)], cut.state).state.runs[r(2)]?.personBody?.text).toBe(
    "Which package manager?\npnpm",
  );
  const taken = settled(requestId(r(1), 1), "provider.respond", { kind: "ok" });
  expect(play([...running, asked, answer(1), taken, crashed]).state.requests).toEqual({});
});

// witness: apps/server/src/engine/bridge/translate.ts | terminalReason === "process_exit" || said?.class === "process_exit" → terminalReason === "process_exit"
it("PU-ASKCUT: If Claude reports a process exit before its failed turn ends, the question survives the later session exit", () => {
  const batch = questionBatch("claudeAgent");
  const event = (type: string, fields: object) =>
    hostEvent(type, { provider: "claudeAgent", ...fields });
  const question = "Which package manager?";
  const turnId = "T1";
  const asked = batch(
    event("user-input.requested", {
      turnId,
      requestId: "ask",
      payload: { questions: [{ id: question, header: "Plan", question, options: [] }] },
    }),
  );
  const cut = batch(
    event("runtime.error", { turnId, payload: { class: "process_exit", message: "exit 137" } }),
    event("turn.completed", { turnId, payload: { state: "failed", errorMessage: "exit 137" } }),
  );
  const exit = batch(
    event("session.exited", { payload: { exitKind: "error", reason: "exit 137" } }),
  );
  const { state } = play([...running, asked, cut, exit]);
  expect(Object.values(state.requests)).toMatchObject([{ answerable: true, dismissible: true }]);
});

// witness: apps/server/src/engine/bridge/translate.ts | helper !== undefined || (turn !== undefined && turn.phase !== "open") → helper !== undefined
it("PU-HELPEREXIT: A question that a helper asks after the turn ends expires when its session exits", () => {
  const batch = questionBatch("codex");
  const { ask, exit } = codexQuestion("child", TurnId.make("T2"));
  const done = batch(
    hostEvent("turn.completed", { turnId: "T1", payload: { state: "completed" } }),
  );
  const { log, state } = play([...running, done, batch(...ask), batch(...exit)]);
  expect(log.filter((e) => e._tag === "RequestClosed")).toMatchObject([{ state: "expired" }]);
  expect(state.requests).toEqual({});
});

// witness: apps/server/src/engine/pump/toCore.ts | if (signal.afterTokens === undefined) lastContext = null; → if (signal.afterTokens === undefined) lastContext = undefined;
it("PU8: A compaction with no post-compaction token count clears the context reading until a later one; a reported post-compaction reading keeps the windows and compaction point. Breaks: an old large context is shown, or causes a second compaction, after the first made it small.", () => {
  const session = SessionId.make("s1");
  const turn = "r1" as TurnHandle;
  const header = { session, seq: 1 };
  const end = {
    ...header,
    type: "turn.ended",
    turn,
    outcome: { kind: "completed" },
    source: "agent",
  } as const;
  const unknown = makeToCore();
  unknown.step({ ...header, type: "usage.context", usage: { usedTokens: 320_000 } }, 0);
  const marker = unknown.step({ ...header, type: "context.compacted", turn }, 0);
  expect(marker.signals).toMatchObject([
    { kind: "item-closed", body: { kind: "marker", marker: { kind: "compacted" } } },
  ]);
  expect(unknown.step(end, 0).signals[0]).toMatchObject({ context: null });
  unknown.step({ ...header, type: "usage.context", usage: { usedTokens: 80_000 } }, 0);
  expect(unknown.step(end, 0).signals[0]).toMatchObject({ context: { usedTokens: 80_000 } });

  const known = makeToCore();
  known.step(
    {
      ...header,
      type: "usage.context",
      usage: { usedTokens: 90_000, autoCompactWindow: 400_000, autoCompactThreshold: 367_000 },
    },
    0,
  );
  known.step({ ...header, type: "context.compacted", turn, afterTokens: 90_000 }, 0);
  expect(known.step(end, 0).signals[0]).toMatchObject({ context: { usedTokens: 90_000 } });
  known.step({ ...header, type: "context.compacted", turn, afterTokens: 40_000 }, 0);
  expect(known.step(end, 0).signals[0]).toMatchObject({
    context: { usedTokens: 40_000, autoCompactWindow: 400_000, autoCompactThreshold: 367_000 },
  });
});

// witness: apps/server/src/engine/pump/toCore.ts | words: mcp ? null : (body.title ?? null), → words: body.title ?? null,
it("PU9: An MCP tool call's record carries no words from its driver's title, which names only its kind or its tool, while another call keeps the title its driver gave it; breaks: a running browser call's card reads \"MCP tool call\" instead of the page it checks", () => {
  const session = SessionId.make("s1");
  const turn = "r1" as TurnHandle;
  const core = makeToCore();
  const opened = (
    item: string,
    body: { readonly toolKind: "mcp_tool_call" | "collab_agent_tool_call"; readonly title: string },
    call: { readonly name: string; readonly rawName: string; readonly server?: string },
  ) =>
    core.step(
      {
        session,
        seq: 1,
        type: "item.upsert",
        turn,
        item: item as ItemKey,
        status: "running",
        body: { kind: "tool", toolKind: body.toolKind, title: body.title, call },
      },
      0,
    ).signals;
  expect(
    opened(
      "r1.i1",
      { toolKind: "mcp_tool_call", title: "MCP tool call" },
      { name: "zerops_browser", rawName: "mcp__zerops__zerops_browser", server: "zerops" },
    ),
  ).toMatchObject([{ kind: "item-opened", body: { kind: "call", words: null } }]);
  expect(
    opened(
      "r1.i2",
      { toolKind: "collab_agent_tool_call", title: "Review the change" },
      { name: "Task", rawName: "Task" },
    ),
  ).toMatchObject([{ kind: "item-opened", body: { kind: "call", words: "Review the change" } }]);
});

// witness: apps/server/src/engine/pump/toCore.ts | for (const ask of vaultWithdrawnOfCall(body)) → for (const ask of vaultWithdrawnOfCall(body).slice(0, 1))
it("PU-VAULTDELETED: One call that deletes several asked values settles each of their asks, and a call that stores a value empty settles none; breaks: a card stays open for a deleted value, or closes for one still empty", () => {
  const core = makeToCore();
  let seq = 0;
  const settledBy = (answer: object) =>
    core
      .step(
        {
          session: SessionId.make("s1"),
          seq: ++seq,
          type: "item.upsert",
          turn: "r1" as TurnHandle,
          item: `r1.i${seq}` as ItemKey,
          status: "completed",
          body: {
            kind: "tool",
            toolKind: "mcp_tool_call",
            title: "MCP tool call",
            call: {
              name: "zerops_env",
              rawName: "mcp__zerops__zerops_env",
              server: "zerops",
            },
            facts: { result: { toolName: "zerops_env", resultText: JSON.stringify(answer) } },
          },
        } as never,
        0,
      )
      .signals.filter((each) => each.kind.startsWith("vault-"));
  const shared = (key: string) => ({ key, scope: "shared" });
  expect(settledBy({ withdrawnAsks: [shared("API_KEY"), shared("SMTP_USER")] })).toEqual([
    { kind: "vault-withdrawn", key: "API_KEY", scope: { kind: "shared" } },
    { kind: "vault-withdrawn", key: "SMTP_USER", scope: { kind: "shared" } },
  ]);
  expect(settledBy({ stored: [{ key: "API_KEY", empty: true }], scope: "shared" })).toEqual([]);
  expect(settledBy({ stored: [{ key: "API_KEY" }], scope: "shared" })).toEqual([
    { kind: "vault-stored", keys: ["API_KEY"], scope: { kind: "shared" } },
  ]);
});

// witness: apps/server/src/engine/pump/toCore.ts | const woken = endedBetween.splice(0); → const woken: string[] = [];
it("PU-WOKEN-BY: A turn the agent opens itself names the agent's own work that ended since the last turn closed, in the order it ended, once; work that ended while a turn ran, a helper's own work, and what a turn the engine sent took in are never named; breaks: a woken run cannot say what woke it, or names a task the run before it took in", () => {
  const session = SessionId.make("s1");
  const core = makeToCore();
  let seq = 0;
  const step = (signal: object) => core.step({ session, seq: ++seq, ...signal } as never, 0);
  const work = (key: string, status: "running" | "completed", extra: object = {}) =>
    step({ type: "work.upsert", work: key, origin: "t1", kind: "shell", status, ...extra });
  const open = (turn: string, origin: "engine" | "self") =>
    step({ type: "turn.opened", turn, origin }).signals.find(
      (each) => each.kind === "turn-started",
    );
  const close = (turn: string) =>
    step({ type: "turn.ended", turn, outcome: { kind: "completed" }, source: "agent" });

  open("t1", "engine");
  for (const key of ["tests", "build", "lint", "mine"]) work(key, "running");
  work("helper-step", "running", { helper: "h1" });
  work("lint", "completed");
  close("t1");
  work("build", "completed");
  work("tests", "completed");
  work("helper-step", "completed", { helper: "h1" });
  expect(open("t2", "self")).toMatchObject({ origin: "self", wokenBy: ["build", "tests"] });
  close("t2");
  expect(open("t3", "self")).not.toHaveProperty("wokenBy");
  close("t3");
  work("mine", "completed");
  open("t4", "engine");
  close("t4");
  expect(open("t5", "self")).not.toHaveProperty("wokenBy");
});

// witness: apps/server/src/engine/pump/toCore.ts | if (item.status === "withdrawn") → if (item.status === "cut")
it("PU-WITHDRAWN: A text its agent withdrew closes in the record with no words and its kept whole text emptied, however long it streamed, while the reply that said them again keeps its own; breaks: a reply Codex abandoned on reconnecting stays above the real one as a finished reply", () => {
  const session = SessionId.make("s1");
  const turn = "r1" as TurnHandle;
  const text = (type: string, itemId: string, payload: object) =>
    ({ kind: "event", event: hostEvent(type, { turnId: "T1", itemId, payload }) }) as const;
  const draft = "The first half of a long reply. ".repeat(600);
  const signals = translate({ driver: "codex", threadId: hostThread }, [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn, mode: "new" },
    { kind: "sent", turn, nativeTurn: "T1" },
    text("item.started", "draft", { itemType: "assistant_message", status: "inProgress" }),
    text("content.delta", "draft", { streamKind: "assistant_text", delta: draft }),
    text("item.started", "reply", { itemType: "assistant_message", status: "inProgress" }),
    text("content.delta", "reply", { streamKind: "assistant_text", delta: "The whole reply." }),
    text("item.completed", "reply", { itemType: "assistant_message", status: "completed" }),
    text("item.completed", "draft", { itemType: "assistant_message", status: "withdrawn" }),
    {
      kind: "event",
      event: hostEvent("turn.completed", { turnId: "T1", payload: { state: "completed" } }),
    },
  ]);
  const core = makeToCore();
  const closed = signals.flatMap((signal) =>
    core
      .step(signal, 0)
      .signals.flatMap((each) =>
        each.kind === "item-closed"
          ? [{ key: each.key, body: each.body, detail: each.detail }]
          : [],
      ),
  );
  expect(closed).toMatchObject([
    { key: "r1.i2", body: { kind: "note", text: "The whole reply.", streaming: false } },
    { key: "r1.i1", body: { kind: "note", text: "", streaming: false }, detail: "" },
  ]);
});

// witness: apps/server/src/engine/pump/toCore.ts | else if (signal.forPerson === true) → else if (signal.forPerson === undefined)
it("PU-FORMDECLINED: An app's approval Mate declined because no button could answer it is a line in that turn's record saying so and what to do, while a driver's own warning stays out of it; breaks: the app is refused in the person's name and nobody tells them", () => {
  const session = SessionId.make("s1");
  const turn = "r1" as TurnHandle;
  const words = mcpElicitationDeclinedWords({
    mode: "form",
    message: "Allow it?",
    serverName: "Browser",
    threadId: "t1",
    requestedSchema: { type: "object", properties: {} },
  } as never);
  expect(words).toBe(
    "Browser asked for an approval Mate can't show in full, so it was declined. Allow it in the app itself or in Codex.",
  );
  const told = (method: string, message: string) =>
    mapToRuntimeEvents(
      {
        id: EventId.make(method),
        kind: "notification",
        provider: ProviderDriverKind.make("codex"),
        threadId: hostThread,
        createdAt: "2026-10-07T00:00:00.000Z",
        method,
        message,
        turnId: TurnId.make("T1"),
      },
      hostThread,
      undefined,
    ).map((event) => ({ kind: "event", event }) as const);
  const signals = translate({ driver: "codex", threadId: hostThread }, [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn, mode: "new" },
    { kind: "sent", turn, nativeTurn: "T1" },
    ...told("process/stderr", "a warning of its own"),
    ...told(CODEX_APPROVAL_DECLINED, words),
  ]);
  const core = makeToCore();
  const markers = signals.flatMap((signal) =>
    core
      .step(signal, 0)
      .signals.flatMap((each) =>
        each.kind === "item-closed" && each.body.kind === "marker"
          ? [{ turn: each.turn, marker: each.body.marker }]
          : [],
      ),
  );
  expect(markers).toEqual([{ turn, marker: { kind: "warning", reason: words } }]);
});

// witness: apps/server/src/engine/bridge/translate.ts | const into = bound.phase === "ended" ? owner.open : bound; → const into = bound;
it("PU-TAKENLATE: A message the driver took into a turn that ended before the driver said so runs as the next turn the driver opens, its own start or not, and ends with it; breaks: the message's run is bound to a turn already over, never ends, and the turn that answers it is the agent's own with no run", () => {
  const session = SessionId.make("s1");
  const first = "r1" as TurnHandle;
  const message = "r2" as TurnHandle;
  const turnEvent = (type: string, turnId: string, fields: object = {}) =>
    ({ kind: "event", event: hostEvent(type, { turnId, ...fields }) }) as const;
  const signals = translate({ driver: "claudeAgent", threadId: hostThread }, [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn: first, mode: "new" },
    { kind: "sent", turn: first, nativeTurn: "T1" },
    { kind: "send", turn: message, mode: "steer" },
    turnEvent("turn.completed", "T1", { payload: { state: "completed" } }),
    { kind: "sent", turn: message, nativeTurn: "T1" },
    turnEvent("turn.started", "T2", {
      raw: { source: "claude.sdk.message", method: "claude/synthetic-turn-start", payload: {} },
    }),
    turnEvent("turn.completed", "T2", { payload: { state: "completed" } }),
  ]);
  const told = signals.flatMap((signal) =>
    signal.type === "turn.opened"
      ? [`opened ${signal.turn} ${signal.origin}`]
      : signal.type === "turn.ended"
        ? [`ended ${signal.turn}`]
        : signal.type === "send.accepted"
          ? [`accepted ${signal.turn} ${signal.as}`]
          : [],
  );
  expect(told).toEqual([
    "opened r1 engine",
    "accepted r1 opened",
    "ended r1",
    "opened r2 engine",
    "accepted r2 opened",
    "ended r2",
  ]);
});

// witness: apps/server/src/engine/bridge/translate.ts | : (owner.pending.find((each) => each.takenLate !== true) ?? late); → : owner.pending[0];
it("PU-LATECLAIMS: A message taken late claims only a turn no other pending message could be: Claude's own start, which no message opens, or a turn with nothing else waiting; a message whose turn starts before the driver's word on it keeps its turn; breaks: on OpenCode the next person's message runs as the one taken late, which ends with that person's answer", () => {
  const session = SessionId.make("s1");
  const turnEvent = (type: string, turnId: string, fields: object = {}) =>
    ({ kind: "event", event: hostEvent(type, { turnId, ...fields }) }) as const;
  const synthetic = {
    raw: { source: "claude.sdk.message", method: "claude/synthetic-turn-start", payload: {} },
  };
  const done = { payload: { state: "completed" } };
  const rows = [
    {
      driver: "claudeAgent",
      // Claude runs the late message in a turn of its own start; the next message joins it.
      after: [
        turnEvent("turn.started", "T2", synthetic),
        { kind: "sent", turn: "n", nativeTurn: "T2" },
        turnEvent("turn.completed", "T2", done),
      ],
      told: ["opened m engine", "accepted m opened", "accepted n steered", "ended m"],
    },
    {
      driver: "opencode",
      // The next message's turn starts before its word; the late one runs in the turn after.
      after: [
        turnEvent("turn.started", "N1"),
        { kind: "sent", turn: "n", nativeTurn: "N1" },
        turnEvent("turn.completed", "N1", done),
        turnEvent("turn.started", "M1"),
        turnEvent("turn.completed", "M1", done),
      ],
      told: [
        "opened n engine",
        "accepted n opened",
        "ended n",
        "opened m engine",
        "accepted m opened",
        "ended m",
      ],
    },
  ] as const;
  for (const row of rows) {
    const signals = translate({ driver: row.driver, threadId: hostThread }, [
      { kind: "start", session, from: "fresh" },
      { kind: "started" },
      { kind: "send", turn: "r1" as TurnHandle, mode: "new" },
      { kind: "sent", turn: "r1" as TurnHandle, nativeTurn: "T1" },
      { kind: "send", turn: "m" as TurnHandle, mode: "steer" },
      turnEvent("turn.completed", "T1", done),
      { kind: "send", turn: "n" as TurnHandle, mode: "new" },
      { kind: "sent", turn: "m" as TurnHandle, nativeTurn: "T1" },
      ...row.after.map((input) =>
        input.kind === "sent" ? { ...input, turn: input.turn as TurnHandle } : input,
      ),
    ]);
    const told = signals.flatMap((signal) =>
      signal.type === "turn.opened" && signal.turn !== "r1"
        ? [`opened ${signal.turn} ${signal.origin}`]
        : signal.type === "turn.ended" && signal.turn !== "r1"
          ? [`ended ${signal.turn}`]
          : signal.type === "send.accepted" && signal.turn !== "r1"
            ? [`accepted ${signal.turn} ${signal.as}`]
            : [],
    );
    expect(told, row.driver).toEqual(row.told);
  }
});

// witness: apps/server/src/engine/bridge/translate.ts | return turn?.phase === "joined" ? turns.get(turn.joinedInto!)?.native : turn?.native; → return turn?.native;
it("PU-JOINEDNATIVE: A message the driver took into a turn still running (OpenCode) is known by that turn's own id, so its run is found by it and a Stop of it reaches that turn; breaks: a lease the agent takes in the turn a message joined binds an earlier run, and a Stop of that message never reaches the driver", () => {
  const session = SessionId.make("s1");
  const first = "r1" as TurnHandle;
  const message = "r2" as TurnHandle;
  const bridge = makeTranslator({ driver: "opencode", threadId: hostThread });
  const told = [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn: first, mode: "new" },
    { kind: "sent", turn: first, nativeTurn: "T1" },
    { kind: "send", turn: message, mode: "new" },
    { kind: "sent", turn: message, nativeTurn: "T1" },
  ].flatMap((input) => bridge.step(input as never));
  expect(
    told.find((signal) => signal.type === "send.accepted" && signal.turn === message),
  ).toMatchObject({
    as: "steered",
    into: first,
  });
  expect(bridge.nativeTurn(message)).toBe("T1");
});

// witness: apps/server/src/engine/pump/toCore.ts | ...(between ? { betweenTurns: true as const } : {}), → ...(openTurns.size === 0 ? { betweenTurns: true as const } : {}),
it("PU-BETWEEN: The agent's own work that ends while no turn of it is open says so, and work that ends in a turn (folded into it) or a helper's own work does not; breaks: a result the open turn already took waits for a turn of its own, and the agent's next own turn joins the wrong person's run", () => {
  const session = SessionId.make("s1");
  const core = makeToCore();
  let seq = 0;
  const step = (signal: object) => core.step({ session, seq: ++seq, ...signal } as never, 0);
  const ends = (key: string, extra: object = {}) =>
    step({
      type: "work.upsert",
      work: key,
      origin: "t1",
      kind: "shell",
      status: "completed",
      ...extra,
    }).signals.find((each) => each.kind === "work-upserted");
  step({ type: "turn.opened", turn: "t1", origin: "engine" });
  for (const key of ["folded", "between", "helper-step"]) {
    step({ type: "work.upsert", work: key, origin: "t1", kind: "shell", status: "running" });
  }
  expect(ends("folded")).not.toHaveProperty("betweenTurns");
  step({ type: "turn.ended", turn: "t1", outcome: { kind: "completed" }, source: "agent" });
  expect(ends("between")).toMatchObject({ betweenTurns: true });
  expect(ends("helper-step", { helper: "h1" })).not.toHaveProperty("betweenTurns");
});

// witness: apps/server/src/engine/bridge/translate.ts | method === "opencode/self-turn-start" → method === "opencode/self-run-start"
it("PU-OCOWNRUN: A run OpenCode starts by itself while a person's message is on its way is the agent's own turn, never that message's, and the message joins it once OpenCode takes it; breaks: the reply to a finished job's result is read as the answer to the person's message, whose run ends with it", () => {
  const session = SessionId.make("s1");
  const message = "m" as TurnHandle;
  const signals = translate({ driver: "opencode", threadId: hostThread }, [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn: message, mode: "new" },
    {
      kind: "event",
      event: hostEvent("turn.started", {
        turnId: "S1",
        raw: { source: "opencode.sdk.event", method: "opencode/self-turn-start", payload: {} },
      }),
    },
    { kind: "sent", turn: message, nativeTurn: "S1" },
    {
      kind: "event",
      event: hostEvent("turn.completed", { turnId: "S1", payload: { state: "completed" } }),
    },
  ]);
  const opened = signals.find((signal) => signal.type === "turn.opened");
  expect(opened).toMatchObject({ origin: "self" });
  expect(opened && "turn" in opened ? opened.turn : undefined).not.toBe(message);
  expect(signals.find((signal) => signal.type === "send.accepted")).toMatchObject({
    turn: message,
    as: "steered",
    into: opened && "turn" in opened ? opened.turn : undefined,
  });
});

// witness: apps/server/src/engine/bridge/translate.ts | if (method === "agy/caught-up" || method === "opencode/caught-up") return true; → if (method === "agy/caught-up") return true;
it("PU-OCCAUGHTUP: OpenCode's word at a turn's end that no finished job's result waits in its inbox tells the engine its agent took every result; breaks: a result two jobs handed over in one run waits for a turn that never comes, holding the session open", () => {
  const signals = translate({ driver: "opencode", threadId: hostThread }, [
    { kind: "start", session: SessionId.make("s1"), from: "fresh" },
    { kind: "started" },
    {
      kind: "event",
      event: hostEvent("session.state.changed", {
        payload: { state: "ready" },
        raw: { source: "opencode.sdk.event", method: "opencode/caught-up", payload: {} },
      }),
    },
  ]);
  expect(signals.map((signal) => signal.type)).toContain("agent.caught-up");
});

// witness: packages/contracts/src/providerRuntime.ts | UserInputSuperseded.make({ how: "superseded" }) → userInputResolution({})
it("PU-QUESTION-LAPSE: An OpenCode form still pending at turn end lapses, while a submitted empty form counts as an answer", () => {
  const native = { provider: "opencode", turnId: "T1" };
  const form = { ...native, requestId: "form" };
  const open = hostEvent("user-input.requested", {
    ...form,
    payload: {
      questions: [
        { id: "note", header: "Note", question: "Any notes?", options: [], multiSelect: false },
      ],
    },
  });
  const end = hostEvent("turn.completed", { ...native, payload: { state: "completed" } });
  const submitted = hostEvent("user-input.resolved", { ...form, payload: userInputResolution({}) });
  const pending = hostEvent("user-input.resolved", { ...form, payload: userInputSuperseded });
  for (const [first, second, state] of [
    [submitted, end, "answered"],
    [pending, end, "lapsed"],
    [end, submitted, "lapsed"],
    [end, pending, "lapsed"],
  ] as const) {
    const batch = questionBatch("opencode");
    const resolved = play([...running, batch(open, first)]);
    expect(resolved.log.filter((e) => e._tag === "RequestClosed")).toMatchObject([{ state }]);
    const late = play([batch(second)], resolved.state);
    expect(late.events.filter((e) => e._tag === "RequestClosed")).toEqual([]);
  }
});

// witness: apps/server/src/engine/pump/toCore.ts | ...(ask.options === undefined || ask.options.length === 0 ? {} : { options: ask.options }), → ...{},
it("PU-ASKSCOPE: An approval's record keeps the answers its agent offers with what each one reaches, and none where the agent named none; breaks: a person reads this session where the agent allows the whole workspace", () => {
  const session = SessionId.make("s1");
  const asked = (options?: ReadonlyArray<object>) =>
    makeToCore().step(
      {
        session,
        seq: 1,
        type: "request.opened",
        request: "q1",
        ask: {
          kind: "approval",
          requestType: "command_execution_approval",
          detail: "git push",
          ...(options === undefined ? {} : { options }),
        },
      } as never,
      0,
    ).signals[0];
  const wide = {
    decision: "acceptAlways",
    label: "Allow for workspace",
    warning: "Applies to other sessions.",
  };
  expect(asked([wide])).toMatchObject({ ask: { kind: "approval", options: [wide] } });
  expect(asked()).not.toHaveProperty("ask.options");
  expect(asked([])).not.toHaveProperty("ask.options");
});

// witness: apps/server/src/engine/bridge/translate.ts | ...(payload.appName === undefined ? {} : { appName: payload.appName }), → ...{},
it("PU-ASKAPP: The record of a Codex ask to use an app keeps the app's name beside its question; breaks: the conversation asks to give access to an app without saying which", () => {
  const session = SessionId.make("s1");
  const turn = "r1" as TurnHandle;
  const asked = mapToRuntimeEvents(
    {
      id: EventId.make("codex-ask"),
      kind: "request",
      provider: ProviderDriverKind.make("codex"),
      threadId: hostThread,
      createdAt: "2026-10-07T00:00:00.000Z",
      method: "mcpServer/elicitation/request",
      turnId: TurnId.make("T1"),
      requestId: "ask-1",
      payload: {
        mode: "form",
        message: "Allow it?",
        serverName: "browser",
        threadId: "t1",
        requestedSchema: { type: "object", properties: {} },
      },
    } as never,
    hostThread,
    undefined,
  ).map((event) => ({ kind: "event", event }) as const);
  const core = makeToCore();
  const opened = translate({ driver: "codex", threadId: hostThread }, [
    { kind: "start", session, from: "fresh" },
    { kind: "started" },
    { kind: "send", turn, mode: "new" },
    { kind: "sent", turn, nativeTurn: "T1" },
    ...asked,
  ]).flatMap((signal) =>
    core
      .step(signal, 0)
      .signals.flatMap((each) => (each.kind === "request-opened" ? [each.ask] : [])),
  );
  expect(opened).toMatchObject([{ kind: "approval", detail: "Allow it?", appName: "browser" }]);
});

// witness: apps/server/src/engine/bridge/translate.ts | if (text === "" || said) { → if (text === "") {
it("PU-PLAN: A plan an agent proposes with its own tool is its message in the record, whole, once and where it came, whichever way and however often its driver reports it, and what the agent says or does after it stays as it was; an empty plan says nothing, and the explanation of its step list stays a marker; breaks: the agent ends with 'the plan is in the plan tool for your review' and no plan stands anywhere", () => {
  const plan = "# Plan: dark mode\n\n1. Add the switch.\n2. Keep the choice.";
  const shorter = "# Plan: dark mode\n\n1. Add the switch.";
  const says = (id: string, delta: string) => [
    ["item.started", { itemId: id, payload: { itemType: "assistant_message" } }],
    ["content.delta", { itemId: id, payload: { streamKind: "assistant_text", delta } }],
    ["item.completed", { itemId: id, payload: { itemType: "assistant_message" } }],
  ];
  const proposes = (planMarkdown: string, call: string) => [
    [
      "turn.proposed.completed",
      { payload: { planMarkdown }, providerRefs: { providerItemId: call } },
    ],
  ];
  const streams = (delta: string) => [["turn.proposed.delta", { itemId: "p", payload: { delta } }]];
  const finishes = (planMarkdown: string) => [
    ["turn.proposed.completed", { itemId: "p", payload: { planMarkdown } }],
  ];
  const reads = [
    ["item.started", { itemId: "c", payload: { itemType: "command_execution" } }],
    ["item.completed", { itemId: "c", payload: { itemType: "command_execution" } }],
  ];
  const steps = [["turn.plan.updated", { payload: { plan: [], explanation: "Two steps left" } }]];
  const written: string[] = [];
  const recorded = (events: ReadonlyArray<ReadonlyArray<unknown>>) => {
    const turn = "r1" as TurnHandle;
    const core = makeToCore();
    const translated = translate({ driver: "claudeAgent", threadId: hostThread }, [
      { kind: "start", session: SessionId.make("s1"), from: "fresh" },
      { kind: "started" },
      { kind: "send", turn, mode: "new" },
      { kind: "sent", turn, nativeTurn: "T1" },
      ...[...events, ["turn.completed", { payload: { state: "completed" } }]].map(
        ([type, fields]) =>
          ({
            kind: "event",
            event: hostEvent(type as string, { turnId: "T1", ...(fields as object) }),
          }) as const,
      ),
    ]);
    written.push(
      ...translated.flatMap((each) => (each.type === "item.append" ? [each.stream] : [])),
    );
    const signals = translated.flatMap((signal) => core.step(signal, 0).signals);
    const order = signals.flatMap((each) => (each.kind === "item-opened" ? [each.key] : []));
    return signals
      .flatMap((each) => (each.kind === "item-closed" ? [each] : []))
      .toSorted((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
      .flatMap(({ body }) =>
        body.kind === "note"
          ? body.text === ""
            ? []
            : [`${body.answer ? "plan" : "words"}: ${body.text}`]
          : body.kind === "marker"
            ? [`marker: ${body.marker.reason}`]
            : [body.kind],
      );
  };
  const closing = "The plan is in the plan tool for your review.";
  const table = {
    "proposed, told by the message and by the permission": [
      ...says("a", "I looked around."),
      ...proposes(plan, "tu1"),
      ...proposes(plan, "tu1"),
      ...says("b", closing),
    ],
    "called again with the same plan": [...proposes(plan, "tu1"), ...proposes(plan, "tu2")],
    "called again with another plan": [...proposes(plan, "tu1"), ...proposes(shorter, "tu2")],
    "followed by a step": [...proposes(plan, "tu1"), ...reads],
    "streamed, then finished": [...streams("# Plan:"), ...finishes(plan), ...says("b", closing)],
    "streamed, then cut": streams("# Plan:"),
    "streamed, already said": [...proposes(plan, "tu1"), ...streams("# Plan:"), ...finishes(plan)],
    empty: [...proposes("  ", "tu1"), ...says("b", "No plan yet.")],
    "the step list's explanation": steps,
  };
  expect(
    Object.fromEntries(Object.entries(table).map(([row, events]) => [row, recorded(events)])),
  ).toEqual({
    "proposed, told by the message and by the permission": [
      "words: I looked around.",
      `plan: ${plan}`,
      `words: ${closing}`,
    ],
    "called again with the same plan": [`plan: ${plan}`],
    "called again with another plan": [`plan: ${plan}`, `plan: ${shorter}`],
    "followed by a step": [`plan: ${plan}`, "call"],
    "streamed, then finished": [`plan: ${plan}`, `words: ${closing}`],
    "streamed, then cut": ["plan: # Plan:"],
    "streamed, already said": [`plan: ${plan}`],
    empty: ["words: No plan yet."],
    "the step list's explanation": ["marker: Two steps left"],
  });
  // The chat follows a message's "text" while it is written, a plan's like any other.
  expect(new Set(written)).toEqual(new Set(["text"]));
});

// witness: apps/server/src/provider/Layers/CodexAdapter.ts | if (activityKind !== "interacted") return []; → if (activityKind !== "none") return [];
it("PU-CODEXHANDED: Words sent to a Codex helper say who sent them. Breaks: other work reaches a person's computer through their helper.", () => {
  const words = (byThreadId?: string) =>
    mapToRuntimeEvents(
      {
        id: EventId.make(`words:${byThreadId}`),
        kind: "notification",
        provider: ProviderDriverKind.make("codex"),
        threadId: hostThread,
        createdAt: "2026-12-30T00:00:00.000Z",
        method: "collabAgent/activity",
        payload: {
          agentThreadId: "child",
          activityKind: "interacted",
          ...(byThreadId === undefined ? {} : { byThreadId }),
        },
      },
      hostThread,
      undefined,
    );
  const says = questionBatch("codex");
  expect(says(...words())).toMatchObject({ signals: [{ kind: "work-handed", turn: T(1) }] });
  expect(says(...words("sender"))).toMatchObject({
    signals: [{ kind: "work-handed", turn: T(1), helper: expect.any(String) }],
  });
});
