import { expect, it } from "vite-plus/test";
import { requestId, SessionId } from "@t3tools/contracts";
import {
  ended,
  fired,
  note,
  opened,
  play,
  prepared,
  r,
  requestOpened,
  running,
  send,
  settled,
  signal,
  stop,
  T,
  T0,
  turnEnded,
  waiting,
} from "../testing/scene.ts";
import type { ItemActor, ItemBody } from "@t3tools/contracts";
import type { ProviderSignal } from "./command.ts";
import { localeLine } from "./told.ts";

// witness: apps/server/src/engine/domain/decide.effects.ts | ...(outcome.admission === undefined ? {} : { admission: outcome.admission }), → ...(outcome.admission === undefined ? {} : {}),
it("ED30: A run its admission refuses ends failed before anything of it ran, in admission's own words, naming the login the refusal was for", () => {
  const words = "Ana's Claude login is not yours to use.";
  const plain = play([send(), prepared(1, { kind: "failed", reason: words, refused: true })]);
  expect(plain.state.runs[r(1)]).toMatchObject({
    end: { kind: "failed", reason: words },
    endSource: "inferred-from-effect",
  });
  expect(plain.effects).toEqual([]);
  const login = play([
    send(),
    prepared(1, {
      kind: "failed",
      reason: "Claude's sign-in has expired.",
      refused: true,
      admission: { loginId: "claude-code", reason: "expired-login" },
    }),
  ]);
  expect(login.state.runs[r(1)]?.end).toMatchObject({
    kind: "failed",
    admission: { loginId: "claude-code", reason: "expired-login" },
  });
});

