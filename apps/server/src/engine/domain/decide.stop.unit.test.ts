import { expect, it } from "vite-plus/test";
import type { Command, ProviderSignal } from "./command.ts";
import {
  atWork,
  ended,
  fired,
  opened,
  signal,
  T,
  T0,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  settled,
  stop,
  turnEnded,
  withdraw,
} from "../testing/scene.ts";

/** A helper the run's turn started, still running in its session. */
const helper = (run: number) =>
  signal({
    kind: "work-upserted",
    work: `w${run}`,
    origin: T(run),
    workKind: "helper",
    status: "running",
    title: "Explore",
  });

/** The agent's call coming back failed, as Claude Code answers a call its turn was stopped in. */
const failedCall = signal({
  kind: "item-closed",
  turn: T(1),
  key: "browser",
  body: {
    kind: "call",
    step: "mcp",
    tool: { name: "zerops_browser" },
    words: null,
    state: "failed",
    endedAt: T0,
  },
});
const closedCallState = (scene: ReturnType<typeof play>) =>
  scene.log.flatMap((e) =>
    e._tag === "ItemClosed" && e.body.kind === "call" ? [e.body.state] : [],
  );

// witness: apps/server/src/engine/domain/decide.signals.ts | body.kind === "call" && body.state === "failed" && run.stopAsked !== null → body.kind === "call" && body.state === "failed" && run.stopAsked === undefined
it("ED-STOPPED-CALL: A call that comes back failed after the person asked its run to stop is stopped, never failed; one that fails with no Stop asked stays failed; breaks: the agent's refusal of the call it was stopped in reads as a failure to fix", () => {
  expect(closedCallState(play([...running, stop(), failedCall]))).toEqual(["stopped"]);
  expect(closedCallState(play([...running, failedCall]))).toEqual(["failed"]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | return closeSession(b, "stop"); → return closeSession(b, "idle");
it("ED43: A second Stop on a turn whose first was not confirmed closes its session, and the closed session ends the run and admits the next", () => {
  const closing = play([...running, stop(), stop()]);
  expect(closing.effects).toMatchObject([
    { kind: "session.close", payload: { sessionId: "s1", reason: "stop" } },
  ]);
  const closed = play([
    ...running,
    send("next"),
    stop(1),
    stop(1),
    settled("s1", "session.close", { kind: "ok" }),
  ]);
  expect(closed.state.runs[r(1)]).toMatchObject({
    end: { kind: "stopped" },
    endSource: "inferred-from-close",
  });
  expect(closed.state.runs[r(2)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (!theirs) throw new Rejected("stop-already-asked"); → if (!theirs) throw new Rejected("run-not-running");
it("ED44: Stop is refused with nothing running, for a run that does not exist or has ended, and a third time while the session closes", () => {
  expect(play([stop()]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
  expect(play([...running, stop(9)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "unknown-run" },
  });
  expect(play([...running, turnEnded, stop(1)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-ended" },
  });
  expect(play([...running, stop(), stop(), stop()]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "stop-already-asked" },
  });
});

// witness: apps/server/src/engine/domain/decide.send.ts | } else if (!waitingWords(run)) { → } else if (run.state === "ended") {
it("ED-WITHDRAW: A message taken back while it waits ends unsent and leaves the turn at work; once it is sent, taking it back is refused and stops nothing", () => {
  const taken = play([...running, send("also this"), withdraw(2)]);
  expect(taken.state.runs[r(2)]).toMatchObject({ state: "ended", end: { kind: "stopped" } });
  expect(taken.state.runs[r(2)]?.admittedAt ?? null).toBeNull();
  expect(taken.state.runs[r(1)]).toMatchObject({ state: "running", stopAsked: null });
  expect(taken.effects).toEqual([]);
  const sending = play([send("go"), prepared(1), opened(1), withdraw(1)]);
  expect(sending.decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
  expect(play([...running, withdraw(1)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
});

// witness: apps/server/src/engine/domain/decide.send.ts | (target === undefined ? b.state.queue : []) → (target !== undefined ? b.state.queue : [])
it("ED-STOP-WAITING: The person's Stop of the conversation takes back their words waiting behind the turn, so no run of them starts after the Stop", () => {
  const stopped = play([...running, send("also this"), stop(), turnEnded]);
  expect(stopped.state.runs[r(2)]).toMatchObject({ state: "ended", end: { kind: "stopped" } });
  expect(stopped.state.runs[r(2)]?.admittedAt ?? null).toBeNull();
  expect(stopped.state.queue).toEqual([]);
  expect(stopped.state.activeRunId).toBeNull();
});

// witness: apps/server/src/engine/domain/decide.send.ts | latest.queuedAt > endedAt → false
it("ED-STOP-STALE: A conversation's Stop naming the turn its person saw is refused once a turn begun after it ended runs, or ran last and left helpers, and that turn, its helpers and the words waiting behind it go on; breaks: a Stop delayed on the link stops the next turn another device began, takes back its queued words or closes its helpers' session", () => {
  const later = (command: Command) => ({ command, at: T0 + 1_000 });
  const next = [
    ...running,
    ended(1),
    later(send("from another device")),
    later(prepared(2)),
    later(sent(2)),
    later(send("and this")),
  ];
  const stale = play([...next, { _tag: "Stop", expectTurnId: r(1) }]);
  expect(stale.decision).toMatchObject({ _tag: "Reject", rejection: { reason: "run-ended" } });
  const kept = play(next);
  expect(kept.state.runs[r(2)]).toMatchObject({ state: "running", stopAsked: null });
  expect(kept.state.runs[r(3)]?.state).not.toBe("ended");
  const seen = play([...next, { _tag: "Stop", expectTurnId: r(2) }]);
  expect(seen.state.runs[r(2)]?.stopAsked).not.toBeNull();
  expect(seen.state.runs[r(3)]).toMatchObject({ state: "ended", end: { kind: "stopped" } });
  const helpers = play([
    ...running,
    ended(1),
    later(send("next")),
    later(prepared(2)),
    later(sent(2)),
    later(helper(2)),
    later(ended(2)),
    later({ _tag: "Stop", expectTurnId: r(1) }),
  ]);
  expect(
    play([
      ...running,
      ended(1),
      later(send("next")),
      later(prepared(2)),
      later(sent(2)),
      later(helper(2)),
      later(ended(2)),
      later({ _tag: "Stop" }),
    ]).effects,
  ).toMatchObject([{ kind: "session.close" }]);
  expect(helpers.decision).toMatchObject({ _tag: "Reject", rejection: { reason: "run-ended" } });
  expect(helpers.effects).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | at = at.joins === null ? undefined : state.runs[at.joins]; → at = undefined;
it("ED-STOP-TURN: A Stop naming the turn its person saw stops the run that continues it, and the run still at work when they took back their later words; breaks: a Stop refused while the turn the person sees keeps working", () => {
  const resumed = play([
    ...running,
    signal({ kind: "usage-limit", resetsAt: T0 + 60_000 }),
    fired("usage-resume", r(1), T0 + 60_000),
    { command: { _tag: "Stop", expectTurnId: r(1) }, at: T0 + 61_000 },
  ]);
  expect(resumed.decision).toMatchObject({ _tag: "Accept" });
  expect(resumed.state.runs[r(2)]).toMatchObject({ joins: r(1) });
  const takenBack = play([
    ...running,
    send("also this"),
    withdraw(2),
    { _tag: "Stop", expectTurnId: r(2) },
  ]);
  expect(takenBack.decision).toMatchObject({ _tag: "Accept" });
  expect(takenBack.state.runs[r(1)]?.stopAsked).not.toBeNull();
});

const reset = T0 + 60_000;
const resumeOf = (run: number) => fired("usage-resume", r(run), reset);
const limitedTurn = ended(1, { kind: "usage-limited", resetsAt: "unknown" });
const limitedSignal = (parks: boolean) =>
  signal({ kind: "usage-limit", turn: T(1), resetsAt: reset, parks });
const wakesOf = (scene: ReturnType<typeof play>) =>
  Object.values(scene.state.wakes).map(({ kind }) => kind);

// witness: apps/server/src/engine/domain/decide.signals.ts | endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "agent"); → endRun(b, run, limitEnd(signal.resetsAt, refusedBy(b, run), signal.window), "agent");
it("ED-STOP-MEETS-LIMIT: A turn its person asked to stop that a usage limit ends first is stopped, arms no resume and pauses nothing, and a turn the limit parks still closes its session; breaks: work the person stopped starts again by itself when the limit resets", () => {
  for (const [name, limit] of [
    ["turn end", limitedTurn],
    ["signal", limitedSignal(false)],
    ["parked", limitedSignal(true)],
  ] as const) {
    const scene = play([...running, atWork(), stop(), limit]);
    expect(play([...running, stop(), limit]).effects).toMatchObject([{ kind: "session.close" }]);
    expect(scene.state.runs[r(1)]?.end, name).toMatchObject({ kind: "stopped" });
    expect(wakesOf(scene), name).not.toContain("usage-resume");
    expect(wakesOf(scene), name).not.toContain("usage-probe");
    expect(scene.state.pausedUntil, name).toBeNull();
    expect(
      scene.effects.map(({ kind }) => kind),
      name,
    ).toEqual(name === "parked" ? ["session.close"] : []);
  }
});

// witness: apps/server/src/engine/domain/decide.send.ts | cancelUsageWakes(b, "the work it held was stopped"); → void 0;
it("ED-STOP-HELD: A Stop of work a usage limit holds, of the conversation, the turn its person saw or that run, ends its wait: nothing resumes it at the reset or on Continue, its helpers stop and a second Stop is refused; breaks: a Stop pressed as the limit struck is refused and the work starts again hours later", () => {
  const held = [...running, limitedSignal(false)];
  for (const command of [stop(), stop(1), { _tag: "Stop", expectTurnId: r(1) } as Command]) {
    const stopped = play([...held, command]);
    expect(stopped.decision).toMatchObject({ _tag: "Accept" });
    expect(stopped.state.runs[r(1)]?.stopAsked).not.toBeNull();
    expect(stopped.state.pausedUntil).toBeNull();
    expect(wakesOf(stopped)).not.toContain("usage-resume");
    expect(play([...held, command, { _tag: "Continue" }]).state.runs[r(2)]).toBeUndefined();
    expect(play([...held, command, command]).decision).toMatchObject({ _tag: "Reject" });
  }
  expect(play([...running, helper(1), limitedSignal(false), stop()]).effects).toMatchObject([
    { kind: "session.close", payload: { reason: "stop" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | ? b.state.activeRunId !== null → ? true
it("ED-STOP-HELDWORDS: With no turn at work a Stop takes back only the waiting words its control drew: the others wait on for the reset and go then, the stopped work does not; breaks: a Stop delayed on the link, or of a control that gives no words back, loses a message", () => {
  const later = (command: Command) => ({ command, at: T0 + 1_000 });
  const held = [...running, send("while it ran"), limitedSignal(false), later(send("after it"))];
  const drew = (...ordinals: ReadonlyArray<number>) =>
    later({ _tag: "Stop", expectTurnId: r(1), waiting: ordinals.map(r) });
  for (const unnamed of [later(stop()), later({ _tag: "Stop", expectTurnId: r(1) })]) {
    const stopped = play([...held, unnamed]);
    expect(stopped.state.runs[r(1)]?.stopAsked).not.toBeNull();
    expect(stopped.state.queue).toEqual([r(2), r(3)]);
    expect(stopped.state.pausedUntil).not.toBeNull();
  }
  const one = play([...held, drew(2)]);
  expect(one.state.runs[r(2)]).toMatchObject({ end: { kind: "stopped" } });
  expect(one.state.queue).toEqual([r(3)]);
  const reset = play([...held, drew(2), resumeOf(1)]);
  expect(reset.state.activeRunId).toBe(r(3));
  expect(reset.state.runs[r(4)]).toBeUndefined();
  const both = play([...held, drew(2, 3)]);
  expect(both.state.queue).toEqual([]);
  expect(both.state.pausedUntil).toBeNull();
  const back = play([...held, drew(2), later(withdraw(3))]);
  expect(back.state.pausedUntil).toBeNull();
  expect(wakesOf(back)).not.toContain("usage-resume");
});

// witness: apps/server/src/engine/domain/decide.send.ts | last.admittedAt >= over → false
it("ED-STOP-TABLE: A Stop that lists the words its control drew takes back exactly those still waiting, and stops the turn at work only when the person saw that turn or listed a message in it; one with no list stops the turn at work with all that waits behind it; breaks: a Stop loses a message nobody saw, or stops the next person's turn", () => {
  const ben = { kind: "person", subject: "ben" } as const;
  const at = (ms: number, command: Command, by?: typeof ben) => ({
    command,
    at: T0 + ms,
    ...(by === undefined ? {} : { by }),
  });
  /** The conversation on a new web, which lists what it drew. */
  const drew = (...ordinals: ReadonlyArray<number>) =>
    ({ _tag: "Stop", expectTurnId: r(1), waiting: ordinals.map(r) }) as Command;
  /** The sidebar and an older web name the turn they saw and list nothing. */
  const named = { _tag: "Stop", expectTurnId: r(1) } as Command;
  /** The canvas names no turn. */
  const canvas = stop();
  const begun = (run: number, ms: number) => [at(ms, prepared(run)), at(ms, sent(run))];
  const heard = signal({
    kind: "item-opened",
    turn: T(1),
    key: "said",
    by: { kind: "mate" },
    body: { kind: "note", text: "On it.", streaming: false, answer: false },
  } as never);

  const twoWait = [...running, at(1, send("drawn")), at(2, send("not drawn"), ben)];
  const heldTurn = [...twoWait, limitedSignal(false)];
  const heldLeftHelpers = [...running, helper(1), limitedSignal(false)];
  const listedRuns = [
    ...running,
    ended(1),
    at(1, send("drawn")),
    ...begun(2, 1),
    at(2, send("drawn too"), ben),
    at(3, send("not drawn")),
  ];
  const nextPersons = [
    ...running,
    ended(1),
    at(1, send("the next person's"), ben),
    ...begun(2, 1),
    at(2, send("drawn")),
    at(3, send("not drawn"), ben),
  ];
  // Queued before the turn seen ended, at work since.
  const queuedBehind = (by?: typeof ben) => [
    ...running,
    at(1, send("behind"), by),
    at(2, ended(1)),
    ...begun(2, 2),
    at(3, send("waits"), by),
  ];
  const behindLeftHelpers = [...queuedBehind(ben).slice(0, -1), at(2, helper(2)), at(3, ended(2))];
  const nothingRuns = [
    ...running,
    heard,
    helper(1),
    limitedSignal(false),
    at(1, send("drawn")),
    at(2, send("not drawn"), ben),
  ];
  // What waited behind a turn that ended unanswered goes on under the same card: its screen names
  // the run it saw at work (ST-STOP-SEEN).
  const wentOn = [
    ...running,
    heard,
    at(1, send("behind")),
    limitedSignal(false),
    resumeOf(1),
    prepared(2),
    opened(2, { session: "s2" }),
    sent(2),
    at(2, send("not drawn"), ben),
  ];
  // The agent opened a turn of its own while the message seen at work was still being prepared.
  const waitsAgain = [
    send(),
    prepared(1),
    opened(1, { steer: false }),
    sent(1),
    ended(1),
    at(1, send("seen")),
    at(2, signal({ kind: "turn-started", turn: T(3), origin: "self", providerTurnId: "own" })),
    at(3, send("not drawn"), ben),
  ];
  const sawNext = { _tag: "Stop", expectTurnId: r(2), waiting: [] } as Command;
  const nextLeftHelpers = [...nextPersons.slice(0, -2), at(2, helper(2)), at(3, ended(2))];

  type Cell = readonly [
    name: string,
    before: Parameters<typeof play>[0],
    command: Command,
    is: "refused" | "taken",
    stops: ReadonlyArray<number>,
    waits: ReadonlyArray<number>,
    closes?: boolean,
  ];
  const cells: ReadonlyArray<Cell> = [
    ["the turn seen runs, listed", twoWait, drew(2), "taken", [1, 2], [3]],
    ["the turn seen runs, none listed", twoWait, drew(), "taken", [1], [2, 3]],
    ["the turn seen runs, named", twoWait, named, "taken", [1, 2, 3], []],
    ["the turn seen runs, canvas", twoWait, canvas, "taken", [1, 2, 3], []],
    ["the turn seen went on as the message behind it, listed", wentOn, sawNext, "taken", [2], [3]],
    ["the message seen waits again, listed", waitsAgain, sawNext, "taken", [2], [4]],
    ["a limit holds it, listed", heldTurn, drew(2), "taken", [1, 2], [3]],
    ["a limit holds it, named", heldTurn, named, "taken", [1], [2, 3]],
    ["a limit holds it, canvas", heldTurn, canvas, "taken", [1], [2, 3]],
    ["a limit holds it with helpers, listed", heldLeftHelpers, drew(), "taken", [1], [], true],
    ["a limit holds it with helpers, named", heldLeftHelpers, named, "taken", [1], [], true],
    ["a limit holds it with helpers, canvas", heldLeftHelpers, canvas, "taken", [1], [], true],
    ["a listed message runs, listed", listedRuns, drew(2, 3), "taken", [2, 3], [4]],
    ["a listed message runs, named", listedRuns, named, "refused", [], [3, 4]],
    ["a listed message runs, canvas", listedRuns, canvas, "taken", [2, 3, 4], []],
    ["another's turn runs, listed", nextPersons, drew(3), "taken", [3], [4]],
    ["another's turn runs, none listed waits", nextPersons, drew(), "refused", [], [3, 4]],
    ["another's turn runs, named", nextPersons, named, "refused", [], [3, 4]],
    ["another's turn runs, canvas", nextPersons, canvas, "taken", [2, 3, 4], []],
    ["another's words behind it run, named", queuedBehind(ben), named, "refused", [], [3]],
    ["another's words behind it left helpers, named", behindLeftHelpers, named, "refused", [], []],
    ["the presser's words behind it run, named", queuedBehind(), named, "taken", [2, 3], []],
    ["another's turn left helpers, listed", nextLeftHelpers, drew(), "refused", [], []],
    ["nothing runs, listed", nothingRuns, drew(2), "taken", [2], [3], true],
    ["nothing runs, none listed", nothingRuns, drew(), "taken", [], [2, 3], true],
    ["nothing runs, named", nothingRuns, named, "taken", [], [2, 3], true],
    ["nothing runs, canvas", nothingRuns, canvas, "taken", [], [2, 3], true],
  ];
  for (const [name, before, command, is, stops, waits, closes = false] of cells) {
    const stopped = play([...before, at(10, command)]);
    expect(stopped.decision, name).toMatchObject(
      is === "taken" ? { _tag: "Accept" } : { _tag: "Reject", rejection: { reason: "run-ended" } },
    );
    expect(
      Object.values(stopped.state.runs).flatMap((run) =>
        run.stopAsked === null ? [] : [run.ordinal],
      ),
      name,
    ).toEqual(stops);
    expect(stopped.state.queue, name).toEqual(waits.map(r));
    expect(
      stopped.effects.some(({ kind }) => kind === "session.close"),
      name,
    ).toBe(closes);
  }

  // What waited on goes next: at the turn's end, or at the reset.
  expect(play([...twoWait, at(10, drew(2)), ended(1)]).state.activeRunId).toBe(r(3));
  expect(play([...heldTurn, at(10, drew(2)), resumeOf(1)]).state.activeRunId).toBe(r(3));

  // The same Stop again, before the turn is over and after it.
  const twice = play([...twoWait, at(10, drew(2)), at(11, drew(2))]);
  expect(twice.state.queue).toEqual([r(3)]);
  const late = play([...twoWait, at(10, drew(2)), at(11, ended(1)), at(12, drew(2))]);
  expect(late.decision).toMatchObject({ _tag: "Reject", rejection: { reason: "run-ended" } });
  expect(late.state.runs[r(3)]).toMatchObject({ stopAsked: null, end: null });

  // Two waiting messages of one person go as one turn: a Stop that lists either stops it, and both
  // messages say the same of their way.
  const oneTurn = [...running, at(1, send("first")), at(2, send("second")), at(3, ended(1))];
  expect(play(oneTurn).state.runs[r(3)]?.folded.map(({ runId }) => runId)).toEqual([r(2)]);
  for (const listed of [drew(2, 3), drew(2), drew(3)]) {
    const { state, events } = play([...oneTurn, at(10, listed)]);
    expect(state.activeRunId).toBeNull();
    expect(state.queue).toEqual([]);
    expect(
      events
        .flatMap((event) =>
          event._tag === "ItemUpdated" && event.body.kind === "person"
            ? [[event.body.text, event.body.delivery.state]]
            : [],
        )
        .toSorted(),
    ).toEqual([
      ["first", "refused"],
      ["second", "refused"],
    ]);
  }
});

// witness: apps/server/src/engine/domain/decide.queue.ts | (wake.joins === null || state.runs[wake.joins]?.stopAsked == null) && → true &&
it("ED-STOP-OLDWAKE: A resume armed for work its person had stopped starts nothing when it fires; breaks: a wake kept from an earlier version starts the stopped work", () => {
  const { state } = play([...running, limitedSignal(false)]);
  const kept = {
    ...state,
    runs: {
      ...state.runs,
      [r(1)]: {
        ...state.runs[r(1)]!,
        stopAsked: { by: { kind: "person", subject: "ana" }, at: T0 },
      },
    },
  } as typeof state;
  expect(play([resumeOf(1)], kept).state.runs[r(2)]).toBeUndefined();
  expect(play([resumeOf(1)], state).state.runs[r(2)]).toMatchObject({ joins: r(1) });
});

const piece = (
  work: string,
  extra: Partial<Extract<ProviderSignal, { kind: "work-upserted" }>> = {},
): Command =>
  signal({
    kind: "work-upserted",
    work,
    origin: T(1),
    workKind: "helper",
    status: "running",
    title: work,
    ...extra,
  });
const drawing = (stopsWork: boolean) => [
  send(),
  prepared(1),
  opened(1, { stopsWork }),
  sent(1),
  piece("farms"),
  piece("shops"),
  piece("barns", { helper: "farms" }),
];
const pieceOf = (scene: ReturnType<typeof play>, work: string) =>
  Object.values(scene.state.items).find((item) => item.key === work);
const offeredAlone = (scene: ReturnType<typeof play>) =>
  Object.values(scene.state.items).flatMap((item) =>
    item.body.kind === "work" && item.body.stoppable === true ? [item.key] : [],
  );
const stopFarms: Command = { _tag: "StopWork", itemId: pieceOf(play(drawing(true)), "farms")!.id };

// witness: apps/server/src/engine/domain/decide.send.ts | item.by.helperId === piece.work && → item.by.helperId !== piece.work &&
it("ED-STOPONE: A Stop of one helper asks for that helper and the ones it started, never for its siblings, its run or its session; breaks: stopping one subagent stops the others, or leaves the ones it started at work for nobody", () => {
  const stopped = play([...drawing(true), stopFarms]);
  expect(
    stopped.effects.map(({ kind, payload }) => [kind, (payload as { work?: string }).work]),
  ).toEqual([
    ["provider.stopWork", "farms"],
    ["provider.stopWork", "barns"],
  ]);
  expect(stopped.state.runs[r(1)]).toMatchObject({ state: "running", stopAsked: null });
  expect(stopped.state.closing).toBeNull();
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (failure !== null && !timedOut) onlyStopsWhole(b, id); → if (timedOut) onlyStopsWhole(b, id);
it("ED-STOPONE-REFUSED: A helper its driver would not stop runs on and is offered a Stop of its own no more, as none is on an agent that stops only whole; breaks: a press that names one subagent does nothing however often it is pressed", () => {
  const asked = play([...drawing(true), stopFarms]);
  const refused = play([
    ...drawing(true),
    stopFarms,
    {
      _tag: "EffectSettled",
      effectId: asked.effects[0]!.effectId,
      outcome: { kind: "failed", reason: "No such task." },
    },
  ]);
  expect(pieceOf(refused, "farms")?.body).toMatchObject({ status: "running" });
  expect(offeredAlone(refused)).toEqual(["shops", "barns"]);
  expect(offeredAlone(play(drawing(false)))).toEqual([]);
  expect(play([...drawing(false), stopFarms]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "run-not-running" },
  });
});

const deadline = (steps: Parameters<typeof play>[0]) => {
  const wake = Object.values(play(steps).state.wakes).find((w) => w.kind === "stop-deadline");
  expect(wake?.joins).toBe(r(1));
  return {
    command: { _tag: "WakeFired", wakeId: wake!.id, armedSeq: wake!.armedSeq } as const,
    at: wake!.dueAt,
  };
};

// witness: apps/server/src/engine/domain/decide.sessions.ts | const STOP_GRACE_MS = 45_000; → const STOP_GRACE_MS = 60_000;
it("ED-STOP-BOUND: A single Stop gives the agent 45 seconds and ends the run within a minute even if the interrupt or close never answers", () => {
  for (const replies of [
    [],
    [settled(r(1), "provider.interrupt", { kind: "ok" })],
    [settled(r(1), "provider.interrupt", { kind: "ok", value: { deferred: true } })],
  ]) {
    const asked = [...running, stop(), ...replies];
    const fire = deadline(asked);
    expect(fire.at).toBe(T0 + 45_000);
    const closing = [...asked, fire];
    expect(play(closing).effects).toMatchObject([
      { kind: "session.close", payload: { until: T0 + 60_000, generation: 1 } },
    ]);
    const expire = deadline(closing);
    expect(expire.at).toBe(T0 + 60_000);
    const done = play([...closing, expire]);
    expect(done.state.runs[r(1)]?.end?.kind).toBe("stopped");
    expect(done.state.session).toBeNull();
    expect(done.state.activeRunId).toBeNull();
  }
  for (const failure of [
    settled(r(1), "provider.interrupt", { kind: "timed-out", after: 100 }),
    signal({ kind: "interrupt-failed", turn: T(1) }),
  ]) {
    expect(play([...running, stop(), failure]).effects).toMatchObject([{ kind: "session.close" }]);
  }
});

// witness: apps/server/src/engine/domain/decide.runs.ts | b.now >= run.stopAsked.at + STOP_GRACE_MS → b.now < 0
it("ED-STOP-UNANSWERED: A run whose agent let the Stop's time pass is recorded as one that did not answer, and one whose session closed at once is not; breaks: a person is told the agent ignored a Stop it never had time to answer, or never told it did", () => {
  const asked = [...running, stop()];
  const fire = deadline(asked);
  const closed = settled("s1", "session.close", { kind: "ok" });
  const sourceOf = (steps: Parameters<typeof play>[0]) => play(steps).state.runs[r(1)]?.endSource;
  expect(sourceOf([...asked, fire, { command: closed, at: fire.at + 500 }])).toBe(
    "stop-unanswered",
  );
  expect(sourceOf([...asked, fire, deadline([...asked, fire])])).toBe("stop-unanswered");
  const failed = signal({ kind: "interrupt-failed", turn: T(1) });
  expect(sourceOf([...asked, failed, closed])).toBe("inferred-from-close");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (deadline !== undefined) → if (deadline !== undefined && source !== "inferred-from-restart")
it("ED-STOP-FENCE: A second Stop closes once and an old deadline cannot stop the next run after a turn ends or the server restarts", () => {
  const asked = [...running, stop(), send("next")];
  const fire = deadline(asked);
  const twice = [...asked, stop(1)];
  expect(deadline([...twice, fire])).toEqual(deadline(twice));
  const boot: Command = { _tag: "Recovered", bootId: "boot" as never, cutEffects: [] };
  const closed = settled("s1", "session.close", { kind: "ok" });
  for (const end of [
    [boot],
    [fire, boot],
    [stop(1), fire, closed],
    [ended(1, { kind: "interrupted" })],
    [fire, deadline([...asked, fire])],
  ]) {
    const steps = [...asked, ...end];
    expect(Object.values(play(steps).state.wakes).some((w) => w.kind === "stop-deadline")).toBe(
      false,
    );
    const next = play([
      ...steps,
      prepared(2),
      opened(2, { session: "s2" }),
      sent(2),
      fire,
      closed,
      settled(r(1), "provider.interrupt", { kind: "failed", reason: "late" }),
    ]);
    expect(next.log.filter((e) => e._tag === "SessionClosing").length).toBeLessThanOrEqual(1);
    expect(next.log.filter((e) => e._tag === "RunEnded")).toHaveLength(1);
    expect(next.state.runs[r(2)]).toMatchObject({
      state: "running",
      sessionId: "s2",
      stopAsked: null,
    });
  }
});
