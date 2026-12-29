import { expect, it } from "vite-plus/test";
import { itemId, type KnownEngineEvent, type TurnHandle } from "@t3tools/contracts";
import type { Command, ProviderSignal } from "./command.ts";
import { WATCHDOG_SILENCE_MS } from "./decide.runs.ts";
import { AGENT_TURN_DUE_MS } from "./decide.sessions.ts";
import { KEPT_ENDED_RUNS, type ConversationState } from "./state.ts";
import { engineStateBlockers } from "../updateIdle.ts";
import {
  admittedAgain,
  ended,
  fired,
  note,
  opened,
  play,
  prepared,
  r,
  send,
  settled,
  signal,
  stop,
  T,
  T0,
  turnEnded,
} from "../testing/scene.ts";

const sentTurn = (run: number) =>
  settled(r(run), "provider.send", { kind: "ok", value: { providerTurnId: `t${run}` } });
const sessionClosed = (session = "s1") => settled(session, "session.close", { kind: "ok" });
const proofRunning = [send("go"), prepared(1), opened(1), sentTurn(1)];
const selfTurning = [send("go"), prepared(1), opened(1, { selfTurns: true }), sentTurn(1)];
const runningOn = (stopClosesSession: boolean) => [
  send("go"),
  prepared(1),
  opened(1, { stopClosesSession }),
  sentTurn(1),
];

/** `between`: it ended while no turn of the agent was open, as the bridge says (`toCore`). */
const work = (
  status: Extract<ProviderSignal, { kind: "work-upserted" }>["status"],
  origin: TurnHandle | "unknown" = T(1),
  between = false,
): Command =>
  signal({
    kind: "work-upserted",
    work: "w1",
    origin,
    workKind: "helper",
    status,
    title: "Explore",
    ...(between ? { betweenTurns: true as const } : {}),
  });
const second = (status: "running" | "completed", between = false): Command =>
  signal({
    kind: "work-upserted",
    work: "w2",
    origin: T(1),
    workKind: "helper",
    status,
    title: "Explore more",
    ...(between ? { betweenTurns: true as const } : {}),
  });
/** The two jobs finishing once no turn is open. */
const bothFinish = [work("completed", T(1), true), second("completed", true)];
const selfStarted = signal({
  kind: "turn-started",
  turn: "bg" as TurnHandle,
  origin: "self",
  providerTurnId: "bg",
});
const selfEnded = signal({
  kind: "turn-ended",
  turn: "bg" as TurnHandle,
  outcome: { kind: "completed" },
  source: "agent",
});
const turnDue = (state: ConversationState) =>
  Object.values(state.wakes).filter((wake) => wake.kind === "agent-turn-due");
const workClosed = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) =>
    e._tag === "ItemClosed" && e.body.kind === "work" ? [`${e.runId}:${e.body.status}`] : [],
  );
const ends = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) =>
    e._tag === "RunEnded" ? [`${e.runId.split("/").at(-1)}:${e.end.kind}/${e.source}`] : [],
  );
/** Lost-work notes that would wake the Mate on their own: one held for a message never does. */
const dueLostWork = (
  wakes: ReadonlyArray<{ readonly kind: string; readonly dueAt: number | null }>,
) => wakes.filter((wake) => wake.kind === "lost-work" && wake.dueAt !== Number.MAX_SAFE_INTEGER);

