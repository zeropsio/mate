/**
 * A message is answered once, or says that it was not: what becomes of one its agent gave no sign of
 * having read, whatever happens to that agent meanwhile (a login changed, a restart, a limit).
 */
import { expect, it } from "vite-plus/test";
import { requestId } from "@t3tools/contracts";
import type {
  ChatImageAttachment,
  ItemId,
  KnownEngineEvent,
  Principal,
  TurnHandle,
} from "@t3tools/contracts";
import { PUT_ON_BOARD_NOTE } from "@t3tools/shared/userAsk";

import type { Command } from "./command.ts";
import { KEPT_ENDED_RUNS } from "./state.ts";
import {
  admittedAgain,
  atWork,
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  requestOpened,
  running,
  send,
  sent,
  settled,
  signal,
  stop,
  T,
  T0,
  turnEnded,
  withdraw,
} from "../testing/scene.ts";

const MINUTE = 60_000;
type Step = Parameters<typeof play>[0][number];

const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const exited = signal({ kind: "session-exited", reason: "exit 137" });
const closed = settled("s1", "session.close", { kind: "ok" });
const picture = {
  type: "image",
  id: "img-1",
  name: "belts.png",
  mimeType: "image/png",
  sizeBytes: 2048,
} as unknown as ChatImageAttachment;

/** Everything handed to an agent over the steps: each message sent, and each put into a turn. */
const heard = (steps: ReadonlyArray<Step>): ReadonlyArray<string> =>
  steps.flatMap((_, index) =>
    play(steps.slice(0, index + 1)).effects.flatMap((effect) =>
      effect.kind === "provider.send" || effect.kind === "provider.steer"
        ? [(effect.payload as { readonly text: string }).text]
        : [],
    ),
  );

/** Each message of the person's as the conversation last had it: its words and its delivery. */
const reads = (log: ReadonlyArray<KnownEngineEvent>): Readonly<Record<string, string>> =>
  Object.fromEntries(
    log.flatMap((event) =>
      (event._tag === "ItemOpened" ||
        event._tag === "ItemUpdated" ||
        event._tag === "ItemClosed") &&
      event.body.kind === "person"
        ? [
            [
              `${event.runId?.split("/").at(-1)}: ${event.body.text}`,
              event.body.movedTo === undefined ? event.body.delivery.state : "moved",
            ],
          ]
        : [],
    ),
  );

const usageOf = (credentialFingerprint: string) => ({
  command: {
    _tag: "ProviderUsage",
    usage: { checkedAt: T0 + MINUTE, windows: [], credentialFingerprint },
  } as Command,
  by: { kind: "engine" } as const,
  at: T0 + MINUTE,
});

// witness: apps/server/src/engine/domain/decide.queue.ts | run.state === "running" && → run.state === "waiting" &&
it("ED-UNHEARD-LOGIN: A message queued at an account's usage limit is sent under the login that lifts it, and one whose turn began but showed nothing as that login's restart came waits again and goes once more in its own words, answered once; breaks: it reads as sent, the session holds nothing of it, and nobody answers", () => {
  // The recorded case: the login changed, the pause lifted, the turn began, and the Mate's server
  // stopped again before its agent had written anything of the message down.
  const limited = [
    ...running,
    atWork(1),
    signal({ kind: "usage-limit", resetsAt: T0 + 60 * MINUTE, credentialFingerprint: "A" }),
    send("is the stage live?"),
    recovered,
    usageOf("B"),
    prepared(2),
    opened(2, { session: "s2" }),
    sent(2),
  ];
  expect(reads(play(limited).log)).toMatchObject({ "2: is the stage live?": "delivered" });

  const cut = play([...limited, recovered]);
  expect(reads(cut.log)).toMatchObject({ "2: is the stage live?": "queued" });
  expect(cut.events.some((event) => event._tag === "WakeArmed")).toBe(false);

  const answered = [
    ...limited,
    recovered,
    admittedAgain(2),
    opened(2, { session: "s3", n: 2 }),
    sent(2, 2),
    atWork(2, "s3"),
  ];
  const own = heard(answered).filter((words) => words.includes("is the stage live?"));
  expect(own).toEqual([
    "is the stage live?",
    "(Sent again after a server restart; it may have reached you already.)\n\nis the stage live?",
  ]);
  expect(reads(play(answered).log)).toMatchObject({ "2: is the stage live?": "delivered" });
  // At work on it when the next restart comes: its work is continued, the message never sent again.
  const later = play([...answered, recovered]);
  expect(later.state.runs[r(2)]?.end).toMatchObject({ kind: "cut-by-restart" });
  expect(later.events).toContainEqual(expect.objectContaining({ kind: "restart-continuation" }));
  expect(heard([...answered, recovered])).toEqual(heard(answered));
});

