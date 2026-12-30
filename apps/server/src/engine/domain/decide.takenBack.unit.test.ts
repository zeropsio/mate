import { expect, it } from "vite-plus/test";
import { engineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import {
  itemId,
  type EffectOutcome,
  type ItemId,
  type Principal,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { lastEndedRun } from "./state.ts";
import {
  atWork,
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  sent,
  settled,
  signal,
  stop,
  T0,
  turnEnded,
  withdraw,
} from "../testing/scene.ts";

const steer = (text = "more"): Command => ({ _tag: "Steer", runId: r(1), text });
const into = itemId(r(1), 3);
const steered = settled(into, "provider.steer", { kind: "ok" });
const steerFailed = settled(into, "provider.steer", { kind: "failed", reason: "no live session" });
const atWorkWith = (steerTaken: boolean) => [
  send("go"),
  prepared(1),
  opened(1, { steer: true, steerTaken }),
  sent(1),
  atWork(1),
  steer(),
];
const recovered = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] } as const;
const inPlan = send("then this", { settings: { runtimeMode: "approval-required" } });
const openedAs = (runtimeMode: string, run = 1): Command => {
  const command = opened(run) as Extract<Command, { _tag: "EffectSettled" }>;
  const outcome = command.outcome as Extract<EffectOutcome, { kind: "ok" }>;
  return {
    ...command,
    outcome: { kind: "ok", value: { ...(outcome.value as object), runtimeMode } },
  };
};

// witness: apps/server/src/engine/domain/decide.send.ts | if (run.state === "admitted" && run.folded.length === 0 && ownWords(run)) → if (false)
it("ED-BACK-OPENING: A message taken back while its session opens or its sender is admitted ends unsent, as one that waits does, and the next one goes on that session, its settings read anew; one already joined with another keeps going, and says so; breaks: Don't send is refused with 'Its agent has the message' though nothing was sent, or the next message runs under the mode of the one taken back", () => {
  for (const before of [[send("go")], [send("go"), prepared(1)]]) {
    const back = play([...before, withdraw(1)]);
    expect(back.state.runs[r(1)]).toMatchObject({
      state: "ended",
      admittedAt: null,
      end: { kind: "stopped" },
      personBody: { delivery: { state: "refused" } },
    });
    expect(back.state).toMatchObject({ activeRunId: null, queue: [] });
  }
  const next = [send("go"), prepared(1), withdraw(1), inPlan, prepared(2)];
  const waits = play(next);
  expect(waits.effects).toEqual([]);
  const late = play([...next, openedAs("full-access")]);
  expect(late.effects.map(({ kind }) => kind)).toEqual(["session.close"]);
  const fits = play([...next, openedAs("approval-required")]);
  expect(fits.effects).toMatchObject([{ kind: "provider.send", runId: r(2) }]);
  const failed = play([
    ...next,
    settled(r(1), "session.open", { kind: "failed", reason: "no agent" }),
  ]);
  expect(failed.effects).toMatchObject([{ kind: "session.open", runId: r(2) }]);

  const joined = [...running, send("also"), send("and"), turnEnded];
  for (const run of [2, 3]) {
    expect(play([...joined, withdraw(run)]).decision).toMatchObject({
      _tag: "Reject",
      rejection: {
        reason: "run-not-running",
        detail: "It is on its way to the agent together with another message.",
      },
    });
  }
});

// witness: apps/server/src/engine/domain/decide.send.ts | !neverLetStart(other) && → true &&
it("ED-BACK-RETRY: A message taken back after a run broke off is no work that came after it: Try again still goes on with that run; breaks: a later message the person took back leaves the failed one with no way on", () => {
  const broke = [
    ...running,
    ended(1, { kind: "failed", class: "unknown", words: "x" }),
    send("later"),
    withdraw(2),
  ];
  const again = play([...broke, send("Try again", { continues: r(1) })]);
  expect(again.decision._tag).toBe("Accept");
  expect(again.state.runs[r(3)]).toMatchObject({ joins: r(1), state: "admitted" });
  const worked = [
    ...running,
    ended(1, { kind: "failed", class: "unknown", words: "x" }),
    send("new"),
    stop(2),
  ];
  expect(play([...worked, send("Try again", { continues: r(1) })]).decision._tag).toBe("Reject");
});