// witness: apps/server/src/engine/domain/decide.effects.ts | ...(outcome.forNow === true ? { forNow: true } : {}), → ...(outcome.forNow === true ? {} : {}),
it("ED111: A run its admission refuses only for now ends failed saying so, and one refused for good ends without that mark; breaks: another Mate's message fails where it should have waited, or waits a day on a refusal that will not lift.", () => {
  const reason = "Admission refused the run.";
  const temporary = play([
    send(),
    prepared(1, { kind: "failed", reason, refused: true, forNow: true }),
  ]);
  expect(temporary.state.runs[r(1)]?.end).toMatchObject({ kind: "failed", forNow: true });

  const permanent = play([send(), prepared(1, { kind: "failed", reason, refused: true })]);
  const end = permanent.state.runs[r(1)]?.end;
  expect(end).toMatchObject({ kind: "failed" });
  expect(end).not.toHaveProperty("forNow");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | updatePerson(b, run, delivery); → updatePerson(b, run, "unknown");
it("ED31: An admitted run is sending once its session opens and running once the provider accepts the send or its turn starts, and its message then reads delivered", () => {
  expect(play([send(), prepared(1), opened(1)]).state.runs[r(1)]?.state).toBe("sending");
  const accepted = play([...running]);
  expect(accepted.state.runs[r(1)]?.state).toBe("running");
  expect(accepted.events.find((e) => e._tag === "ItemUpdated")).toMatchObject({
    body: { kind: "person", delivery: { state: "delivered" } },
  });
  expect(
    play([
      send(),
      prepared(1),
      opened(1),
      signal({ kind: "turn-started", turn: T(1), origin: "engine", providerTurnId: "t1" }),
    ]).state.runs[r(1)]?.state,
  ).toBe("running");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (b.state.activeRunId !== null) return; → if (b.state.activeRunId !== null && b.state.queue.length === 0) return;
it("ED32: A message sent while a run is active queues behind it, and that run's end admits it", () => {
  const queued = play([...running, send("and also")]);
  expect(queued.state.runs[r(2)]?.state).toBe("queued");
  const finished = play([...running, send("next"), turnEnded]);
  expect(finished.state.runs[r(2)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | const next = foldQueued(b, head); → const next = head;
it("ED184: The person's messages queued behind a running turn go, once it ends, as one run whose turn carries them all in order and reads each delivered, while a task's brief queued among them keeps a run of its own; breaks: the agent answers the first message without the ones after it", () => {
  const sendOf = (scene: ReturnType<typeof play>) =>
    scene.effects.find((effect) => effect.kind === "provider.send")?.payload;
  const admitted = (scene: ReturnType<typeof play>) =>
    Object.values(scene.state.runs).filter((run) => run.state === "admitted");
  const three = [...running, send("one"), send("also two"), send("and three"), turnEnded];
  expect(admitted(play(three)).map((run) => run.id)).toEqual([r(4)]);
  expect(play(three).state.runs[r(2)]?.end).toEqual({ kind: "folded", into: r(4) });
  expect(play(three).state.runs[r(3)]?.end).toEqual({ kind: "folded", into: r(4) });
  expect(sendOf(play([...three, prepared(4)]))).toMatchObject({
    runId: r(4),
    text: "one\n\nalso two\n\nand three",
  });
  const started = play([...three, prepared(4), settled(r(4), "provider.send", { kind: "ok" })]);
  expect(
    started.events.flatMap((event) =>
      event._tag === "ItemUpdated" && event.body.kind === "person"
        ? [[event.runId, event.body.delivery.state]]
        : [],
    ),
  ).toEqual([
    [r(4), "delivered"],
    [r(2), "delivered"],
    [r(3), "delivered"],
  ]);

  const brief = [
    ...running,
    send("one"),
    send("the brief", { from: { kind: "task", taskId: "task-7" } }),
    send("two"),
    send("three"),
    turnEnded,
  ];
  expect(admitted(play(brief)).map((run) => run.id)).toEqual([r(2)]);
  expect(play(brief).state.queue).toEqual([r(3), r(4), r(5)]);
  expect(sendOf(play([...brief, prepared(2)]))).toMatchObject({ runId: r(2), text: "one" });
});

// witness: apps/server/src/engine/domain/evolve.ts | state: RUN_MOVES.RunWaiting.to, → state: RUN_MOVES.RunResumed.to,
it("ED33: A request makes its run wait, and an answer, or the provider closing the request, resumes it", () => {
  expect(play([...running, requestOpened()]).state.runs[r(1)]?.state).toBe("waiting");
  const answer = play([
    ...waiting,
    {
      _tag: "Answer",
      requestId: requestId(r(1), 1),
      answer: { decision: "accept" },
      summary: "Allowed",
    },
  ]);
  expect(answer.state.runs[r(1)]?.state).toBe("running");
  expect(answer.effects[0]?.kind).toBe("provider.respond");
  expect(
    play([...waiting, signal({ kind: "request-closed", key: "q1", state: "dismissed" })]).state
      .runs[r(1)]?.state,
  ).toBe("running");
});

// witness: apps/server/src/engine/domain/decide.effects.ts | endRun(b, run, end, "inferred-from-effect", undefined, facts); → endRun(b, run, end, "agent", undefined, facts);
it("ED34: A run ends completed when the agent ends its turn, failed said by the agent when the turn fails, and failed inferred when its session cannot open or its send fails", () => {
  expect(play([...running, turnEnded]).state.runs[r(1)]).toMatchObject({
    end: { kind: "completed" },
    endSource: "agent",
  });
  expect(
    play([...running, ended(1, { kind: "failed", class: "provider", words: "overloaded" })]).state
      .runs[r(1)],
  ).toMatchObject({ end: { kind: "failed" }, endSource: "agent" });
  expect(
    play([
      send(),
      prepared(1),
      settled(r(1), "session.open", { kind: "failed", reason: "not signed in" }),
    ]).state.runs[r(1)],
  ).toMatchObject({ end: { kind: "failed" }, endSource: "inferred-from-effect" });
  expect(
    play([
      send(),
      prepared(1),
      opened(1),
      settled(r(1), "provider.send", { kind: "failed", reason: "socket closed" }),
    ]).state.runs[r(1)],
  ).toMatchObject({ end: { kind: "failed" }, endSource: "inferred-from-effect" });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | endRun(b, run, { kind: "crashed", reason: signal.reason }, "inferred-from-crash"); → endRun(b, run, { kind: "failed", reason: signal.reason, next: null }, "inferred-from-crash");
it("ED35: A session that exits under a run ends it crashed, closing its open items and lapsing its requests", () => {
  const scene = play([
    ...waiting,
    signal({ kind: "item-opened", turn: T(1), key: "k", by: { kind: "mate" }, body: note("k") }),
    signal({ kind: "session-exited", reason: "exit 137" }),
  ]);
  expect(scene.state.runs[r(1)]).toMatchObject({
    end: { kind: "crashed" },
    endSource: "inferred-from-crash",
  });
  expect(scene.events.find((e) => e._tag === "ItemClosed")).toMatchObject({
    body: { streaming: false },
  });
  expect(scene.events.find((e) => e._tag === "RequestClosed")).toMatchObject({ state: "lapsed" });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | return runOfTurn(b.state, turn); → return activeRun(b.state);
it("ED36: A turn's end that arrives late never ends the next run, and an item after its turn's end is never filed under the next run", () => {
  const proofRunning = [
    send("go"),
    prepared(1),
    opened(1),
    settled(r(1), "provider.send", { kind: "ok", value: { providerTurnId: "t1" } }),
  ];
  const late = play([
    ...proofRunning,
    send("next"),
    turnEnded,
    prepared(2),
    settled(r(2), "provider.send", { kind: "ok", value: { providerTurnId: "t2" } }),
    turnEnded,
    signal({
      kind: "item-closed",
      turn: T(1),
      key: "late",
      body: { kind: "note", text: "x", streaming: false, answer: false },
      afterEnd: true,
    }),
  ]);
  expect(late.state.runs[r(2)]?.state).toBe("running");
  const filed = late.log.flatMap((e) =>
    e._tag === "ItemOpened" && e.by.kind === "mate" ? [e.runId] : [],
  );
  expect(filed).toEqual([r(1)]);
  const first = play([
    ...proofRunning,
    send("next"),
    stop(1),
    settled(r(1), "provider.interrupt", { kind: "ok" }),
    ended(1, { kind: "interrupted" }, "stop-confirmed"),
    prepared(2),
  ]);
  expect(first.state.runs[r(2)]?.state).toBe("sending");
  expect(first.log.filter((e) => e._tag === "RunEnded")).toMatchObject([
    { runId: r(1), end: { kind: "stopped" }, source: "stop-confirmed" },
  ]);
  const stopped = play([
    ...proofRunning,
    send("next"),
    stop(1),
    settled(r(1), "provider.interrupt", { kind: "failed", reason: "timeout" }),
    turnEnded,
  ]);
  expect(stopped.log.filter((e) => e._tag === "RunEnded")).toMatchObject([
    { runId: r(1), end: { kind: "stopped" }, source: "stop-asked" },
  ]);
  const reset = T0 + 3_600_000;
  const limited = play([
    ...proofRunning,
    signal({ kind: "usage-limit", resetsAt: reset }),
    fired("usage-resume", r(1), reset),
    turnEnded,
  ]);
  expect(limited.log.filter((e) => e._tag === "RunEnded")).toMatchObject([
    { runId: r(1), end: { kind: "usage-limit" }, source: "agent" },
  ]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | b.data.push({ itemId: id, data: signal.record }); → b.data.push({ itemId: id, data: signal.data as CallRecord });
it("ED135: A closing call stores the record handed beside it, never the payload its rules read", () => {
  const running = [
    send("go"),
    prepared(1),
    opened(1),
    settled(r(1), "provider.send", { kind: "ok", value: { providerTurnId: "t1" } }),
  ];
  const closing = (
    key: string,
    tool: string,
  ): Extract<ProviderSignal, { readonly kind: "item-closed" }> => ({
    kind: "item-closed",
    turn: T(1),
    key,
    body: {
      kind: "call",
      step: "edit",
      tool: { name: tool },
      words: null,
      state: "done",
      endedAt: T0,
    },
  });
  const record = {
    toolName: "Write",
    input: { file_path: "/var/www/shot.md", content: "# Shot\n" },
  };
  const stored = (scene: ReturnType<typeof play>) =>
    scene.decision._tag === "Accept" ? (scene.decision.step.data ?? []).map((d) => d.data) : null;
  const wrote = play([
    ...running,
    signal({
      ...closing("write", "Write"),
      data: {
        ...record,
        result: {
          type: "tool_result",
          content: [
            { type: "text", text: "File written" },
            {
              type: "image",
              source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo=" },
            },
          ],
        },
      },
      record,
    }),
  ]);
  expect(stored(wrote)).toEqual([record]);
  const read = play([
    ...running,
    signal({
      ...closing("read", "Read"),
      data: {
        toolName: "Read",
        input: { file_path: "/var/www/shot.png" },
        result: { type: "tool_result", content: "PNG bytes" },
      },
    }),
  ]);
  expect(stored(read)).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | b.details.push({ itemId: open.id, body: signal.detail }); →
it("ED136: A message streamed past its inline budget keeps its latest whole each time its words are kept, though its kept start no longer changes; breaks: a restart ends a long answer with words from minutes before", () => {
  const start = "a".repeat(16_384);
  const body = { ...note("answer"), text: start };
  const kept = (detail: string) =>
    signal({ kind: "item-updated", turn: T(1), key: "answer", body, detail });
  const longer = start + "b".repeat(5_000);
  const scene = play([
    ...running,
    signal({
      kind: "item-opened",
      turn: T(1),
      key: "answer",
      by: { kind: "mate" },
      body: note("answer"),
    }),
    kept(start + "b".repeat(100)),
    kept(longer),
  ]);
  const item = Object.values(scene.state.items).find((i) => i.key === "answer");
  expect(scene.decision._tag === "Accept" ? scene.decision.step.details : null).toEqual([
    { itemId: item?.id, body: longer },
  ]);
  expect(scene.events).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (command.text.trim() === "" && attachments.length === 0) throw new Rejected("empty-message"); → if (command.text === "" && attachments.length === 0) throw new Rejected("empty-message");
it("ED37: A message is refused when it is empty, when its conversation is archived, and when its principal is the engine itself", () => {
  expect(play([send("  ")]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "empty-message" },
  });
  expect(play([{ _tag: "Archive" }, send()]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "archived" },
  });
  expect(play([{ command: send("from nobody"), by: { kind: "engine" } }]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "invalid-principal" },
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (b.state.session === null || b.state.session.id !== sessionId) { → if (b.state.session !== null && b.state.session.id !== sessionId) {
it("ED38: Signals from a session that is not the conversation's, or before any session opened, are refused", () => {
  expect(
    play([...running, { _tag: "ProviderSignals", sessionId: SessionId.make("s0"), signals: [] }])
      .decision,
  ).toMatchObject({ _tag: "Reject", rejection: { reason: "stale-session" } });
  expect(
    play([
      send(),
      signal({ kind: "turn-started", turn: T(1), origin: "engine", providerTurnId: null }),
    ]).decision,
  ).toMatchObject({ _tag: "Reject", rejection: { reason: "stale-session" } });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | ...(signal.costUsd === undefined ? {} : { costUsd: signal.costUsd }), → ...(signal.costUsd === undefined ? {} : { costUsd: 0 }),
it("ED39: A turn's end records what the turn cost and how full the conversation's context was", () => {
  const scene = play([
    ...running,
    signal({
      kind: "turn-ended",
      turn: T(1),
      outcome: { kind: "completed" },
      source: "agent",
      costUsd: 0.42,
      context: { usedTokens: 91_000, maxTokens: 1_000_000, autoCompactWindow: 400_000 },
    }),
  ]);
  expect(scene.events.find((e) => e._tag === "RunEnded")).toMatchObject({
    end: { kind: "completed" },
    costUsd: 0.42,
    context: { usedTokens: 91_000, maxTokens: 1_000_000, autoCompactWindow: 400_000 },
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | nearCompactionPoint(signal.context) → signal.context.usedTokens > 300_000
it("ED142: After a Claude turn ends at 3/4 of its compaction point or more, a single maintenance compaction runs before the next ask; below it, without a known point, on another provider, in a crewmate's conversation, or at a compaction's end none starts. Breaks: an ask waits for compaction or an already small context is compacted.", () => {
  const started = play([...running]).state;
  const claude = { ...started, session: { ...started.session!, driver: "claudeAgent" } };
  // Claude compacts a 400,000 window at 367,000; 3/4 of that is 275,250.
  const endAt = (usedTokens: number, turn = 1, autoCompactThreshold: number | null = 367_000) =>
    signal({
      kind: "turn-ended",
      turn: T(turn),
      outcome: { kind: "completed" },
      source: "agent",
      context: {
        usedTokens,
        maxTokens: 1_000_000,
        autoCompactWindow: 400_000,
        ...(autoCompactThreshold === null ? {} : { autoCompactThreshold }),
      },
    });

  const waiting = play([send("next")], claude);
  expect(waiting.state.runs[r(2)]?.state).toBe("queued");
  expect(waiting.effects).toEqual([]);

  const endedHigh = play([send("next"), endAt(320_000)], claude);
  expect(endedHigh.events.findIndex((event) => event._tag === "RunEnded")).toBeLessThan(
    endedHigh.events.findIndex((event) => event._tag === "RunQueued"),
  );
  expect(endedHigh.state.runs[r(3)]).toMatchObject({
    state: "admitted",
    maintenance: true,
    text: "/compact",
    joins: r(1),
  });
  expect(endedHigh.state.queue).toEqual([r(2)]);
  const sentCompact = play([send("next"), endAt(320_000), prepared(3)], claude);
  expect(sentCompact.effects).toMatchObject([
    { kind: "provider.send", payload: { runId: r(3), text: "/compact" } },
  ]);

  const afterCompact = play(
    [
      send("next"),
      endAt(320_000),
      prepared(3),
      settled(r(3), "provider.send", { kind: "ok" }),
      endAt(320_000, 3),
    ],
    claude,
  );
  expect(afterCompact.state.runs[r(4)]).toBeUndefined();
  expect(afterCompact.state.runs[r(2)]?.state).toBe("admitted");
  // A compaction of unknown size leaves no reading: the large one before it no longer holds.
  const unknownSize = play(
    [
      send("next"),
      endAt(320_000),
      prepared(3),
      settled(r(3), "provider.send", { kind: "ok" }),
      signal({
        kind: "turn-ended",
        turn: T(3),
        outcome: { kind: "completed" },
        source: "agent",
        context: null,
      }),
    ],
    claude,
  );
  expect(unknownSize.state.context).toBeNull();
  for (const tokens of [200_000, 275_249]) {
    expect(play([endAt(tokens)], claude).state.runs[r(2)]).toBeUndefined();
  }
  expect(play([endAt(280_000)], claude).state.runs[r(2)]?.maintenance).toBe(true);
  expect(play([endAt(320_000, 1, null)], claude).state.runs[r(2)]).toBeUndefined();
  const codex = { ...started, session: { ...started.session!, driver: "codex" } };
  expect(play([endAt(320_000)], codex).state.runs[r(2)]).toBeUndefined();
  // A crewmate's conversation is its crew's to compact and rotate.
  const crewmate = {
    ...claude,
    agent: {
      instanceId: "claudeAgent",
      driver: "claudeAgent",
      model: null,
      profile: { kind: "crewmate", id: "backend", name: "Backend" },
    },
  } as typeof claude;
  expect(play([endAt(320_000)], crewmate).state.runs[r(2)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (!run.maintenance || !isAutoCompaction(run)) return; → if (!run.maintenance || isAutoCompaction(run)) return;
it("ED-COMPACTWORKED: The engine's own compaction stays maintenance while it only compacts, and once the agent says, thinks, calls or starts work in it (a message steered too late into the turn before, a background job's notice) it is the Mate's turn. Breaks: the Mate's whole answer is hidden as housekeeping and the conversation reads idle while it works.", () => {
  const started = play([...running]).state;
  const claude = { ...started, session: { ...started.session!, driver: "claudeAgent" } };
  const compacting = [
    signal({
      kind: "turn-ended",
      turn: T(1),
      outcome: { kind: "completed" },
      source: "agent",
      context: { usedTokens: 320_000, maxTokens: 1_000_000, autoCompactThreshold: 367_000 },
    }),
    prepared(2),
    settled(r(2), "provider.send", { kind: "ok" }),
  ];
  const opened = (key: string, body: ItemBody, by: ItemActor = { kind: "mate" }) =>
    signal({ kind: "item-opened", turn: T(2), key, by, body });
  const marker: ItemBody = { kind: "marker", marker: { kind: "compacted" } };
  const onlyCompacts = play([...compacting, opened("m", marker)], claude);
  expect(onlyCompacts.state.runs[r(2)]).toMatchObject({ state: "running", maintenance: true });

  const worked = play([...compacting, opened("m", marker), opened("n", note("n"))], claude);
  expect(worked.state.runs[r(2)]?.maintenance).toBe(false);
  expect(worked.events.filter((event) => event._tag === "RunTakenUp")).toHaveLength(1);
  const helperCall: ItemBody = {
    kind: "call",
    step: "command",
    tool: { name: "Bash" },
    words: null,
    state: "running",
    endedAt: null,
  };
  expect(
    play([...compacting, opened("c", helperCall, { kind: "helper", helperId: "h1" })], claude).state
      .runs[r(2)]?.maintenance,
  ).toBe(false);
  const job = signal({
    kind: "work-upserted",
    work: "w1",
    workKind: "shell",
    status: "running",
    origin: T(2),
  });
  expect(play([...compacting, job], claude).state.runs[r(2)]?.maintenance).toBe(false);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (isAutoCompaction(active)) { → if (!isAutoCompaction(active)) {
it("ED143: An automatic compaction waiting to send is stopped when the session changes or the agent starts another turn; that turn's end decides again from its own context. Breaks: a new or already compacted context is compacted, or two compactions are sent.", () => {
  const started = play([...running]).state;
  const claude = {
    ...started,
    session: { ...started.session!, driver: "claudeAgent", instanceId: "claude-1" },
  };
  const endAt = (turn: number, usedTokens: number) =>
    signal({
      kind: "turn-ended",
      turn: T(turn),
      outcome: { kind: "completed" },
      source: "agent",
      context: { usedTokens, maxTokens: 1_000_000, autoCompactThreshold: 367_000 },
    });
  const self = signal({ kind: "turn-started", turn: T(3), origin: "self", providerTurnId: "self" });
  const interrupted = play([endAt(1, 320_000), self], claude);
  expect(interrupted.state.runs[r(2)]?.end).toEqual({ kind: "stopped", by: { kind: "engine" } });
  expect(interrupted.state.runs[r(3)]?.state).toBe("running");
  const small = play([endAt(1, 320_000), self, endAt(3, 200_000)], claude);
  expect(small.state.runs[r(4)]).toBeUndefined();
  const large = play([endAt(1, 320_000), self, endAt(3, 320_000), prepared(4)], claude);
  expect(large.effects).toMatchObject([
    { kind: "provider.send", payload: { runId: r(4), text: "/compact" } },
  ]);
  expect(large.state.queue).toEqual([]);

  const changed = play(
    [
      endAt(1, 320_000),
      { _tag: "ChooseAgent", instanceId: "codex", driver: "codex", model: "model", resumes: false },
      prepared(2),
    ],
    claude,
  );
  expect(changed.state.runs[r(2)]?.end).toEqual({ kind: "stopped", by: { kind: "engine" } });
  expect(changed.effects).toEqual([]);
  expect(play([stop(), endAt(1, 320_000)], claude).state.runs[r(2)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/evolve.ts | context: event.context === undefined ? state.context : event.context, → context: event.context ?? null,
it("ED112: A conversation keeps the context reading its latest turn end recorded, through a run that ends with none; breaks: reopening after a turn that reported no usage shows no meter.", () => {
  const context = { usedTokens: 91_000, maxTokens: 1_000_000, autoCompactWindow: 400_000 };
  const scene = play([
    ...running,
    signal({
      kind: "turn-ended",
      turn: T(1),
      outcome: { kind: "completed" },
      source: "agent",
      context,
    }),
    send("next"),
    prepared(2),
    ended(2),
  ]);
  expect(scene.state.endedRuns).toEqual([r(1), r(2)]);
  expect(scene.state.context).toEqual(context);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | prompt_too_long: "overflow", → prompt_too_long: "provider-error",
it("ED40: A run's end says why it broke off: a prompt that outgrew the context reads overflow, a provider failure reads provider-error, a finished turn reads no detail", () => {
  const overflow = play([...running, ended(1, { kind: "completed", reason: "prompt_too_long" })]);
  expect(overflow.events.find((e) => e._tag === "RunEnded")).toMatchObject({ detail: "overflow" });
  const failure = play([
    ...running,
    ended(1, { kind: "failed", class: "provider", words: "API error", reason: "api_error" }),
  ]);
  expect(failure.events.find((e) => e._tag === "RunEnded")).toMatchObject({
    detail: "provider-error",
  });
  const finished = play([...running, ended(1, { kind: "completed", reason: "end_turn" })]);
  expect(finished.events.find((e) => e._tag === "RunEnded")).not.toHaveProperty("detail");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | const refused = told.refusedWith(withLostWorkNote(b, run), run); → const refused = withLostWorkNote(b, run);
it("ED185: The gate's words on a call its driver refused without them reach the agent once, in front of the next run's whole message, messages folded into it included, on each send of that run and on no later run's; breaks: an agent whose calls are refused wordlessly retries them blind, or hears an old refusal again with every message", () => {
  const block =
    "<zerops-refused>\nCalls of yours refused since your last message, and why:\n- Bash: no\n</zerops-refused>\n\ngo";
  const first = [
    send("go"),
    prepared(1, { kind: "ok", value: { refused: ["Bash: no"] } }),
    opened(1),
  ];
  expect(play(first).effects).toMatchObject([{ kind: "provider.send", payload: { text: block } }]);
  const undelivered = settled(r(1), "provider.send", {
    kind: "failed",
    reason: "no live session",
    undelivered: true,
  });
  expect(play([...first, undelivered, opened(1, { session: "s2", n: 2 })]).effects).toMatchObject([
    { kind: "provider.send", payload: { text: block } },
  ]);
  const next = play([
    ...first,
    settled(r(1), "provider.send", { kind: "ok" }),
    turnEnded,
    send("next"),
    prepared(2),
  ]);
  expect(next.effects).toMatchObject([{ kind: "provider.send", payload: { text: "next" } }]);
  const folded = play([
    ...running,
    send("one"),
    send("also two"),
    turnEnded,
    prepared(3, { kind: "ok", value: { refused: ["Bash: no"] } }),
  ]);
  expect(folded.effects).toMatchObject([
    {
      kind: "provider.send",
      payload: { text: block.replace("\n\ngo", "\n\none\n\nalso two") },
    },
  ]);
});

// witness: apps/server/src/engine/domain/told.ts | localeLine(run.locale) → undefined
it("ED189: A person's message carries the language of their app into its run's where block, after the admission's read, and a run sent without one names no language; breaks: a message whose words fit two languages (Czech typed without diacritics reads as Slovak) is answered in the wrong one", () => {
  const cs = send("udelej nadpis tmave modry", { locale: "cs" });
  const read = play([cs, prepared(1, { kind: "ok", value: { where: "W" } }), opened(1)]);
  expect(read.effects).toMatchObject([
    {
      kind: "provider.send",
      payload: {
        text: `<zerops-where>\nW\n${localeLine("cs")}\n</zerops-where>\n\nudelej nadpis tmave modry`,
      },
    },
  ]);
  expect(play([cs, prepared(1), opened(1)]).effects).toMatchObject([
    {
      kind: "provider.send",
      payload: {
        text: `<zerops-where>\n${localeLine("cs")}\n</zerops-where>\n\nudelej nadpis tmave modry`,
      },
    },
  ]);
  expect(play([send("go"), prepared(1), opened(1)]).effects).toMatchObject([
    { kind: "provider.send", payload: { text: "go" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | told.whereWith(refused, run, chapterTask(b.state, run)) → refused
it("ED141: A run's send carries the where text its admission read, on each send of that run and on no other run's, and a run whose read said nothing sends its message as it is; breaks: after a compaction or an idle close the agent asks zcp where it is before it can act, or the next message repeats a stale block", () => {
  const block = "<zerops-where>\nW\n</zerops-where>\n\ngo";
  expect(play([send("go")]).effects).toMatchObject([
    { kind: "run.prepare", payload: { where: { leases: [] } } },
  ]);
  expect(
    play([
      {
        command: {
          _tag: "BindLease",
          lease: { alias: "webpool-1", pool: "webpool", branch: "feat-x" },
        },
        by: { kind: "engine" },
      },
      send("go"),
    ]).effects,
  ).toMatchObject([{ kind: "run.prepare", payload: { where: { leases: ["webpool-1"] } } }]);
  expect(play([send("/compact")]).effects[0]?.payload).not.toHaveProperty("where");

  const first = [send("go"), prepared(1, { kind: "ok", value: { where: "W" } }), opened(1)];
  expect(play(first).effects).toMatchObject([{ kind: "provider.send", payload: { text: block } }]);
  const undelivered = settled(r(1), "provider.send", {
    kind: "failed",
    reason: "no live session",
    undelivered: true,
  });
  expect(play([...first, undelivered, opened(1, { session: "s2", n: 2 })]).effects).toMatchObject([
    { kind: "provider.send", payload: { text: block } },
  ]);
  const next = play([
    ...first,
    settled(r(1), "provider.send", { kind: "ok" }),
    turnEnded,
    send("next"),
    prepared(2),
  ]);
  expect(next.effects).toMatchObject([{ kind: "provider.send", payload: { text: "next" } }]);
  expect(next.state.runs[r(2)]?.where).toBeUndefined();

  const agent = {
    instanceId: "first",
    driver: "claude",
    model: null,
    profile: { kind: "mate" },
  } as const;
  const replaced = [
    { _tag: "AssignAgent", agent } as const,
    send("go"),
    { _tag: "AssignAgent", agent: { ...agent, instanceId: "second" } } as const,
    prepared(1, { kind: "ok", value: { where: "W" } }),
  ];
  expect(play(replaced).effects).toMatchObject([
    { kind: "run.prepare", payload: { where: { leases: [] } } },
  ]);
  const reread = play([...replaced, settled(r(1), "run.prepare", { kind: "ok" }, 2), opened(1)]);
  expect(reread.effects).toMatchObject([{ kind: "provider.send", payload: { text: "go" } }]);
  expect(reread.state.runs[r(1)]?.where).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.runs.ts |   const head = paused(b) || b.state.heldBy !== null ? undefined : b.state.queue[0]; →   const head = paused(b) ? undefined : b.state.queue[0];
it("ED176: A message to a Mate whose crew is starting waits in its queue, drawn as waiting, and runs once the crew's start settled; breaks: the Mate's turn plans against a crew whose copies are not there yet", () => {
  const crew = { kind: "engine" } as const;
  const hold = (held: boolean) => ({
    command: { _tag: "HoldForCrew", held } as const,
    by: crew,
  });
  const held = play([hold(true), send("did you set up storybook?")]);
  expect([held.state.runs[r(1)]?.state, held.state.queue]).toEqual(["queued", [r(1)]]);
  const released = play([hold(false)], held.state);
  expect([released.state.runs[r(1)]?.state, released.state.heldBy]).toEqual(["admitted", null]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts |   const inTask = run.principal.kind === "task" || chapterTask(state, run) !== null; →   const inTask = false;
it("ED-ONEDRAFT-CONTINUES: A run's where read is asked with the Draft branches its conversation's leases hold, so One draft can tell the agent to go on there, and with none for a lease of no branch or for a task's run, whose Draft is its task's; breaks: a follow-up under One draft opens a second Draft beside the conversation's own", () => {
  const bind = (branch: string | null) =>
    ({
      command: { _tag: "BindLease", lease: { alias: "webpool-1", pool: "webpool", branch } },
      by: { kind: "engine" },
    }) as Parameters<typeof play>[0][number];
  expect([
    play([bind("feat-x"), send("go")]).effects[0]?.payload,
    play([bind(null), send("go")]).effects[0]?.payload,
  ]).toMatchObject([
    { where: { leases: ["webpool-1"], continues: ["feat-x"] } },
    { where: { leases: ["webpool-1"] } },
  ]);
  expect(play([bind(null), send("go")]).effects[0]?.payload).not.toHaveProperty("where.continues");
  const task = { kind: "task", taskId: "task-1" } as const;
  const tasked = play([bind("feat-x"), { command: send("go", { from: task }), by: task }]);
  expect(tasked.effects[0]?.payload).toHaveProperty("where.leases", ["webpool-1"]);
  expect(tasked.effects[0]?.payload).not.toHaveProperty("where.continues");
});

// witness: apps/server/src/engine/domain/decide.runs.ts |           ...new Set( →           ...Array.from(
it("ED-ONEDRAFT-ONEBRANCH: One Draft whose leases are bound in two pools on one branch is offered once; breaks: a follow-up on a frontend and backend Draft is told the conversation holds several Drafts and asks which", () => {
  const bind = (alias: string, pool: string) =>
    ({
      command: { _tag: "BindLease", lease: { alias, pool, branch: "checkout" } },
      by: { kind: "engine" },
    }) as Parameters<typeof play>[0][number];
  expect(
    play([bind("webpool-1", "webpool"), bind("apipool-1", "apipool"), send("go")]).effects[0]
      ?.payload,
  ).toMatchObject({ where: { leases: ["webpool-1", "apipool-1"], continues: ["checkout"] } });
});

// witness: apps/server/src/engine/domain/decide.runs.ts |   const aimed = from?.kind === "aimed" && from.about !== undefined; →   const aimed = false;
it("ED-ONEDRAFT-AIMED: A message aimed at a Draft offers no branch to go on with beside its own target; breaks: under One draft a message aimed at #5 is told to continue the conversation's other open Draft", () => {
  const bind = {
    command: {
      _tag: "BindLease",
      lease: { alias: "webpool-1", pool: "webpool", branch: "feat-x" },
    },
    by: { kind: "engine" },
  } as Parameters<typeof play>[0][number];
  const from = (from: unknown) => send("go", { from } as Parameters<typeof send>[1]);
  const about = { kind: "change", number: 5 };
  expect(play([bind, from({ kind: "aimed", about })]).effects[0]?.payload).not.toHaveProperty(
    "where.continues",
  );
  expect(play([bind, from({ kind: "aimed", panel: true })]).effects[0]?.payload).toHaveProperty(
    "where.continues",
  );
  expect(play([bind, send("go")]).effects[0]?.payload).toHaveProperty("where.continues");
});