// witness: apps/server/src/engine/domain/decide.restart.ts | !(unheardRun(state, run) && saysUnheard(state, run)) → true
it("ED-UNHEARD-ORDER: Two messages waiting when a restart comes before the first showed anything are both answered, the first one first; breaks: the first is dropped for the newer one and reads as sent", () => {
  const cut = [...running, send("newer"), recovered];
  expect(play(cut).state).toMatchObject({ activeRunId: r(1), queue: [r(2)] });
  const both = [
    ...cut,
    admittedAgain(1),
    opened(1, { session: "s2", n: 2 }),
    sent(1, 2),
    atWork(1, "s2"),
    {
      _tag: "ProviderSignals",
      sessionId: "s2" as never,
      signals: [
        {
          kind: "turn-ended",
          turn: r(1) as string as TurnHandle,
          outcome: { kind: "completed" },
          source: "agent",
        },
      ],
    } as Command,
    prepared(2),
  ];
  expect(heard(both).map((words) => words.split("\n").at(-1))).toEqual(["hello", "hello", "newer"]);
});

/** The person's turn began and met the limit before its agent showed anything; the driver says so after. */
const limitedUnread = (resetsAt: number | null) => [
  send("fix the belts", { attachments: [picture] }),
  prepared(1),
  opened(1),
  sent(1),
  signal(
    { kind: "usage-limit", resetsAt, credentialFingerprint: "A" },
    {
      kind: "item-closed",
      turn: T(1),
      key: "s1.n1",
      by: { kind: "engine" },
      body: { kind: "marker", marker: { kind: "error", reason: "Claude usage limit reached." } },
    },
  ),
];
const bo = { kind: "person", subject: "bo" } as const;
const ana = { kind: "person", subject: "ana" } as const;
/** A signal of the session opened after the first. */
const onSecond = (told: Command) => ({ ...told, sessionId: "s2" }) as Command;