// witness: apps/server/src/engine/domain/decide.signals.ts | signal.origin === "unknown" → signal.origin !== "unknown"
it("ED76: A helper the agent started is an item under the run whose turn started it, and under the latest run when the driver cannot name the turn", () => {
  const { log, state } = play([...proofRunning, work("running")]);
  expect(log.at(-1)).toMatchObject({
    _tag: "ItemOpened",
    runId: r(1),
    key: "w1",
    body: { kind: "work", workKind: "helper", status: "running", title: "Explore" },
  });
  expect(Object.values(state.items).map((item) => item.key)).toEqual(["w1"]);
  expect(play([...proofRunning, turnEnded, work("running", "unknown")]).log.at(-1)).toMatchObject({
    _tag: "ItemOpened",
    runId: r(1),
    key: "w1",
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | const ends = WORK_ENDED.has(signal.status); → const ends = signal.status === "lost" || signal.status === "stopped";
it("ED77: Background work outlives its turn's end and closes on its own end", () => {
  const { log, state } = play([...proofRunning, work("running"), turnEnded, work("completed")]);
  expect(log.filter((e) => e._tag === "ItemClosed").map((e) => e.body.kind)).toEqual(["work"]);
  expect(log.at(-1)).toMatchObject({
    _tag: "ItemClosed",
    runId: r(1),
    body: { status: "completed" },
  });
  expect(state.items).toEqual({});
});

/** A helper's own deploy call, as its driver reports it. */
const helperCalls = (kind: "item-opened" | "item-closed", state: "running" | "done"): Command =>
  signal({
    kind,
    turn: T(1),
    key: "deploy-1",
    by: { kind: "helper", helperId: "w1" },
    body: {
      kind: "call",
      tool: { name: "mcp__zerops__zerops_deploy" },
      state,
      input: "zerops_deploy",
    } as never,
  });
const callsClosed = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) =>
    e._tag === "ItemClosed" && e.body.kind === "call" ? [`${e.runId}:${e.body.state}`] : [],
  );

// witness: apps/server/src/engine/domain/decide.runs.ts | if (item.runId !== run.id || item.body.kind === "work" || helperStillCalls(b.state, item)) → if (item.runId !== run.id || item.body.kind === "work")
it("ED-HELPERCALL: A helper's call still running when its turn ends stays open until it returns, or until its helper or its session ends; breaks: a deploy a helper runs reads as returned, and a crew starts writing in the container it replaces", () => {
  const closing = (...then: ReadonlyArray<Command>) =>
    callsClosed(
      play([
        ...proofRunning,
        work("running"),
        helperCalls("item-opened", "running"),
        turnEnded,
        ...then,
      ]).log,
    );
  const restarted: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
  expect([
    closing(),
    closing(helperCalls("item-closed", "done")),
    closing(work("completed")),
    closing(restarted),
  ]).toEqual([[], [`${r(1)}:done`], [`${r(1)}:unreturned`], [`${r(1)}:unreturned`]]);
});

// witness: apps/server/src/engine/domain/evolve.ts | ...helpersAtWork(ended)] → ...[]]
it("ED-HELPERCALLKEPT: A helper's call still running stays open however many runs end after its own; breaks: a long deploy of a helper reads as over after sixteen more runs, and a crew starts writing in the container it replaces", () => {
  const later = Array.from({ length: KEPT_ENDED_RUNS + 1 }, (_, index) => {
    const run = index + 2;
    return [send(`step ${run}`), prepared(run), sentTurn(run), ended(run)];
  }).flat();
  const { log, state } = play([
    ...proofRunning,
    work("running"),
    helperCalls("item-opened", "running"),
    turnEnded,
    ...later,
    helperCalls("item-closed", "done"),
  ]);
  expect([ends(log).length, state.runs[r(1)]?.state, callsClosed(log)]).toEqual([
    KEPT_ENDED_RUNS + 2,
    "ended",
    [`${r(1)}:done`],
  ]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | (run.state === "ended" && !helperStillCalls(b.state, { by, body: signal.body })) → run.state === "ended"
it("ED-HELPERCALLLATE: A call a helper starts after its turn ended stays open until it returns; breaks: a deploy started by a helper in the background reads as cut off the moment it starts", () => {
  const steps = [
    ...proofRunning,
    work("running"),
    turnEnded,
    helperCalls("item-opened", "running"),
  ];
  expect([
    callsClosed(play(steps).log),
    callsClosed(play([...steps, helperCalls("item-closed", "done")]).log),
  ]).toEqual([[], [`${r(1)}:done`]]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | ...(signal.status === "idle" ? { endedAt: restedAt ?? b.now } : {}), → ...(signal.status === "idle" ? { endedAt: b.now } : {}),
it("ED-RESTEDAT: A helper that came to rest after its turn (Codex's idle) ended at that moment: a repeat of it, its session's close and its late end keep the time, and it has none while it works again; breaks: a subagent done in the first turn reads as one that finished hours later, when its session closed", () => {
  const at = (minutes: number, command: Command) => ({ command, at: T0 + minutes * 60_000 });
  const times = (steps: Parameters<typeof play>[0]) =>
    play([...proofRunning, at(0, work("running")), at(1, work("idle")), ...steps]).log.flatMap(
      (e) =>
        (e._tag === "ItemUpdated" || e._tag === "ItemClosed") && e.body.kind === "work"
          ? [[e.body.status, e.body.endedAt === undefined ? null : (e.body.endedAt - T0) / 60_000]]
          : [],
    );
  const rested = ["idle", 1];
  expect(times([at(2, work("idle")), at(5, work("completed"))])).toEqual([
    rested,
    ["completed", 1],
  ]);
  const restarted: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
  expect(times([at(3, turnEnded), at(5, restarted)])).toEqual([rested, ["completed", 1]]);
  expect(times([at(3, work("running")), at(4, work("completed"))])).toEqual([
    rested,
    ["running", null],
    ["completed", 4],
  ]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (status !== "completed" && status !== "failed") return; → if (status !== "completed") return;
it("ED78: A helper finishing after its run keeps the conversation going until the turn it wakes", () => {
  const given = [...selfTurning, work("running"), turnEnded];
  for (const status of ["completed", "failed"] as const) {
    const due = turnDue(play([...given, work(status, T(1), true)]).state);
    expect(due.map((wake) => wake.dueAt)).toEqual([T0 + AGENT_TURN_DUE_MS]);
  }
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | workLives(state) || state.reportsDue.length > 0; → workLives(state);
it("ED-TOOLSREPORTS: Tools replaced under a self-turning agent close its session only once no finished result is still due", () => {
  const replaced: Command = { _tag: "ReplaceTools" };
  const steps = [
    ...selfTurning,
    work("running"),
    second("running"),
    replaced,
    turnEnded,
    ...bothFinish,
    selfStarted,
    selfEnded,
  ];
  const { log, state } = play(steps);
  expect(log.filter((e) => e._tag === "SessionClosing")).toEqual([]);
  expect(state.session?.toolsStale).toBe(true);
  expect(turnDue(state)).toHaveLength(1);
});

// witness: apps/server/src/engine/domain/evolve.ts | ? { ...state, reportsDue: state.reportsDue.slice(1) } → ? { ...state, reportsDue: [] }
it("ED79: Each turn the agent opens itself takes one finished result and the rest stay due, unless the turn reports several at once", () => {
  const both = [
    ...selfTurning,
    work("running"),
    second("running"),
    turnEnded,
    ...bothFinish,
    selfStarted,
  ];
  expect(turnDue(play(both).state)).toEqual([]);
  expect(turnDue(play([...both, selfEnded]).state)).toHaveLength(1);

  const { state, log } = play([...both, selfEnded, signal({ kind: "agent-caught-up" })]);
  expect(turnDue(state)).toEqual([]);
  expect(state.reportsDue).toEqual([]);
  expect(log.map((event) => event._tag)).toContain("ReportsTaken");
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (b.state.wakes[turnDueWakeId(b)] === undefined) return; → if (b.state.wakes[turnDueWakeId(b)] !== undefined) return;
it("ED80: The wait for the turn a helper's end wakes ends with that turn or at the wait's bound", () => {
  const finished = [...selfTurning, work("running"), turnEnded, work("completed", T(1), true)];
  expect(turnDue(play([...finished, selfStarted]).state)).toEqual([]);
  const due = turnDue(play(finished).state)[0]!;
  const bounded = play([
    ...finished,
    { command: { _tag: "WakeFired", wakeId: due.id }, at: due.dueAt! },
  ]);
  expect(turnDue(bounded.state)).toEqual([]);
  expect(Object.keys(bounded.state.runs)).toEqual([r(1)]);
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | const status = workEndAtClose(item.body.status, reason === "stop"); → const status = workEndAtClose(item.body.status, reason === "restart");
it("ED81: Stop after the turn ended stops the helpers still running in its session; they close as stopped and wake no one", () => {
  const scene = play([...proofRunning, work("running"), turnEnded, stop()]);
  expect(scene.decision).toMatchObject({ _tag: "Accept", step: { result: { runId: r(1) } } });
  expect(scene.effects).toMatchObject([
    { kind: "session.close", payload: { sessionId: "s1", reason: "stop" } },
  ]);
  for (const close of [[sessionClosed()], [work("lost"), sessionClosed()]]) {
    const { log, state } = play([...proofRunning, work("running"), turnEnded, stop(), ...close]);
    expect(workClosed(log)).toEqual([`${r(1)}:stopped`]);
    expect(state.items).toEqual({});
    expect(state.session).toBeNull();
    expect(dueLostWork(Object.values(state.wakes))).toEqual([]);
  }
});

// witness: apps/server/src/engine/domain/decide.send.ts | session.capabilities.stopClosesSession !== true → session.capabilities.stopClosesSession === true
it("ED82: A Stop ends the turn and the helpers it started in one press, and nothing restarts", () => {
  const rows = [
    { closes: false, effects: ["provider.interrupt:control", "session.close:close"] },
    { closes: true, effects: ["provider.interrupt:control"] },
  ];
  for (const row of rows) {
    const scene = play([...runningOn(row.closes), work("running"), stop()]);
    expect(scene.decision).toMatchObject({ _tag: "Accept", step: { result: { runId: r(1) } } });
    expect(scene.effects.map((effect) => `${effect.kind}:${effect.lane}`)).toEqual(row.effects);
    expect(scene.state.runs[r(1)]?.stopAsked).not.toBeNull();
  }

  const interruptLate = settled(r(1), "provider.interrupt", {
    kind: "failed",
    reason: "No live session to stop.",
  });
  const { log, state } = play([
    ...runningOn(false),
    work("running"),
    stop(),
    sessionClosed(),
    interruptLate,
  ]);
  expect(ends(log)).toEqual(["1:stopped/inferred-from-close"]);
  expect(workClosed(log)).toEqual([`${r(1)}:stopped`]);
  expect(state.session).toBeNull();
  expect(state.activeRunId).toBeNull();
  expect(
    Object.values(state.wakes).filter((wake) => wake.dueAt !== Number.MAX_SAFE_INTEGER),
  ).toEqual([]);
  expect(
    log.filter(
      (e) =>
        e._tag === "RunNotContinued" || (e._tag === "RunEnded" && e.end.kind === "cut-by-restart"),
    ),
  ).toEqual([]);
  expect(log.filter((e) => e._tag === "RunQueued")).toHaveLength(1);
});

// ── the agent's own turns, replayed whole: every turn the CLI opens is a run's ──

/** A turn the agent opens itself, as the bridge says it (`toCore`). */
const ownTurn = (turn: string, wokenBy?: ReadonlyArray<string>) =>
  signal({
    kind: "turn-started",
    turn: turn as TurnHandle,
    origin: "self",
    providerTurnId: turn,
    ...(wokenBy === undefined ? {} : { wokenBy }),
  });
const turnOver = (
  turn: string,
  context?: { usedTokens: number; maxTokens: number; autoCompactThreshold: number },
) =>
  signal({
    kind: "turn-ended",
    turn: turn as TurnHandle,
    outcome: { kind: "completed" },
    source: "agent",
    ...(context === undefined ? {} : { context }),
  });
const says = (turn: string, key: string) =>
  signal({
    kind: "item-opened",
    turn: turn as TurnHandle,
    key,
    by: { kind: "mate" },
    body: note(key),
  });
/** A background shell; one that completes does so between the agent's turns. */
const shell = (key: string, status: "running" | "completed", origin: TurnHandle): Command =>
  signal({
    kind: "work-upserted",
    work: key,
    origin,
    workKind: "shell",
    status,
    title: key,
    ...(status === "completed" ? { betweenTurns: true as const } : {}),
  });
/** A context reading past the point where Claude's session is compacted after the turn. */
const near = { usedTokens: 320_000, maxTokens: 1_000_000, autoCompactThreshold: 367_000 };
/** The scene's state on Claude, the driver the engine compacts. */
const onClaude = (state: ConversationState): ConversationState => ({
  ...state,
  session: { ...state.session!, driver: "claudeAgent" },
});
const runsOf = (state: ConversationState) => Object.values(state.runs);
const filedUnder = (log: ReadonlyArray<KnownEngineEvent>) =>
  Object.fromEntries(
    log.flatMap((e) => (e._tag === "ItemOpened" && e.key !== null ? [[e.key, e.runId]] : [])),
  );

// witness: apps/server/src/engine/domain/decide.signals.ts | if (active?.state === "sending") { → if (active?.state === "sending" && steered === undefined) {
it("ED-SELFAFTERSTEER: The turn a steer opens (a message steered into a turn that had just ended) is the agent's own on the steered run, or, with the compaction's send on its way, filed under the steered run until that send goes into it; the agent's own turns on work it started there join the run it ran under; breaks: the agent commits, pushes and hands a Draft over in turns the chat never shows", () => {
  const steer: Command = { _tag: "Steer", runId: r(2), text: "and open the Draft" };
  const steerTurn = itemId(r(2), 1) as string as TurnHandle;
  const steerLanded = settled(itemId(r(2), 1), "provider.steer", { kind: "ok" });
  const claude = onClaude(
    play([
      send("go"),
      prepared(1),
      opened(1, { selfTurns: true, steer: true }),
      sentTurn(1),
      turnEnded,
    ]).state,
  );
  const steerOpens = signal({
    kind: "turn-started",
    turn: steerTurn,
    origin: "engine",
    providerTurnId: "xs",
  });
  const rows = [
    {
      // The compaction's `/compact` is on its way as the steer's turn opens; Claude takes it into
      // that turn as a steer.
      steps: [
        ownTurn("own1"),
        steer,
        turnOver("own1", near),
        prepared(3),
        steerOpens,
        steerLanded,
        says(steerTurn, "promise"),
        settled(r(3), "provider.send", {
          kind: "ok",
          value: { turn: steerTurn, providerTurnId: "xs" },
        }),
      ],
      promise: r(2),
      filed: r(3),
      cause: "compaction",
    },
    {
      // Nothing was on its way: the steer's turn is the agent's own on the steered run.
      steps: [
        ownTurn("own1"),
        steer,
        turnOver("own1"),
        steerOpens,
        steerLanded,
        says(steerTurn, "promise"),
      ],
      promise: r(3),
      filed: r(3),
      cause: "self",
    },
  ];
  for (const row of rows) {
    const { state, log } = play(
      [
        ...row.steps,
        shell("checks", "running", steerTurn),
        shell("build", "running", steerTurn),
        turnOver(steerTurn),
        shell("checks", "completed", steerTurn),
        ownTurn("own2", ["checks"]),
        says("own2", "committed"),
        turnOver("own2"),
        shell("build", "completed", steerTurn),
        ownTurn("own3", ["build"]),
        says("own3", "handed over"),
        turnOver("own3"),
        signal({ kind: "agent-caught-up" }),
      ],
      claude,
    );
    expect(state.runs[row.filed]).toMatchObject({
      trigger: { cause: row.cause },
      maintenance: false,
      end: { kind: "completed" },
    });
    const own = runsOf(state).filter(
      (run) => run.trigger.kind === "wake" && run.trigger.cause === "self",
    );
    const [second, third] = own.slice(-2);
    expect([second?.joins, third?.joins]).toEqual([row.filed, row.filed]);
    expect(filedUnder(log)).toMatchObject({
      promise: row.promise,
      committed: second?.id,
      "handed over": third?.id,
    });
    expect(runsOf(state).map((run) => run.end?.kind)).not.toContain(undefined);
    expect(turnDue(state)).toEqual([]);
  }
});

/** A Claude conversation whose first run (Ana's) ended with its `job` still running. */
const firstRunLeft = () =>
  onClaude(
    play([
      send("go"),
      prepared(1),
      opened(1, { selfTurns: true, steer: true }),
      sentTurn(1),
      shell("job", "running", T(1)),
    ]).state,
  );
const bo = { kind: "person", subject: "bo" } as const;
/** Run 1's turn ends, then (after `between`) run 2's message (`send`) goes on its way. */
const ownWhileSending = (
  send: Command | { command: Command; by: typeof bo },
  between: ReadonlyArray<Command> = [],
) => [turnOver(T(1)), ...between, send, prepared(2)];
const jobDone = shell("job", "completed", T(1));
const turnTwo = [
  signal({ kind: "turn-started", turn: T(2), origin: "engine", providerTurnId: "t2" }),
  sentTurn(2),
  says(T(2), "answer"),
  ended(2),
];

// witness: apps/server/src/engine/domain/decide.signals.ts | if (filedBeside(run, signal.turn)) return; → if (filedBeside(run, signal.turn) && run.state === "running") return;
it("ED-OWNTURNSENDING: A turn the agent opens itself while a run's message is on its way (a person's, or the engine's compaction), with no finished result to take up, is filed under that run beside its own turn: the agent's words there are the run's, that turn's end as the message lands ends nothing, and the run ends with the turn the message runs in; breaks: what the agent says before the message lands vanishes, or the run ends as that turn closes while its answer still runs", () => {
  const rows = [
    { context: undefined, steps: [send("next")], trigger: { kind: "person" } },
    { context: near, steps: [], trigger: { kind: "wake", cause: "compaction" } },
  ];
  for (const row of rows) {
    const { state, log } = play(
      [
        turnOver(T(1), row.context),
        ...row.steps,
        prepared(2),
        ownTurn("x1"),
        says("x1", "on it"),
        turnOver("x1"),
        ...turnTwo,
      ],
      firstRunLeft(),
    );
    expect(filedUnder(log)).toMatchObject({ "on it": r(2), answer: r(2) });
    expect(state.runs[r(2)]).toMatchObject({
      trigger: row.trigger,
      turn: T(2),
      providerTurnId: "t2",
      maintenance: false,
      end: { kind: "completed" },
    });
    expect(Object.keys(state.runs)).toEqual([r(1), r(2)]);
  }
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | markStarted(b, b.run(run), providerTurnId, turn, "delivered", steered === undefined); → markStarted(b, b.run(run), providerTurnId, turn, "delivered", true);
it("ED-STEERTAKESNONE: The turn a steer opens carries the steered words and takes no finished result: a result due stays due for the agent's own turn on it; breaks: Ana's finished job is taken off the list by Bo's steer, and the agent's turn on it joins Bo's run", () => {
  const steer = play(
    [
      turnOver(T(1)),
      { command: send("next"), by: bo },
      prepared(2),
      sentTurn(2),
      { command: { _tag: "Steer", runId: r(2), text: "and the docs" }, by: bo },
    ],
    firstRunLeft(),
  );
  const steerEffect = steer.effects.find((effect) => effect.kind === "provider.steer")!;
  const steerTurn = steerEffect.effectId.slice(
    0,
    steerEffect.effectId.indexOf("/e/"),
  ) as TurnHandle;
  const { state } = play(
    [
      ended(2),
      jobDone,
      signal({ kind: "turn-started", turn: steerTurn, origin: "engine", providerTurnId: "xs" }),
    ],
    steer.state,
  );
  expect(runsOf(state).at(-1)).toMatchObject({ trigger: { cause: "self" }, joins: r(2) });
  expect(state.reportsDue).toEqual([r(1)]);
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | const taken = steered ?? b.state.reportsDue[0]; → const taken = steered;
it("ED-OWNTURNTAKES: A turn the agent opens itself on one run's finished work while another run's message is on its way is filed under the run whose work it takes up, and takes that result; the message's run keeps its own turn; breaks: the agent's turn on Ana's checks is filed, and acts, as Bo's run", () => {
  const { state, log } = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }, [jobDone]),
      ownTurn("x1", ["job"]),
      says("x1", "job passed"),
      turnOver("x1"),
      ...turnTwo,
    ],
    firstRunLeft(),
  );
  expect(filedUnder(log)).toMatchObject({ "job passed": r(1), answer: r(2) });
  expect(state.runs[r(1)]?.principal).toMatchObject({ subject: "ana" });
  expect(state.runs[r(2)]).toMatchObject({ principal: bo, turn: T(2), end: { kind: "completed" } });
  expect(state.reportsDue).toEqual([]);
  expect(Object.keys(state.runs)).toEqual([r(1), r(2)]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | (signal.byHelper === true || filedBeside(run, signal.turn)) && → signal.byHelper === true &&
it("ED-FILEDASK: An ask from the agent's own turn filed under a run that has ended stays answerable while its session lives and takes its answer in that session, and holds no run waiting, also once the message on its way goes into that turn; breaks: Claude waits on approving `git push` in its turn on Ana's checks while the card lapsed at once, and Bo's message sits unanswered behind it", () => {
  const push = signal({
    kind: "request-opened",
    turn: "x1" as TurnHandle,
    key: "push",
    ask: { kind: "approval", requestKind: "command", detail: "git push" },
  });
  const asked = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }, [jobDone]),
      ownTurn("x1", ["job"]),
      push,
      // Claude takes Bo's message into its turn, parked on the approval (PU-OWNASK).
      settled(r(2), "provider.send", {
        kind: "ok",
        value: { turn: "x1", providerTurnId: "x1" },
      }),
    ],
    firstRunLeft(),
  );
  const [request] = Object.values(asked.state.requests);
  expect(request).toMatchObject({ runId: r(1), answerable: true, byHelper: true });
  expect(asked.log.filter((e) => e._tag === "RequestClosed")).toEqual([]);
  expect(asked.state.runs[r(2)]).toMatchObject({ state: "running", turn: "x1", waitingOn: null });
  const answered = play(
    [{ _tag: "Answer", requestId: request!.id, answer: "accept", summary: "Approved" }],
    asked.state,
  );
  expect(answered.effects).toMatchObject([
    { kind: "provider.respond", payload: { key: "push", sessionId: "s1" } },
  ]);
});

const pushAsked = signal({
  kind: "request-opened",
  turn: "x1" as TurnHandle,
  key: "push",
  ask: { kind: "approval", requestKind: "command", detail: "git push" },
});
const onAntigravity = (state: ConversationState): ConversationState => ({
  ...state,
  session: { ...state.session!, driver: "antigravity" },
});

// witness: apps/server/src/engine/domain/decide.questions.ts | request.parks !== turn → request.parks === turn
it("ED-FILEDEND: When the agent's own turn ends, its approval lapses even if the run that recorded it ended earlier", () => {
  const { state, log } = play(
    [
      ...ownWhileSending(send("next"), [jobDone]),
      ownTurn("x1", ["job"]),
      pushAsked,
      turnOver("x1"),
    ],
    firstRunLeft(),
  );
  expect(log.filter((e) => e._tag === "RequestClosed")).toMatchObject([
    { runId: r(1), state: "lapsed" },
  ]);
  expect(state.requests).toEqual({});
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | (request.parks === run.turn || run.state === "sending"), → run.state === "sending",
it("ED-ASKWAITSIN: A message that went into the agent's own turn while that turn waits on the person's answer is waiting, never silent: the watchdog leaves it unmarked and a Stop interrupts the turn (Claude); breaks: Bo's message, taken into the turn parked on approving `git push`, reads not responding after ten minutes while the card waits on him", () => {
  const { state } = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }, [jobDone]),
      ownTurn("x1", ["job"]),
      pushAsked,
      settled(r(2), "provider.send", { kind: "ok", value: { turn: "x1", providerTurnId: "x1" } }),
      fired("watchdog", r(2), T0 + WATCHDOG_SILENCE_MS),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ state: "running", turn: "x1", unresponsiveSince: null });
  expect(Object.values(state.wakes).map((wake) => wake.kind)).toContain("watchdog");
  const stopped = play([{ command: stop(), by: bo }], state);
  expect(stopped.effects.map((effect) => effect.kind)).toContain("provider.interrupt");
});

// witness: apps/server/src/engine/domain/decide.wakes.ts | (request.parks === run.turn || run.state === "sending"), → request.parks === run.turn,
it("ED-ASKWAITSBEHIND: A message on its way behind the agent's own turn while that turn waits on the person's answer is waiting, never silent: the watchdog leaves it unmarked and one Stop interrupts, never closing the session (Antigravity, whose send waits for the answer); breaks: Bo's message, held behind the turn parked on approving `git push`, reads not responding after ten minutes, and his one Stop closes the session with the card still open", () => {
  const { state } = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }, [jobDone]),
      ownTurn("x1", ["job"]),
      pushAsked,
      fired("watchdog", r(2), T0 + WATCHDOG_SILENCE_MS),
    ],
    onAntigravity(firstRunLeft()),
  );
  expect(state.runs[r(2)]).toMatchObject({ state: "sending", unresponsiveSince: null });
  const stopped = play([{ command: stop(), by: bo }], state);
  expect(stopped.effects.map((effect) => effect.kind)).toContain("provider.interrupt");
  expect(stopped.state.closing).toBeNull();
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (b.state.session?.id === sessionId) { → if (b.state.session?.id === sessionId && reason !== "restart") {
it("ED-RESTARTASK: A restart expires an ask that outlives its run, as the close of its session does, so no card is left answerable that nothing can take and no update waits on it; breaks: after an update the card to approve `git push` stays, its answer goes nowhere, and every later update is held by it", () => {
  const asked = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }, [jobDone]),
      ownTurn("x1", ["job"]),
      signal({
        kind: "request-opened",
        turn: "x1" as TurnHandle,
        key: "push",
        ask: { kind: "approval", requestKind: "command", detail: "git push" },
      }),
    ],
    firstRunLeft(),
  );
  const { state, log } = play(
    [{ _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] }],
    asked.state,
  );
  expect(log.filter((e) => e._tag === "RequestClosed").map((e) => e.state)).toEqual(["expired"]);
  expect(engineStateBlockers(state)).not.toContain("open request");
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (run !== undefined && filedBeside(run, signal.turn)) { → if (run !== undefined && filedBeside(run, signal.turn) && !isLive(run)) {
it("ED-LIMITBESIDE: A usage limit that parks a turn filed beside a run's own (the agent's, opened as the run's message was on its way) ends no run: the session closes and the message goes back to the head of the queue, sent on the next session with its own words, marked as sent again since it may have reached the agent; breaks: the person's message ends as limited without ever running, the closed session loses it, and the resume only says to continue", () => {
  const limit = signal({
    kind: "usage-limit",
    turn: "x1" as TurnHandle,
    resetsAt: T0 + 3_600_000,
    parks: true,
  });
  const rows = [
    // Nothing to take up: the agent's turn is filed under the message's run.
    { between: [] },
    // Ana's job finished: the agent's turn is filed under her ended run.
    { between: [jobDone] },
  ];
  for (const row of rows) {
    const { state, log, effects } = play(
      [
        ...ownWhileSending(send("next"), row.between),
        ownTurn("x1"),
        limit,
        sessionClosed(),
        admittedAgain(2),
        opened(2, { selfTurns: true, steer: true, session: "s2" }),
      ],
      firstRunLeft(),
    );
    expect(state.runs[r(2)]).toMatchObject({ state: "sending", end: null });
    expect(log.filter((e) => e._tag === "RunEnded").map((e) => e.runId)).toEqual([r(1)]);
    expect(effects).toMatchObject([
      {
        kind: "provider.send",
        payload: {
          text: "(Sent again after a usage limit closed the session; it may have reached you already.)\n\nnext",
        },
      },
    ]);
  }
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (signal.turn === undefined && run?.state === "sending") return; → if (signal.turn === undefined && run?.state === "sending" && signal.parks === true) return;
it("ED-LIMITSENDING: A usage limit the driver reports between turns while a run's message is on its way ends no run: the message's own turn says whether the limit holds it; breaks: the person's message ends as limited before it ever reached the agent, and waits for a reset it never met", () => {
  const { state, log } = play(
    [
      ...ownWhileSending(send("next")),
      signal({ kind: "usage-limit", resetsAt: T0 + 3_600_000, parks: false }),
      ...turnTwo,
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ turn: T(2), end: { kind: "completed" } });
  expect(log.filter((e) => e._tag === "RunEnded").map((e) => e.runId)).toEqual([r(1), r(2)]);
  expect(Object.values(state.wakes).filter((wake) => wake.kind.startsWith("usage"))).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (run.stopAsked !== null) { → if (run.stopAsked !== null && run.state !== "sending") {
it("ED-LIMITSTOPPED: A message the person stopped while it was on its way is never sent again: when a usage limit parks the agent's own turn beside it and closes the session, the run ends stopped and the next session gets nothing; breaks: Bo stops his message, the agent's own turn meets its limit, and his message runs on the new session anyway", () => {
  const limit = signal({
    kind: "usage-limit",
    turn: "x1" as TurnHandle,
    resetsAt: T0 + 3_600_000,
    parks: true,
  });
  const { state, effects } = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }),
      { command: stop(), by: bo },
      ownTurn("x1"),
      limit,
      sessionClosed(),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ end: { kind: "stopped", by: bo } });
  expect(state.queue).toEqual([]);
  expect(effects.map((effect) => effect.kind)).not.toContain("provider.send");
  expect(effects.map((effect) => effect.kind)).not.toContain("provider.open");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | const unsent = why.resentAfter === undefined ? "refused" : "unknown"; → const unsent = "refused";
it("ED-LIMITSTOPPEDSENT: A message the person stopped as a usage limit beside it closed the session reads as perhaps delivered, never as refused: it was on its way and may have reached the agent; breaks: Bo stops his message, the limit closes the session, and his message reads as never sent though the agent may have read it", () => {
  const { state } = play(
    [
      ...ownWhileSending({ command: send("next"), by: bo }),
      { command: stop(), by: bo },
      ownTurn("x1"),
      signal({
        kind: "usage-limit",
        turn: "x1" as TurnHandle,
        resetsAt: T0 + 3_600_000,
        parks: true,
      }),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ end: { kind: "stopped" } });
  expect(state.runs[r(2)]?.personBody?.delivery.state).toBe("unknown");
});

// witness: apps/server/src/engine/domain/evolve.ts | unresponsiveSince: null, // its next send is watched afresh → unresponsiveSince: run.unresponsiveSince, // its next send is watched afresh
it("ED-REQUEUEWATCHED: A message the watchdog found stuck on its way and sent again on a new session loses the mark: the watchdog watches the new send afresh and a Stop of it interrupts its turn, never closing the new session at once; breaks: Bo's message, sent again after a usage limit, reads not responding on a healthy session and one Stop kills it", () => {
  const limit = signal({
    kind: "usage-limit",
    turn: "x1" as TurnHandle,
    resetsAt: T0 + 3_600_000,
    parks: true,
  });
  const { state } = play(
    [
      ...ownWhileSending(send("next")),
      fired("watchdog", r(2), T0 + WATCHDOG_SILENCE_MS),
      ownTurn("x1"),
      limit,
      sessionClosed(),
      admittedAgain(2),
      opened(2, { selfTurns: true, steer: true, session: "s2" }),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ state: "sending", unresponsiveSince: null });
  const stopped = play([stop()], state);
  expect(stopped.effects.map((effect) => effect.kind)).toContain("provider.interrupt");
});

// witness: apps/server/src/engine/domain/decide.signals.ts |   const between = signal.betweenTurns === true && active?.state !== "sending"; →   const between = active?.state !== "sending";
it("ED-FOLDED: Work that finished while a turn was open was folded into that turn and is due no turn of its own: the next turn the agent opens itself joins the run of the work that finished between turns; breaks: the agent's own turn on Bo's build is filed under Ana's run, whose checks the agent already reported", () => {
  const { state } = play(
    [
      shell("checks", "running", T(1)),
      signal({
        kind: "work-upserted",
        work: "checks",
        origin: T(1),
        workKind: "shell",
        status: "completed",
        title: "checks",
      }),
      turnOver(T(1)),
      { command: send("build it"), by: bo },
      prepared(2),
      sentTurn(2),
      shell("build", "running", T(2)),
      ended(2),
      shell("build", "completed", T(2)),
      ownTurn("own1", ["build"]),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(3)]).toMatchObject({
    trigger: { kind: "wake", cause: "self" },
    joins: r(2),
    principal: bo,
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts |   const between = signal.betweenTurns === true && active?.state !== "sending"; →   const between = signal.betweenTurns === true;
it("ED-DUESENDING: Work that finishes while a run's message is on its way is due no turn of its own: the driver hands it to the turn that message runs in, and nothing waits after that turn ends; breaks: after Bo's answer the conversation reads as waiting for the agent's own turn on a result Bo's turn already took", () => {
  const { state } = play(
    [...ownWhileSending({ command: send("next"), by: bo }), jobDone, ...turnTwo],
    firstRunLeft(),
  );
  expect(state.reportsDue).toEqual([]);
  expect(turnDue(state)).toEqual([]);
  expect(Object.keys(state.runs)).toEqual([r(1), r(2)]);
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | markStarted(b, b.run(run.id), providerTurnId, turn, ready ? "steered" : "in-turn", true); → markStarted(b, b.run(run.id), providerTurnId, turn, ready ? "steered" : "in-turn");
it("ED-JOINTAKES: A turn the agent opens itself on a finished result while a person's message waits takes that result, as any turn of its own does, and the message runs in it; breaks: the result the turn took stays due and the agent's next own turn is taken for Ana's run", () => {
  const { state } = play(
    [turnOver(T(1)), jobDone, { command: send("next"), by: bo }, ownTurn("x1", ["job"])],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]).toMatchObject({ principal: bo, state: "running", turn: "x1" });
  expect(state.reportsDue).toEqual([]);
  expect(turnDue(state)).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (b.state.wakes[turnDueWakeId(b)] === undefined) expectAgentTurn(b); → if (b.state.wakes[turnDueWakeId(b)] !== undefined) expectAgentTurn(b);
it("ED-DUEAFTERRUN: Work that finished while a message's run was being admitted is waited for once that run ends without a turn, as after any turn's end, and an update holds for it meanwhile; breaks: Bo's message is refused, nothing waits for the agent's report on Ana's job, and an update restarts the Mate before the agent can give it", () => {
  const { state } = play(
    [
      turnOver(T(1)),
      { command: send("next"), by: bo },
      jobDone,
      prepared(2, { kind: "failed", reason: "refused", refused: true }),
    ],
    firstRunLeft(),
  );
  expect(state.runs[r(2)]?.end).toMatchObject({ kind: "failed" });
  expect(state.reportsDue).toEqual([r(1)]);
  expect(turnDue(state)).toHaveLength(1);
  expect(engineStateBlockers(state)).toContain(
    "finished background work its agent has not taken up",
  );
});

// witness: apps/server/src/engine/updateIdle.ts | if (state.reportsDue.length > 0 && awaited) { → if (state.reportsDue.length > 1 && awaited) {
it("ED-DUEHOLDS: An update waits while the engine waits for the agent's own turn on a finished result, and no longer once that wait ends; breaks: a restart closes the session before the agent reports the checks it just ran, or an update waits on a pump's guess the engine already settled", () => {
  const waits = "finished background work its agent has not taken up";
  const due = play([turnOver(T(1)), jobDone], firstRunLeft());
  expect(engineStateBlockers(due.state)).toContain(waits);
  const over = play([fired("agent-turn-due", "next", T0 + AGENT_TURN_DUE_MS)], due.state);
  expect(engineStateBlockers(over.state)).not.toContain(waits);
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (b.state.wakes[turnDueWakeId(b)] !== undefined) { → if (b.state.wakes[turnDueWakeId(b)] === undefined) {
it("ED-WORKENDEDCLOSED: A session that closes while the agent's turn on its finished work is awaited ends the wait and the results due; breaks: the conversation reads as waiting for its helpers after the agent that held them is gone", () => {
  const finished = [...selfTurning, work("running"), turnEnded, work("completed", T(1), true)];
  expect(turnDue(play(finished).state)).toHaveLength(1);
  const { state } = play([
    ...finished,
    signal({ kind: "session-exited", reason: "The agent's process exited." }),
  ]);
  expect(state.session).toBeNull();
  expect(turnDue(state)).toEqual([]);
  expect(state.reportsDue).toEqual([]);
});