// witness: apps/server/src/engine/domain/evolve.ts | lastPersonSeq: lastPersonSeqAfter(ended, ended.runs[event.runId]), → lastPersonSeq: state.lastPersonSeq,
it("ED-BACK-GOESON: A message taken back while it waited replaces no work: what a usage limit or a restart cut goes on once, and another message still waiting keeps its place; breaks: the work the card said would go on stays stopped for good", () => {
  const resets = T0 + 60_000;
  const limited = [
    ...running,
    atWork(),
    signal({ kind: "usage-limit", resetsAt: resets, parks: true }),
  ];
  const reset = fired("usage-resume", r(1), resets);
  const goesOn = fired("restart-continuation", r(1), T0);
  const rows: ReadonlyArray<readonly [string, Parameters<typeof play>[0], ReadonlyArray<string>]> =
    [
      ["limit", [...limited, send("later"), withdraw(2), reset, reset], [r(3)]],
      [
        "limit, both back",
        [...limited, send("b"), send("c"), withdraw(2), withdraw(3), reset],
        [r(4)],
      ],
      ["limit, one still waits", [...limited, send("b"), send("c"), withdraw(3), reset], []],
      [
        "restart",
        [...running, atWork(), send("later"), withdraw(2), recovered, goesOn, goesOn],
        [r(3)],
      ],
      [
        "restart, one still waits",
        [...running, atWork(), send("b"), send("c"), withdraw(3), recovered, goesOn],
        [],
      ],
      [
        "restart, back after it",
        [...running, atWork(), recovered, send("b"), withdraw(2), goesOn],
        [r(3)],
      ],
    ];
  for (const [name, steps, onward] of rows) {
    const { runs } = play(steps).state;
    const joined = Object.values(runs).filter((run) => run.joins === r(1));
    expect(
      joined.map(({ id }) => id),
      name,
    ).toEqual(onward);
  }
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (effect.kind === "provider.steer" && run !== undefined) lateSteer(b, id, outcome, failure); → if (false) return;
it("ED-STEER-LATE: A message sent into a turn that ended before its send settled says how that came out: refused, it reads not delivered with why; taken, it closes as sent; one a Stop left to take back stays so; breaks: words that never reached the agent read as sent for ever", () => {
  for (const steerTaken of [false, true]) {
    const failed = play([...atWorkWith(steerTaken), turnEnded, steerFailed]);
    expect(failed.events).toMatchObject([
      { _tag: "EffectOutcomeRecorded" },
      { _tag: "ItemUpdated" },
      {
        _tag: "ItemClosed",
        itemId: into,
        body: { delivery: { state: "refused", why: "no live session" } },
      },
    ]);
    expect(failed.state.items[into]).toBeUndefined();
  }
  const took = play([...atWorkWith(false), turnEnded, steered]);
  expect(took.events.at(-1)).toMatchObject({
    _tag: "ItemClosed",
    body: { delivery: { state: "steered" } },
  });
  const read = play([...atWorkWith(true), turnEnded, steered]);
  expect(read.state.items[into]).toBeDefined();
  // Read, then its turn ends before its send settles: nothing of it is left to send again.
  const readFirst = [
    ...atWorkWith(true),
    signal({ kind: "message-taken", turn: into as string as TurnHandle }),
    turnEnded,
    steered,
    { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] } as const,
  ];
  expect(Object.keys(play(readFirst).state.runs)).toEqual([r(1)]);
  const stopped = play([
    ...atWorkWith(true),
    stop(),
    ended(1, { kind: "interrupted" }),
    steerFailed,
  ]);
  expect(stopped.state.items[into]?.body).toMatchObject({ delivery: { unread: "waits" } });
});

const restart: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const interrupted = ended(1, { kind: "interrupted" });
const exited = signal({ kind: "session-exited", reason: "exit 137" });
/** What happens to a message on its way as the person stops the turn, and how it reads in the end. */
const STOPPED_ON_ITS_WAY = [
  ["the agent takes it", [stop(), interrupted, steered], "steered"],
  ["it fails after the turn", [stop(), interrupted, steerFailed], "refused: no live session"],
  [
    "it fails before the turn's end",
    [stop(), steerFailed, interrupted],
    "refused: no live session",
  ],
  [
    "the next turn begins, it fails",
    [stop(), interrupted, send("next"), prepared(2), sent(2), steerFailed],
    "refused: no live session",
  ],
  ["a restart after the turn", [stop(), interrupted, restart], "unknown"],
  ["a restart before the turn's end", [stop(), restart], "unknown"],
  ["its agent exits after the turn", [stop(), interrupted, exited], "unknown"],
  [
    "not stopped, the next turn begins, it fails",
    [turnEnded, send("next"), prepared(2), sent(2), steerFailed],
    "refused: no live session",
  ],
] as const;

// witness: apps/server/src/engine/domain/decide.runs.ts | ? !reportsPickup(b.state) && steerOnItsWay(b.state, item) → ? false
it("ED-STEER-STOPPED: A message still on its way as the person stops the turn says how that came out, where its agent reports no pickup too, and nothing sends it again; breaks: words that never reached the agent read as sent for ever, or a Stop is undone by the message it caught on its way", () => {
  const rows = STOPPED_ON_ITS_WAY.map(([name, after]) => {
    const { log, state } = play([...atWorkWith(false), ...after]);
    const last = log.findLast(
      (event) =>
        (event._tag === "ItemUpdated" || event._tag === "ItemClosed") && event.itemId === into,
    );
    const body = last !== undefined && "body" in last ? last.body : undefined;
    const delivery = body?.kind === "person" ? body.delivery : undefined;
    const why = delivery?.why === undefined ? "" : `: ${delivery.why}`;
    expect(state.items[into], name).toBeUndefined();
    expect(
      Object.values(state.runs).some((run) => run.text.includes("more")),
      name,
    ).toBe(false);
    return [name, `${delivery?.state}${why}`];
  });
  expect(rows).toEqual(STOPPED_ON_ITS_WAY.map(([name, , reads]) => [name, reads]));
});

// witness: apps/server/src/engine/domain/decide.runs.ts | (end.kind !== "stopped" || end.by.kind !== "person") → (end.kind !== "stopped" || end.by.kind === "engine")
it("ED-STEER-CREWSTOP: A crew Stop leaves unread words for the crew at turn end and a direct Stop lets the author take them back", () => {
  const crewmate = {
    command: {
      _tag: "AssignAgent",
      agent: {
        instanceId: "claudeAgent",
        driver: "claudeAgent",
        model: null,
        profile: { kind: "crewmate", id: "backend", name: "Backend" },
      },
    } as Command,
    by: { kind: "engine" } as const,
  };
  const crew = { command: stop(1), by: { kind: "crew", startedBy: "user-1" } } as const;
  const automatic = { command: stop(1), by: { kind: "engine" } } as const;
  for (const [ask, end, back] of [
    [crew, interrupted, false],
    [automatic, interrupted, false],
    [stop(), interrupted, true],
    [crew, turnEnded, true],
  ] as const) {
    const { events, state } = play([crewmate, ...atWorkWith(true), steered, ask, end]);
    const take = play([{ _tag: "TakeBack", itemId: into }], state);
    if (back) {
      expect(take.decision._tag).toBe("Accept");
    } else {
      expect(take.decision._tag).toBe("Reject");
      expect(state.items[into]).toBeUndefined();
      expect(
        events
          .filter((e) => e._tag === "RunEnded" || (e._tag === "ItemClosed" && e.itemId === into))
          .map((e) => e._tag),
      ).toEqual(["RunEnded", "ItemClosed"]);
    }
  }
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (!unreadSteer(item)) return; → return;
it("ED-STEER-DROPPED: A message its agent refused reads not delivered with why, in the turn it was sent into or after it; one the agent took, or one a Stop left to take back, stays as it is; breaks: Claude refuses a message and the person waits for an answer to it", () => {
  const dropped = signal({ kind: "message-dropped", turn: into as string as TurnHandle });
  const said = { delivery: { state: "refused", why: "The agent would not take it." } };
  const during = play([...atWorkWith(true), steered, dropped]);
  expect(during.state.items[into]?.body).toMatchObject(said);
  const after = play([...atWorkWith(true), steered, turnEnded, dropped]);
  expect(after.events.at(-1)).toMatchObject({ _tag: "ItemClosed", itemId: into, body: said });
  const taken = signal({ kind: "message-taken", turn: into as string as TurnHandle });
  expect(play([...atWorkWith(true), steered, taken, dropped]).events).toEqual([]);
  const stopped = [...atWorkWith(true), steered, stop(), ended(1, { kind: "interrupted" })];
  expect(play([...stopped, dropped]).events).toEqual([]);
});

const inOwnTurn = [
  send("go"),
  prepared(1),
  opened(1, { steer: true, selfTurns: true, steerTaken: true }),
  sent(1),
  turnEnded,
  send("next"),
  signal({
    kind: "turn-started",
    turn: "own-1" as TurnHandle,
    origin: "self",
    providerTurnId: "p2",
  }),
  prepared(2),
];
const ownEnded = signal({
  kind: "turn-ended",
  turn: "own-1" as TurnHandle,
  outcome: { kind: "completed" },
  source: "agent",
});

// witness: apps/server/src/engine/domain/decide.queue.ts | run.personBody?.delivery.state === "steered" && → false &&
it("ED-STEER-OWN: A message that went into the agent's own turn and was refused, or failed on its way, reads not delivered, while that turn runs or after it; a Stop's own cancel changes nothing; breaks: words the agent never had read as sent, and the person waits for an answer", () => {
  const own = itemId(r(2), 1);
  const dropped = signal({ kind: "message-dropped", turn: own as string as TurnHandle });
  const failed = settled(own, "provider.steer", { kind: "failed", reason: "gone" });
  const took = settled(own, "provider.steer", { kind: "ok" });
  expect(play(inOwnTurn).state.runs[r(2)]).toMatchObject({
    state: "running",
    personBody: { delivery: { state: "steered" } },
  });
  const refused = "The agent would not take it.";
  for (const { rest, why } of [
    { rest: [took, dropped], why: refused },
    { rest: [took, ownEnded, dropped], why: refused },
    { rest: [failed], why: "gone" },
    { rest: [ownEnded, failed], why: "gone" },
  ]) {
    const said = play([...inOwnTurn, ...rest]);
    expect(said.events.at(-1)).toMatchObject({ _tag: "ItemUpdated", itemId: own });
    expect(said.state.runs[r(2)]?.personBody?.delivery).toMatchObject({ state: "refused", why });
  }
  expect(play([...inOwnTurn, took, stop(), dropped]).events).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | run.startedAt !== null && run.personBody?.delivery.state === "refused"; → false;
it("ED-STEER-REFUSED-RESUME: If the agent refuses a message in its own silent turn, a restart or a usage reset continues the work without sending that message again", () => {
  const refused = [
    ...inOwnTurn,
    settled(itemId(r(2), 1), "provider.steer", { kind: "failed", reason: "gone" }),
  ];
  expect(play([...refused, restart]).state.runs[r(2)]).toMatchObject({
    end: { kind: "cut-by-restart" },
    personBody: { delivery: { state: "refused" } },
  });
  const reset = T0 + 3_600_000;
  const resumed = play([
    ...refused,
    signal({ kind: "usage-limit", resetsAt: reset, parks: true }),
    settled("s1", "session.close", { kind: "ok" }),
    fired("usage-resume", r(2), reset),
    prepared(3),
    opened(3, { session: "s2" }),
  ]);
  expect(resumed.effects).toMatchObject([
    { kind: "provider.send", payload: { text: expect.not.stringContaining("next") } },
  ]);
});

// witness: apps/server/src/engine/domain/evolve.ts | const unjoined = unsent → const unjoined = unsent && folded === null
it("ED-BACK-CONTINUE: A Continue taken back before it was sent leaves the turn a restart cut as it was, to be continued again; breaks: the card says the work goes on and Continue is refused, though nothing will ever go on", () => {
  const cut = [
    ...running,
    signal({
      kind: "request-opened",
      key: "q1",
      ask: {
        kind: "question",
        questions: [{ id: "0", question: "Which?" }],
        dismissible: false,
      },
      answerable: true,
    }),
    { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] } as const,
  ];
  const press = send("Continue", { continues: r(1) });
  expect(play([...cut, press]).state.runs[r(1)]?.end).toMatchObject({ continuedBy: r(2) });
  const back = [...cut, press, withdraw(2)];
  // The turn that waits stays the one the conversation's header names.
  expect(lastEndedRun(play(back).state)?.id).toBe(r(1));
  expect(play(back).state.runs[r(1)]?.end).toMatchObject({
    kind: "cut-by-restart",
    continuedBy: null,
  });
  expect(play([...back, press]).decision._tag).toBe("Accept");
  // Stopped before it was sent, it went on with nothing either.
  expect(play([...cut, press, stop()]).state.runs[r(1)]?.end).toMatchObject({ continuedBy: null });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | (before.sendAttempts > 0 || (before.startedAt !== null && !neverLeft(before))), → true,
it("ED-BACK-REFUSED: Why the agent's calls were refused reaches it with the next message when the one that was to carry it was taken back unsent, and only once; breaks: the person takes a message back and the agent never hears why, so it retries the refused call blind", () => {
  const why = (words: string) => prepared(1, { kind: "ok", value: { refused: [words] } });
  const block = (...words: ReadonlyArray<string>) =>
    `<zerops-refused>\nCalls of yours refused since your last message, and why:\n${words.map((word) => `- ${word}\n`).join("")}</zerops-refused>\n\n`;
  const told = (steps: Parameters<typeof play>[0]) =>
    play(steps).effects.flatMap(({ kind, payload }) =>
      kind === "provider.send" ? [(payload as { readonly text: string }).text] : [],
    );
  const back = [send("go"), why("Bash: no"), withdraw(1), opened(1), send("next")];
  expect(told([...back, prepared(2)])).toEqual([`${block("Bash: no")}next`]);
  const more = prepared(2, { kind: "ok", value: { refused: ["Edit: no"] } });
  expect(told([...back, more])).toEqual([`${block("Bash: no", "Edit: no")}next`]);
  const after = [...back, prepared(2), sent(2), ended(2), send("last"), prepared(3)];
  expect(told(after)).toEqual(["last"]);
  const never = settled(r(1), "session.open", { kind: "failed", reason: "no agent" });
  expect(told([send("go"), why("Bash: no"), never, send("next"), prepared(2), opened(2)])).toEqual([
    `${block("Bash: no")}next`,
  ]);
  const heard = [send("go"), why("Bash: no"), opened(1), sent(1), ended(1), send("next")];
  expect(told([...heard, prepared(2)])).toEqual(["next"]);
});

const ana: Principal = { kind: "person", subject: "ana" };
const ben: Principal = { kind: "person", subject: "ben" };
type Steps = Parameters<typeof play>[0];
type Played = ReturnType<typeof play>;

/** Each person's message of a conversation as its last event left it. */
const messagesOf = ({ log }: Played) => {
  const items = new Map<string, Record<string, unknown>>();
  for (const event of log) {
    if (event._tag !== "ItemOpened" && event._tag !== "ItemUpdated" && event._tag !== "ItemClosed")
      continue;
    if (event.body.kind !== "person") continue;
    const before =
      items.get(event.itemId) ??
      (event._tag === "ItemOpened"
        ? { id: event.itemId, runId: event.runId, seq: event.seq, at: event.at, by: event.by }
        : {});
    items.set(event.itemId, { ...before, ...event.body, takenBack: event.body.takenBack });
  }
  return [...items.values()];
};

/** What a page reads of the conversation (`engineWordsBack`), by the id of each message. */
const drawnBack = (played: Played): Record<string, string> => {
  const facts: Record<string, ReadonlyArray<object>> = {
    mateEngineRun: Object.values(played.state.runs),
    mateEngineItem: messagesOf(played),
  };
  const read = {
    fact: (family: string, id: string) => ({
      kind: "known",
      value: facts[family]?.find((fact) => (fact as { readonly id: string }).id === id) ?? {},
    }),
    index: (name: string) =>
      (name === "engineRunsIn" ? facts.mateEngineRun : facts.mateEngineItem)?.map(
        (fact) => (fact as { readonly id: string }).id,
      ),
  } as never;
  const back = engineWordsBack.derive(read, {
    environmentId: "env",
    conversationId: played.state.conversationId,
  });
  const idOf = (sendId: string) =>
    messagesOf(played).find((message) => message.sendId === sendId)?.id as string;
  return Object.fromEntries(
    back.map(({ messageId, withdrawn, byAnother }) => [
      idOf(messageId),
      byAnother === true ? "stopped" : withdrawn ? "withdrawn" : "refused",
    ]),
  );
};

const takeBack = (run: number, by: Principal = ana) => ({
  command: { _tag: "TakeBack", itemId: itemId(r(run), 1) } as Command,
  by,
});
const refusedSignIn = (run: number) =>
  prepared(run, { kind: "failed", reason: "Your sign-in has expired.", refused: true } as never);
const noSession = settled(r(1), "session.open", { kind: "failed", reason: "no agent" });

// witness: apps/server/src/engine/domain/evolve.ts | if (returnedWords(run)) needed.add(run.id); → if (run.id === "") needed.add(run.id);
it("ED-WORDS-KEPT: A waiting message somebody else's Stop cancels stays its author's until a composer took it, once; breaks: Ben's words are gone when Ana stops the conversation and Ben comes back to it a day later", () => {
  const stopped = [...running, { command: send("and the menu"), by: ben }, stop(2)];
  const later = Array.from({ length: 20 }, (_, at) => {
    const run = at + 3;
    return [send("more"), prepared(run), sent(run), ended(run)];
  }).flat();
  const cancelled: Steps = [...stopped, turnEnded, ...later];
  expect(play(cancelled).state.runs[r(2)]?.personBody).toMatchObject({
    text: "and the menu",
    back: { why: "stopped", by: ana },
    delivery: { state: "refused" },
  });
  const taken = play([...cancelled, takeBack(2, ben)]);
  expect(taken.events).toMatchObject([
    {
      _tag: "ItemUpdated",
      itemId: itemId(r(2), 1),
      body: { text: "and the menu", takenBack: true, back: { why: "stopped" } },
    },
  ]);
  expect(play([...cancelled, takeBack(2, ben), takeBack(2, ben)]).decision).toMatchObject({
    _tag: "Reject",
    rejection: { reason: "unknown-run" },
  });
  // Nobody needs them any more: its run goes as any other does.
  const over = play([
    ...cancelled,
    takeBack(2, ben),
    send("on"),
    prepared(23),
    sent(23),
    ended(23),
  ]);
  expect(over.state.runs[r(2)]).toBeUndefined();
});

/** Ben's or Ana's message waits for its admission in a turn the agent opened itself. */
const waitsInOwnTurn = (by: Principal): Steps => [
  ...atWorkWith(true).slice(0, -1),
  turnEnded,
  { command: send("also"), by },
  signal({ kind: "turn-started", turn: "bg" as TurnHandle, origin: "self", providerTurnId: "bg" }),
];
const theirTurnEnded = signal({
  kind: "turn-ended",
  turn: "bg" as TurnHandle,
  outcome: { kind: "interrupted" },
  source: "agent",
});

/** Each way a run ends, and whose words come back by it. */
const ENDS: ReadonlyArray<
  readonly [name: string, steps: Steps, back: Readonly<Record<ItemId, string>>]
> = [
  ["admission refuses it", [send("go"), refusedSignIn(1)], { [itemId(r(1), 1)]: "refused" }],
  [
    "its session does not open",
    [send("go"), prepared(1), noSession],
    { [itemId(r(1), 1)]: "refused" },
  ],
  [
    "admission refuses two sent as one",
    [...running, send("also"), send("and"), turnEnded, refusedSignIn(3)],
    { [itemId(r(2), 1)]: "refused", [itemId(r(3), 1)]: "refused" },
  ],
  [
    "a Try again is refused too",
    [send("go"), refusedSignIn(1), send("Try again.", { continues: r(1) }), refusedSignIn(2)],
    { [itemId(r(1), 1)]: "refused" },
  ],
  [
    "its author takes it back",
    [...running, send("also"), withdraw(2)],
    { [itemId(r(2), 1)]: "withdrawn" },
  ],
  [
    "its author takes it back as its session opens",
    [send("go"), prepared(1), withdraw(1)],
    { [itemId(r(1), 1)]: "withdrawn" },
  ],
  [
    "another person's Stop cancels it",
    [...running, { command: send("also"), by: ben }, stop(2)],
    { [itemId(r(2), 1)]: "stopped" },
  ],
  ["a Stop as it is let in", [send("go"), stop(1)], { [itemId(r(1), 1)]: "withdrawn" }],
  [
    "another person's Stop as its session opens",
    [{ command: send("go"), by: ben }, prepared(1), stop(1)],
    { [itemId(r(1), 1)]: "stopped" },
  ],
  [
    "another person's Stop as two sent as one are let in",
    [
      ...running,
      { command: send("also"), by: ben },
      { command: send("and"), by: ben },
      turnEnded,
      stop(3),
    ],
    { [itemId(r(2), 1)]: "stopped", [itemId(r(3), 1)]: "stopped" },
  ],
  [
    "a Stop as a Try again is let in",
    [send("go"), refusedSignIn(1), send("Try again.", { continues: r(1) }), stop(2)],
    { [itemId(r(1), 1)]: "refused" },
  ],
  [
    "a Stop, and its send then proves it never arrived",
    [
      send("go"),
      prepared(1),
      opened(1),
      stop(),
      signal({ kind: "session-exited", reason: "exit 137" }),
      settled(r(1), "provider.send", { kind: "failed", reason: "gone", undelivered: true }),
    ],
    { [itemId(r(1), 1)]: "withdrawn" },
  ],
  [
    "a Stop, and its send may have arrived",
    [
      send("go"),
      prepared(1),
      opened(1),
      stop(),
      signal({ kind: "session-exited", reason: "exit 137" }),
      settled(r(1), "provider.send", { kind: "failed", reason: "gone", undelivered: "unknown" }),
    ],
    {},
  ],
  [
    "its author stops the agent's own turn it waits in",
    [...waitsInOwnTurn(ana), stop(2), prepared(2), theirTurnEnded],
    { [itemId(r(2), 1)]: "withdrawn" },
  ],
  [
    "another person stops the agent's own turn it waits in",
    [...waitsInOwnTurn(ben), stop(2), theirTurnEnded],
    { [itemId(r(2), 1)]: "stopped" },
  ],
  [
    "admission refuses it in the agent's own turn",
    [...waitsInOwnTurn(ana), refusedSignIn(2)],
    { [itemId(r(2), 1)]: "refused" },
  ],
  [
    "the agent's own turn is stopped once admission refused it there",
    [...waitsInOwnTurn(ana), refusedSignIn(2), stop(2), theirTurnEnded],
    { [itemId(r(2), 1)]: "refused" },
  ],
  [
    "the agent's own turn is stopped once it was let in there",
    [...waitsInOwnTurn(ana), prepared(2), stop(2), theirTurnEnded],
    {},
  ],
  [
    "its send fails",
    [
      send("go"),
      prepared(1),
      opened(1),
      settled(r(1), "provider.send", { kind: "failed", reason: "gone" }),
    ],
    {
      [itemId(r(1), 1)]: "refused",
    },
  ],
  [
    "its session exits as it is sent",
    [send("go"), prepared(1), opened(1), signal({ kind: "session-exited", reason: "exit 137" })],
    {},
  ],
  ["its turn completes", [...running, turnEnded], {}],
  ["its turn fails", [...running, ended(1, { kind: "failed", class: "unknown", words: "x" })], {}],
  ["its turn is stopped", [...running, stop(), ended(1, { kind: "interrupted" })], {}],
  ["its session exits", [...running, signal({ kind: "session-exited", reason: "exit 137" })], {}],
  [
    "a restart cuts it",
    [...running, { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] }],
    {},
  ],
];

// witness: apps/server/src/engine/domain/decide.runs.ts | body: { ...message.body, delivery: said, ...cameBack }, → body: { ...message.body, delivery: said },
it("ED-WORDS-REFUSED: A message whose run ended before any agent had it says who may have its words: refused, as admission did, each folded into its turn too; taken back by its author; or cancelled by another person's Stop; and it says so in just the ends whose words a page gives back; breaks: words nobody read are gone from the conversation, and no record says whose they are", () => {
  const rows = ENDS.map(([name, steps]) => {
    const played = play(steps);
    const back = Object.fromEntries(
      messagesOf(played).flatMap((message) =>
        message.back === undefined
          ? []
          : [[message.id as string, (message.back as { readonly why: string }).why]],
      ),
    );
    return [name, { engine: back, page: drawnBack(played) }];
  });
  expect(rows).toEqual(ENDS.map(([name, , back]) => [name, { engine: back, page: back }]));
});

// witness: apps/server/src/engine/domain/decide.steer.ts | refuseAnothers(b, run.principal); → void run.principal;
it("ED-WORDS-AUTHORS: Nobody takes back another person's message, waiting, left unread by a Stop, or back from a run that never began; another Mate takes back its own as before; breaks: Ana takes Ben's words away from him, and they stand in no box", () => {
  const theirs = {
    _tag: "Reject",
    rejection: { reason: "not-yours", detail: "Only its author can take it back." },
  };
  const waits: Steps = [...running, { command: send("also"), by: ben }];
  expect(play([...waits, withdraw(2)]).decision).toMatchObject(theirs);
  expect(play([...waits, { command: withdraw(2), by: ben }]).decision._tag).toBe("Accept");

  const back: Steps = [...waits, stop(2)];
  expect(play([...back, takeBack(2)]).decision).toMatchObject(theirs);
  expect(play([...back, takeBack(2, ben)]).decision._tag).toBe("Accept");

  const unread: Steps = [
    ...running.slice(0, 2),
    opened(1, { steer: true, steerTaken: true }),
    sent(1),
    atWork(1),
    { command: steer(), by: ben },
    steered,
    stop(),
    ended(1, { kind: "interrupted" }),
  ];
  const take: Command = { _tag: "TakeBack", itemId: into };
  expect(play([...unread, take]).decision).toMatchObject(theirs);
  expect(play([...unread, { command: take, by: ben }]).decision._tag).toBe("Accept");
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (continues !== undefined) sayAgain(b, b.run(run)); → void continues;
it("ED-WORDS-RETRIED: Words a Try again says leave the box that took them, so a try refused too gives them back once more, however often; those of a slash command, which no try says, stay where they are; breaks: a refused message is taken into a box, its Try again empties the box and is refused, and the words are nowhere", () => {
  const first = (text: string): Steps => [send(text), refusedSignIn(1), takeBack(1)];
  const again = (run: number): Steps => [
    send("Try again.", { continues: r(run - 1) }),
    refusedSignIn(run),
  ];
  const message = (steps: Steps) => play(steps).state.runs[r(1)]?.personBody;
  expect(message(first("Fix the footer"))).toMatchObject({ takenBack: true });
  const twice = [...first("Fix the footer"), ...again(2)];
  expect(message(twice)?.back).toBeDefined();
  expect(message(twice)?.takenBack).toBeUndefined();
  const thrice = [...twice, takeBack(1), ...again(3)];
  expect(message(thrice)?.takenBack).toBeUndefined();
  expect(play([...thrice, takeBack(1)]).decision._tag).toBe("Accept");
  expect(message([...first("/review"), ...again(2)])).toMatchObject({ takenBack: true });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | if (refusedInTurn(before) && (back === undefined || back.why === "refused")) return before; → void back;
it("ED-WORDS-INTURN: Words refused in the agent's own turn go with a Try again, though that turn showed work of its own; breaks: the press empties the box that took them, and the agent is told only to try again", () => {
  const step = signal({
    kind: "item-opened",
    turn: "bg" as TurnHandle,
    key: "step",
    by: { kind: "mate" },
    body: { kind: "note", text: "On it.", streaming: true, answer: false },
  });
  const crash = signal({ kind: "session-exited", reason: "exit 137" });
  const again: Steps = [
    ...waitsInOwnTurn(ana),
    refusedSignIn(2),
    takeBack(2),
    step,
    crash,
    send("Try again.", { continues: r(2) }),
  ];
  expect(play(again).state.runs[r(2)]?.personBody).toMatchObject({ back: { why: "refused" } });
  expect(play(again).state.runs[r(2)]?.personBody?.takenBack).toBeUndefined();
  const goes = play([...again, prepared(3), opened(3)]).effects;
  expect(JSON.stringify(goes)).toMatch(/also.*Try again\./);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | sayAgain(b, run, "left"); → void sayAgain;
it("ED-WORDS-LEFT: Words a Try again took to the agent are nobody's to take back any more; breaks: a page opened a day later puts words the agent has answered into the box, and they are sent twice", () => {
  const again: Steps = [
    send("Fix the footer"),
    refusedSignIn(1),
    send("Try again.", { continues: r(1) }),
    prepared(2),
    opened(2),
  ];
  const first = (steps: Steps) => play(steps).state.runs[r(1)]?.personBody;
  expect(first(again)?.back).toBeDefined();
  const heard = first([...again, sent(2)]);
  expect(heard).toMatchObject({ text: "Fix the footer", delivery: { state: "refused" } });
  expect(heard?.back).toBeUndefined();
  expect(play([...again, sent(2), takeBack(1)]).decision._tag).toBe("Reject");
});