// witness: apps/server/src/engine/domain/decide.queue.ts | (!newerPersonMessage(state, wake) || resumesUnheard(state, wake)) → !newerPersonMessage(state, wake)
it("ED-UNHEARD-LIMIT: A message whose turn met the usage limit before its agent showed anything goes again once the limit lifts, before one sent since, in its own words and files and as its own sender; breaks: the newer message replaces it, and it reads as sent and is never answered", () => {
  const again =
    "(Sent again after a usage limit; it may have reached you already.)\n\nfix the belts";
  const lifted = [
    ...limitedUnread(T0 + 60 * MINUTE),
    { command: send("is the stage live?"), by: bo },
    usageOf("B"),
    closed,
  ];
  const { state } = play(lifted);
  expect(state).toMatchObject({ activeRunId: r(3), queue: [r(2)] });
  expect(state.runs[r(3)]).toMatchObject({ joins: r(1), principal: { subject: "ana" } });
  const both = [
    ...lifted,
    prepared(3),
    opened(3, { session: "s2" }),
    sent(3),
    atWork(3, "s2"),
    onSecond(ended(3)),
    prepared(2),
  ];
  expect(heard(both)).toEqual(["fix the belts", again, "is the stage live?"]);
  const files = play([...lifted, prepared(3), opened(3, { session: "s2" })]).effects.map(
    (effect) => effect.payload,
  );
  expect(files).toContainEqual(expect.objectContaining({ attachments: [picture] }));
  // Refused again, it still goes first, in the same words.
  const refused = onSecond(signal({ kind: "usage-limit", turn: T(3), resetsAt: T0 + 90 * MINUTE }));
  const third = [
    ...lifted,
    prepared(3),
    opened(3, { session: "s2" }),
    sent(3),
    refused,
    { command: { _tag: "Continue" } as Command, by: bo },
  ];
  expect(play(third).state).toMatchObject({ activeRunId: r(4), queue: [r(2)] });
  expect(heard([...third, prepared(4)])).toEqual(["fix the belts", again, again]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | tryPastLimit(b, "the person wrote again"); → admitNext(b);
it("ED-UNHEARD-WROTE: Writing again while nobody knows when the limit lifts sends the message it left unread first, then the new one, and the press answers with the new one; breaks: the first is dropped for the newer one and reads as sent", () => {
  const wrote = play([...limitedUnread(null), send("anyone there?")]);
  expect(wrote.state).toMatchObject({ activeRunId: r(3), queue: [r(2)], pausedUntil: null });
  expect(wrote.decision).toMatchObject({ step: { result: { runId: r(2) } } });
});

// witness: apps/server/src/engine/domain/evolve.ts | prepare: run.prepare === "done" ? "none" : run.prepare, → prepare: run.prepare,
it("ED-UNHEARD-ADMITTED: A message that goes again is admitted again before its agent hears it, and one refused now is not sent; breaks: it runs under a login its sender may no longer use", () => {
  const cut = play([...running, recovered]);
  expect(cut.effects.map((effect) => effect.kind)).toEqual(["run.prepare"]);
  const refused = [
    ...running,
    recovered,
    prepared(1, { kind: "failed", reason: "someone-else", refused: true }, 2),
    opened(1, { session: "s2", n: 2 }),
  ];
  expect(play(refused).state.runs[r(1)]?.end).toMatchObject({
    kind: "failed",
    reason: "someone-else",
  });
  expect(heard(refused)).toEqual(["hello"]);
  // Admitted, its session still opening: that verdict was on the login before the restart.
  const opening = play([send(), prepared(1), recovered]);
  expect(opening.effects.map((effect) => effect.kind)).toEqual(["run.prepare"]);
});

/** One more restart before the agent shows anything: the message is sent, its turn begins, and that is all. */
const cutAgain = (n: number) => [
  admittedAgain(1, n),
  opened(1, { session: `s${n}`, n }),
  sent(1, n),
  recovered,
];
const files = send("fix the belts", { attachments: [picture] });
const givenUp = [files, prepared(1), opened(1), sent(1), recovered, ...cutAgain(2), ...cutAgain(3)];

// witness: apps/server/src/engine/domain/decide.restart.ts | updatePerson(b, run, "unknown"); → updatePerson(b, run, "delivered");
it("ED-UNHEARD-THIRD: A message three restarts in a row cut before its agent showed anything is sent no more by itself, says that it may not have arrived, and ends its run as one to try again; breaks: it goes again after every restart for good, or reads as sent", () => {
  const { state, log } = play(givenUp);
  expect(state.runs[r(1)]).toMatchObject({
    state: "ended",
    end: {
      kind: "crashed",
      reason: "The server restarted three times before the agent read the message.",
    },
  });
  expect(reads(log)).toEqual({ "1: fix the belts": "unknown" });
  expect(state.queue).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | return lost && !shownIn(state, before) ? before : undefined; → return undefined;
it("ED-PRESS-CARRIES: Try again on a message its agent may never have had says that message again with its files, before the press's own words, and says nothing again of one the agent answered into; breaks: the agent is told only to try again and asks what", () => {
  const press = send("Try again.", { continues: r(1) });
  const lost = play([...givenUp, press, prepared(2), opened(2, { session: "s4" })]);
  expect(lost.effects).toMatchObject([
    {
      kind: "provider.send",
      payload: {
        text: "(Sent again after your session ended; it may have reached you already.)\n\nfix the belts\n\nTry again.",
        attachments: [picture],
      },
    },
  ]);
  const begun = [files, prepared(1), opened(1), sent(1)];
  const crashed = play([...begun, exited, press, prepared(2), opened(2, { session: "s2" })]);
  expect(crashed.effects).toMatchObject([
    { payload: { text: expect.stringContaining("fix the belts"), attachments: [picture] } },
  ]);
  const worked = play([
    ...begun,
    atWork(),
    exited,
    press,
    prepared(2),
    opened(2, { session: "s2" }),
  ]);
  expect(worked.effects).toMatchObject([{ payload: { text: "Try again.", attachments: [] } }]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | return { text: `${told.resentWith(before, after)}\n\n${latest}`, files: attachments }; → return { text: `${told.resentWith(lost.text, after)}\n\n${own.text}`, files: attachments };
it("ED-PRESS-PICTURES: A message said again before a new one keeps its picture by its own words, and the new one's picture is numbered after it; breaks: the agent takes the new picture for the old one's, and changes the wrong part", () => {
  const header = send("Header:\n[Picture 1]", { attachments: [picture] });
  const footer = send("Footer:\n[Picture 1]", {
    attachments: [{ ...picture, id: "picture-2" as typeof picture.id }],
    continues: r(1),
  });
  const crashed = [header, prepared(1), opened(1), sent(1), exited];
  expect(
    play([...crashed, footer, prepared(2), opened(2, { session: "s2" })]).effects,
  ).toMatchObject([
    {
      payload: {
        text: expect.stringMatching(/\n\nHeader:\n\[Picture 1\]\n\nFooter:\n\[Picture 2\]$/u),
        attachments: [{ id: picture.id }, { id: "picture-2" }],
      },
    },
  ]);
});

const beforeWork = [send(), prepared(1), opened(1, { steer: true, steerTaken: true }), sent(1)];
const claude = [...beforeWork, atWork()];
const codex = [send(), prepared(1), opened(1, { steer: true }), sent(1), atWork()];
const into = `${r(1)}/i/3`;
const steer = { _tag: "Steer", runId: r(1), text: "and the docs" } as const;
const steered = settled(into, "provider.steer", { kind: "ok" });
const taken = signal({ kind: "message-taken", turn: into as TurnHandle });
const nextStep = signal({
  kind: "item-opened",
  turn: r(1) as string as TurnHandle,
  key: "later",
  by: { kind: "mate" },
  body: { kind: "note", text: "on it", streaming: true, answer: false },
});
const limit = signal({ kind: "usage-limit", resetsAt: T0 + 60 * MINUTE, parks: true });

// witness: apps/server/src/engine/domain/decide.queue.ts | if (reportsPickup(state) || state.effects[steerEffect(item.id)] !== undefined) return true; → if (state.effects[steerEffect(item.id)] !== undefined) return true;
it("ED-UNREAD-SESSION: A message sent into a turn whose session ends before the agent took it waits as its sender's own message and is answered in a turn of its own, whichever way the session ended; one the agent took, or showed a step after where its driver reports no pickup, is left as it is; breaks: it reads as sent into a turn that never read it", () => {
  const rows: ReadonlyArray<readonly [string, ReadonlyArray<Step>, moved: boolean]> = [
    ["Claude, a restart", [...claude, steer, steered, nextStep, recovered], true],
    [
      "Claude, a restart requeues the original run too",
      [...beforeWork, steer, settled(`${r(1)}/i/2`, "provider.steer", { kind: "ok" }), recovered],
      true,
    ],
    ["Claude, its process gone", [...claude, steer, steered, exited], true],
    ["Claude, a usage limit", [...claude, steer, steered, limit, closed], true],
    [
      "Claude, signed out",
      [
        ...claude,
        steer,
        steered,
        turnEnded,
        { _tag: "CloseSession", reason: "signed-out" },
        closed,
      ],
      true,
    ],
    [
      "Claude, new tools",
      [...claude, steer, steered, turnEnded, { _tag: "ReplaceTools" }, closed],
      true,
    ],
    ["Claude, taken", [...claude, steer, steered, taken, recovered], false],
    ["Codex, a restart", [...codex, steer, steered, recovered], true],
    ["Codex, its process gone", [...codex, steer, steered, exited], true],
    ["Codex, still on its way", [...codex, steer, nextStep, recovered], true],
    ["Codex, a step after it", [...codex, steer, steered, nextStep, recovered], false],
    [
      "Codex, its turn over",
      [...codex, steer, steered, turnEnded, { _tag: "ReplaceTools" }, closed],
      false,
    ],
  ];
  const told = rows.map(([name, steps]) => {
    const { log, state } = play(steps);
    const { "1: and the docs": there, "2: and the docs": again } = reads(log);
    return [name, there === "moved", again === "queued", state.runs[r(2)]?.principal.kind];
  });
  expect(told).toEqual(
    rows.map(([name, , moved]) => [name, moved, moved, moved ? "person" : undefined]),
  );
});

// witness: apps/server/src/engine/domain/decide.queue.ts | run.lastAskedBeforeItem > ordinal || → run.nextRequestOrdinal > 1 ||
it("ED-UNREAD-ASKED: A message sent into a turn after the agent's last request is answered in a turn of its own when the session ends before the agent showed more, and one it asked something after is left as it is", () => {
  const ask = requestOpened();
  const approve = [
    {
      _tag: "Answer",
      requestId: requestId(r(1), 1),
      answer: { kind: "approval", decision: "accept" },
      summary: "Approved",
    },
    settled(requestId(r(1), 1), "provider.respond", { kind: "ok" }),
  ] as const;
  const rows = [
    ["approved before it", [...codex, ask, ...approve, steer, steered, recovered], "queued"],
    [
      "asked before, answered after",
      [...codex, ask, steer, steered, ...approve, recovered],
      "queued",
    ],
    ["asked after it", [...codex, steer, steered, ask, ...approve, recovered], undefined],
  ] as const;
  expect(
    rows.map(([name, steps]) => [name, steps, reads(play(steps).log)["2: and the docs"]]),
  ).toEqual(rows);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | return at.startedAt === null ? → return at.admittedAt === null ?
it("ED-STEER-CHANCE: If the next run never starts a turn, a restart still queues the previous turn's unheard message", () => {
  const waiting = [...claude, steer, steered, send("next"), turnEnded];
  const refused = prepared(2, { kind: "failed", refused: true, reason: "Sign in again." });
  const failed = settled(r(2), "provider.send", {
    kind: "failed",
    reason: "Its session closed before it began.",
    undelivered: "unknown",
  });
  const rows: ReadonlyArray<readonly [string, ReadonlyArray<Step>, again: boolean]> = [
    ["admission refused", [refused, recovered], true],
    ["restart before refusal", [recovered, refused], true],
    ["pickup before refusal", [taken, refused, recovered], true],
    ["pickup after refusal", [refused, taken, recovered], true],
    ["stopped before dispatch", [stop(2), recovered], true],
    ["withdrawn while queued", [send("later"), withdraw(3), recovered], true],
    ["send failed", [prepared(2), failed, recovered], true],
    ["session exited before send failed", [prepared(2), exited, failed], true],
    ["turn ended before the send settled", [prepared(2), ended(2), sent(2), recovered], false],
    ["turn ended after the send settled", [prepared(2), sent(2), ended(2), recovered], false],
    ["waiting for approval", [prepared(2), sent(2), requestOpened(), recovered], false],
    [
      "session idled after refusal",
      [refused, fired("session-idle", "s1", T0 + 30 * MINUTE), closed],
      false,
    ],
  ];
  for (const [name, steps, again] of rows) {
    const { log, state } = play([...waiting, ...steps]);
    const messages = Object.entries(reads(log)).flatMap(([key, delivery]) =>
      key.endsWith(`: ${steer.text}`) ? [delivery] : [],
    );
    expect(messages, name).toEqual(again ? ["moved", "queued"] : ["steered"]);
    expect(state.items[into], name).toBeUndefined();
  }
  const resumed = [...waiting, refused, recovered, prepared(3), opened(3, { session: "s2" })];
  expect(play(resumed).effects).toMatchObject([
    { kind: "provider.send", payload: { text: expect.stringContaining(steer.text) } },
  ]);
});

// witness: apps/server/src/engine/domain/evolve.ts | item.body.kind === "person" && item.runId !== null) needed.add(item.runId); → item.body.kind === "work" && item.runId !== null) needed.add(item.runId);
it("ED-STEER-HISTORY: Folding a queue longer than the run history keeps the previous turn's unheard message for recovery", () => {
  const queue = Array.from({ length: KEPT_ENDED_RUNS + 1 }, (_, i) => send(`next ${i}`));
  const last = queue.length + 1;
  const refusal = { kind: "failed", refused: true, reason: "Sign in again." } as const;
  const { log, state } = play([
    ...claude,
    steer,
    steered,
    ...queue,
    turnEnded,
    recovered,
    prepared(last, refusal),
  ]);
  expect(reads(log)["1: and the docs"]).toBe("moved");
  expect(state.activeRunId).toBe(r(last + 1));
  const after = play([prepared(last + 1, refusal)], state);
  expect(after.state.runs[r(1)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.queue.ts | Object.values(b.state.items).filter(openSteer) → Object.values(b.state.items).filter(unreadSteer)
it("ED-UNREAD-TAKEN-LATE: A message the agent took as its turn ended by itself, whose session goes before the turn it opens begins, waits as its sender's own message and is answered in a turn of its own; once that turn began it goes no more; breaks: an update restarts the Mate the moment its turn ends, and the message reads as read and is never answered", () => {
  const late = [...claude, steer, steered, turnEnded, taken];
  for (const [name, gone] of [
    ["a restart", [recovered]],
    ["its process gone", [exited]],
    ["new tools", [{ _tag: "ReplaceTools" }, closed]],
  ] as ReadonlyArray<readonly [string, ReadonlyArray<Step>]>) {
    const lost = play([...late, ...gone]);
    expect([name, reads(lost.log)]).toMatchObject([
      name,
      { "1: and the docs": "moved", "2: and the docs": "queued" },
    ]);
    expect(lost.state.runs[r(2)]?.principal.kind).toBe("person");
  }
  const own = signal({
    kind: "turn-started",
    turn: "own-1" as TurnHandle,
    origin: "self",
    providerTurnId: "p2",
  });
  expect(reads(play([...late, own, recovered]).log)).toMatchObject({
    "1: and the docs": "steered",
  });
});

/** Their work and another person's message steered into it, unread as the session went. */
const steeredByBo = [...claude, { command: steer, by: bo }, steered];

// witness: apps/server/src/engine/domain/evolve.ts | "queued" && replaces && !moved → "queued" && replaces
it("ED-UNREAD-WORK-GOES-ON: A message sent into a turn a restart cut goes again once, under its own sender and in the turn's own mode, and the turn's work goes on after it under the sender it had; breaks: the work is dropped for a message that came into it, or a word on a plan starts the work", () => {
  const plan = [
    send("plan it", { interactionMode: "plan" }),
    prepared(1),
    opened(1, { steer: true, steerTaken: true }),
    sent(1),
    atWork(),
    { command: steer, by: bo },
    steered,
    recovered,
    fired("restart-continuation", r(1), T0),
  ];
  const { state } = play(plan);
  expect(state).toMatchObject({ activeRunId: r(2), queue: [r(3)] });
  expect(state.runs[r(2)]).toMatchObject({ principal: bo, joins: null, interactionMode: "plan" });
  expect(state.runs[r(3)]).toMatchObject({
    principal: { subject: "ana" },
    joins: r(1),
    interactionMode: "plan",
  });
  const again = [...plan, prepared(2), opened(2, { session: "s2" }), sent(2), atWork(2, "s2")];
  const words = heard(again).filter((text) => text.includes("and the docs"));
  expect(words).toHaveLength(2);
  expect(words[1]).toContain("goes on after this turn");
});

// witness: apps/server/src/engine/domain/decide.queue.ts | (wake.kind === "restart-continuation" || isUsageWake(wake.kind)), → wake.kind === "restart-continuation",
it("ED-UNREAD-LIMIT-WORK: Work a usage limit parked goes on when the limit lifts, after the unread message sent into it, and also where that message was withdrawn; breaks: the work stays stuck for good, since the message that came into it reads as a newer one", () => {
  const parked = [...steeredByBo, limit, closed];
  expect(play(parked).state.runs[r(2)]?.text).toContain("goes on after this turn");
  const reset = fired("usage-resume", r(1), T0 + 60 * MINUTE);
  const lifted = play([...parked, reset]).state;
  expect(lifted).toMatchObject({ activeRunId: r(2), queue: [r(3)] });
  expect(lifted.runs[r(3)]).toMatchObject({ joins: r(1), principal: { subject: "ana" } });
  const withdrawn = [...parked, { command: withdraw(2), by: bo }, reset];
  expect(play(withdrawn).state).toMatchObject({ activeRunId: r(3), queue: [] });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | joins: work === "here" ? run.id : null, → joins: null,
it("ED-UNREAD-CRASH: After a crash the unread message's turn takes the broken-off work along, and says the message that work began with too, files and all, when the agent showed nothing of it; breaks: the first message is lost, and nothing is left to try again", () => {
  const begun = [
    files,
    prepared(1),
    opened(1, { steer: true, steerTaken: true }),
    sent(1),
    { ...steer, text: "use pnpm" },
    settled(`${r(1)}/i/2`, "provider.steer", { kind: "ok" }),
    exited,
    prepared(2),
    opened(2, { session: "s2" }),
  ];
  const { state, effects } = play(begun);
  expect(state.runs[r(2)]).toMatchObject({ joins: r(1), principal: { subject: "ana" } });
  expect(effects).toMatchObject([{ payload: { attachments: [picture] } }]);
  const text = heard(begun).at(-1);
  expect(text).toMatch(/after your session ended.*\n\nfix the belts\n\n.*\n\nuse pnpm$/u);
  expect(text).toContain("then carry on with the work");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | const stopped = end.kind === "stopped" || run.stopAsked !== null; → const stopped = end.kind === "stopped";
it("ED-UNREAD-STOPPED: A message sent into a turn the person then stopped goes nowhere by itself when a restart comes before the Stop ended the turn: it is theirs to take back; breaks: a restart undoes the Stop, and the Mate works again", () => {
  const { state } = play([...claude, steer, steered, stop(), recovered]);
  expect(state).toMatchObject({ activeRunId: null, queue: [] });
  expect(state.items[into]?.body).toMatchObject({ delivery: { unread: "waits" } });
});

// witness: apps/server/src/engine/domain/decide.restart.ts | !(unheardRun(state, run) && saysUnheard(state, run)) → !(unheardRun(state, run) && run.trigger.kind === "person")
it("ED-UNHEARD-RESUME-CUT: A limit's resume of an unread message that a restart cuts goes again before a newer one, its words told as sent again once; breaks: the restart drops it for the newer message, and it is never answered", () => {
  const cut = [
    ...limitedUnread(T0 + 60 * MINUTE),
    usageOf("B"),
    closed,
    prepared(2),
    opened(2, { session: "s2" }),
    sent(2),
    send("is the stage live?"),
    recovered,
  ];
  expect(play(cut).state).toMatchObject({ activeRunId: r(2), queue: [r(3)] });
  const again = [...cut, admittedAgain(2), opened(2, { session: "s3", n: 2 })];
  expect(heard(again).at(-1)).toBe(
    "(Sent again after a server restart; it may have reached you already.)\n\nfix the belts",
  );
});

// witness: apps/server/src/engine/domain/evolve.ts | new Set([...goneOnWith(ended, event.runId), ...helpersAtWork(ended)]) → new Set(helpersAtWork(ended))
it("ED-UNHEARD-LONGLIMIT: A message unread as a usage limit came goes in its own words and files however many probes the limit refuses first, and is dropped with the other old runs once it was answered; breaks: a limit that lasts most of a day loses the message, and the agent hears only to carry on", () => {
  const probes = KEPT_ENDED_RUNS + 2;
  const refused = Array.from({ length: probes }, (_, index) => [
    fired("usage-probe", r(index + 1), T0 + (index + 1) * 60 * MINUTE),
    prepared(index + 2),
    sent(index + 2),
    signal({
      kind: "usage-limit",
      turn: T(index + 2),
      resetsAt: null,
      credentialFingerprint: "A",
    }),
  ]).flat();
  const last = probes + 2;
  const lifted = [
    ...limitedUnread(null),
    ...refused,
    fired("usage-probe", r(last - 1), T0 + last * 60 * MINUTE),
    prepared(last),
  ];
  expect(play(lifted).effects).toMatchObject([
    {
      kind: "provider.send",
      payload: {
        text: "(Sent again after a usage limit; it may have reached you already.)\n\nfix the belts",
        attachments: [picture],
      },
    },
  ]);
  const answered = play([...lifted, sent(last), atWork(last), ended(last)]);
  expect(answered.state.runs[r(1)]).toBeUndefined();
  expect(Object.keys(answered.state.runs)).toHaveLength(KEPT_ENDED_RUNS);
});

// witness: apps/server/src/engine/domain/told.ts | from.board === true ? [PUT_ON_BOARD_NOTE] : [] → from.board === true ? [] : []
it("ED-UNREAD-BOARD: A message sent to be put on the Board says so again in the turn of its own it goes to, whether its session ended before the agent took it or the agent moved it behind its turn; breaks: the agent starts work the person asked only to plan", () => {
  const board = { ...steer, board: true, context: [PUT_ON_BOARD_NOTE] } as const;
  const lost = play([...claude, board, steered, recovered]).state.runs[r(2)];
  const moved = play([...claude, board, steered, { _tag: "Requeue", itemId: into as ItemId }]).state
    .runs[r(2)];
  for (const run of [lost, moved]) {
    expect(run?.text.split(PUT_ON_BOARD_NOTE)).toHaveLength(2);
    expect(run?.text.endsWith("\n\nand the docs")).toBe(true);
  }
  expect(play([...claude, steer, steered, recovered]).state.runs[r(2)]?.text).not.toContain(
    PUT_ON_BOARD_NOTE,
  );
});

// witness: apps/server/src/engine/domain/decide.queue.ts |   putInOrder(b, order); →   void order;
it("ED-UNREAD-PLACE: Messages sent into a turn whose session ends before the agent took them are answered in the order all were sent: after one that waited already, before one sent since; breaks: a colleague's later instruction runs first and the earlier one then undoes it", () => {
  const at = (minutes: number, command: Command, by: Principal = ana): Step => ({
    command,
    by,
    at: T0 + minutes * MINUTE,
  });
  const second = `${r(1)}/i/4`;
  const cut = [
    ...claude,
    at(1, send("first in line"), bo),
    at(2, steer),
    steered,
    at(3, { ...steer, text: "and the tests" }),
    settled(second, "provider.steer", { kind: "ok" }),
    at(4, send("last in line"), bo),
    recovered,
  ];
  const { state } = play(cut);
  expect(
    [state.activeRunId!, ...state.queue].map((id) => state.runs[id]?.personBody?.text),
  ).toEqual(["first in line", "and the docs", "and the tests", "last in line"]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | if (![...moved].some((id) => sentSeq(b, id) < sentSeq(b, run.id))) return; → if ([...moved].some((id) => sentSeq(b, id) < sentSeq(b, run.id))) return;
it("ED-UNREAD-CORRECTED: A message whose session is replaced before the agent took it is answered before one sent since that waits only for the new session; breaks: the correction runs first and the instruction it corrects then undoes it", () => {
  const model: Command = {
    _tag: "ChooseAgent",
    instanceId: "codex",
    driver: "codex",
    model: "model",
    resumes: false,
  };
  const { state, effects } = play([
    ...claude,
    steer,
    steered,
    model,
    { command: send("no docs after all"), by: bo },
    turnEnded,
    prepared(2),
    closed,
  ]);
  expect(
    [state.activeRunId!, ...state.queue].map((id) => state.runs[id]?.personBody?.text),
  ).toEqual(["and the docs", "no docs after all"]);
  expect(effects).toMatchObject([{ kind: "run.prepare", runId: state.activeRunId }]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | if (run?.state !== "admitted" || run.maintenance) return; → if (run?.state !== "admitted" || run.maintenance || run.prepare === "asked") return;
it("ED-UNREAD-ADMISSION: If the session closes during admission, the unread message goes before its correction and only an answer after readmission can send or refuse the correction", () => {
  const replaced: ReadonlyArray<Step> = [
    ...claude,
    steer,
    steered,
    turnEnded,
    { _tag: "ReplaceTools" },
    { command: send("no docs after all"), by: bo },
    closed,
  ];
  const { state } = play([...replaced, prepared(2)]);
  expect(
    [state.activeRunId!, ...state.queue].map((id) => state.runs[id]?.personBody?.text),
  ).toEqual(["and the docs", "no docs after all"]);
  expect(play(replaced).effects).toMatchObject([{ kind: "run.prepare", runId: state.activeRunId }]);

  const first = [prepared(3), opened(3, { session: "s2" }), sent(3), onSecond(ended(3))];
  const refused = prepared(2, { kind: "failed", refused: true, reason: "Sign in again." });
  for (const answer of [prepared(2), refused]) {
    const next = [...replaced, answer, ...first];
    expect(play(next).effects).toMatchObject([{ kind: "run.prepare", runId: r(2) }]);
    const { log } = play([...next, admittedAgain(2)]);
    expect(log.flatMap((event) => (event._tag === "RunSending" ? [event.runId] : []))).toEqual([
      r(1),
      r(3),
      r(2),
    ]);
  }

  const readmitted = [...replaced, ...first];
  expect(play(readmitted).state.runs[r(2)]).toMatchObject({ state: "admitted", prepare: "asked" });
  expect(play([...readmitted, prepared(2)]).effects).toMatchObject([
    { kind: "provider.send", runId: r(2), payload: { text: "no docs after all" } },
  ]);
  expect(play([...readmitted, refused]).state.runs[r(2)]).toMatchObject({
    end: { kind: "failed", reason: "Sign in again." },
    sendAttempts: 0,
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | run?.stopAsked ? "stop" : "exited" → "exited"
it("ED-UNREAD-STOP-LOST: After a Stop on a message still on its way, the loss of its session starts no earlier message the agent never took; breaks: the Mate starts working right after the person stopped it", () => {
  const stopping = [...claude, steer, steered, send("next"), turnEnded, prepared(2), stop(2)];
  const undelivered = settled(r(2), "provider.send", {
    kind: "failed",
    reason: "Its session is gone.",
    undelivered: true,
  });
  for (const lost of [exited, undelivered]) {
    const { state } = play([...stopping, lost]);
    expect([state.activeRunId, ...state.queue]).toEqual([null]);
    expect(state.items[into]).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.queue.ts | b.run(id).personBody?.first?.seq ?? b.run(id).sinceSeq → b.run(id).queuedAt
it("ED-UNREAD-FIRST: A message sent again after its session ended stays its sender's one message: under the id they sent it by, naming where it was first sent, and before one sent since in the same millisecond; breaks: the later instruction runs first, and the sender's own page takes the earlier one for a new message", () => {
  const { state, log } = play([
    ...claude,
    { command: steer, by: ana },
    steered,
    { command: send("last in line"), by: bo },
    recovered,
  ]);
  const first = log.find((event) => event._tag === "ItemOpened" && event.itemId === into);
  if (first?._tag !== "ItemOpened" || first.body.kind !== "person") throw new Error("not sent");
  const waiting = [state.activeRunId!, ...state.queue].map((id) => state.runs[id]?.personBody);
  expect(waiting.map((body) => body?.text)).toEqual(["and the docs", "last in line"]);
  expect(waiting[0]).toMatchObject({
    sendId: first.body.sendId,
    first: { seq: first.seq, at: first.at },
  });
});
