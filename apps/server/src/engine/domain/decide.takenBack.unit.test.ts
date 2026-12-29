import { expect, it } from "vite-plus/test";
import { itemId, type EffectOutcome, type TurnHandle } from "@t3tools/contracts";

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

// witness: apps/server/src/engine/domain/decide.send.ts | !(other.end?.kind === "stopped" && other.admittedAt === null) && → true &&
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

// witness: apps/server/src/engine/domain/decide.queue.ts | run.personBody?.delivery.state !== "refused"; → true;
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

// witness: apps/server/src/engine/domain/decide.queue.ts | (before.sendAttempts > 0 || before.startedAt !== null), → true,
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
