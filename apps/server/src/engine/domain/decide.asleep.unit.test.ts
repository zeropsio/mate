import { expect, it } from "vite-plus/test";
import {
  effectId,
  itemId,
  requestId,
  type ItemFrom,
  type MateMessageItem,
  type Principal,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import {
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
  T,
  T0,
  turnEnded,
} from "../testing/scene.ts";

const LATER = T0 + 11 * 60_000;
const question = signal({
  kind: "request-opened",
  turn: T(1),
  key: "codex-async:q1",
  ask: { kind: "question", questions: [{ id: "0", question: "Which?" }], dismissible: true },
});
const asked = requestId(r(1), 1);
const dismiss: Command = { _tag: "Dismiss", requestId: asked };
const mate: Principal = { kind: "mate", messageId: "ask", ownerUserId: "ana" } as never;
const mates = (at = T0) => ({
  command: send("ask", {
    from: {
      kind: "mate",
      message: {
        id: "ask",
        kind: "ask",
        inReplyTo: null,
        from: { projectId: "p-b", projectName: "Notes", mateName: "Bee" },
      } as unknown as MateMessageItem,
    } satisfies ItemFrom,
  }),
  at,
  by: mate,
});
const silent = fired("watchdog", r(1), LATER);
const interrupt = effectId(r(1), "provider.interrupt", 2);
const asleep = [...running, question, dismiss];

// witness: apps/server/src/engine/domain/decide.asleep.ts | run.unresponsiveSince !== null && → true &&
it("ED-ASLEEP-ENDS: A turn silent on a question its person dismissed is ended once another's message waits behind it, whichever comes first, and that message goes; while the agent shows life, its work or a call runs, or only the person could write, the turn is left alone; breaks: another Mate's message waits for ever behind a turn asleep on a question nobody will answer", () => {
  expect(play([...asleep, mates()]).effects).toEqual([]);
  for (const held of [
    [...asleep, mates(), silent],
    [...asleep, silent, mates(LATER)],
  ]) {
    const freed = play(held);
    expect(freed.effects).toMatchObject([{ kind: "provider.interrupt", effectId: interrupt }]);
    expect(freed.state.runs[r(1)]).toMatchObject({ state: "running", stopAsked: null });
    const next = play([...held, ended(1, { kind: "interrupted" })]);
    expect(next.state.runs[r(1)]).toMatchObject({ end: { kind: "completed" } });
    expect(next.state.activeRunId).toBe(r(2));
  }
  expect(play([...asleep, silent]).effects).toEqual([]);
  const helper = signal({
    kind: "work-upserted",
    work: "w1",
    origin: T(1),
    workKind: "helper",
    status: "running",
    title: "Explore",
  });
  expect(play([...asleep, helper, mates(), silent]).effects).toEqual([]);
  const call = signal({
    kind: "item-opened",
    turn: T(1),
    key: "c1",
    by: { kind: "mate" },
    body: { kind: "call", tool: "command", title: "Build", state: "running" } as never,
  });
  expect(play([...asleep, call, mates(), silent]).effects).toEqual([]);
  // Asked once: a later message behind the same turn asks nothing more, and the person's Stop still goes.
  const asking = [...asleep, mates(), silent];
  expect(play([...asking, mates(LATER)]).effects).toEqual([]);
  expect(play([...asking, stop()]).effects).toMatchObject([
    { kind: "provider.interrupt", effectId: effectId(r(1), "provider.interrupt", 1) },
  ]);
});

// witness: apps/server/src/engine/domain/decide.asleep.ts | run.principal.kind === "person" → true
it("ED-ASLEEP-ASKED: Another Mate's ask whose turn is ended asleep on a dismissed question ended unfinished, never answered; breaks: the Mate that asked hears its ask was answered though nobody answered it", () => {
  const theirs = [mates(), prepared(1), opened(1), sent(1), question, dismiss, mates(), silent];
  const over = play([...theirs, ended(1, { kind: "interrupted" })]);
  expect(over.state.runs[r(1)]).toMatchObject({
    end: { kind: "failed", reason: "The question it waited on was dismissed." },
  });
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (failure !== null && asleep(b.state, run)) return closeSession(b, "closed"); → if (false) return;
it("ED-ASLEEP-UNREACHED: A turn asleep whose end the driver could not ask for, or did not answer in time, closes with its session and the message behind it goes on a new one; breaks: one failed interrupt leaves the message waiting for ever", () => {
  for (const outcome of [
    { kind: "failed", reason: "no turn" },
    { kind: "timed-out", after: 30_000 },
  ] as const) {
    const held = [...asleep, mates(), silent, settled(r(1), "provider.interrupt", outcome, 2)];
    expect(play(held).effects).toMatchObject([{ kind: "session.close" }]);
    const next = play([...held, settled("s1", "session.close", { kind: "ok" })]);
    expect(next.state.runs[r(1)]).toMatchObject({ end: { kind: "completed" } });
    expect(next.state).toMatchObject({ activeRunId: r(2), session: null });
    // The bridge says the turn went with its session before the close itself settles.
    const cut = play([...held, ended(1, { kind: "cut", cause: "session-closed" })]);
    expect(cut.state.runs[r(1)]).toMatchObject({ end: { kind: "completed" } });
  }
});

// witness: apps/server/src/engine/domain/decide.signals.ts | slept && outcome.cause === "session-closed" → run.awaitsMessage && outcome.cause === "session-closed"
it("ED-ASLEEP-CUT: Work its agent still does after its person dismissed a question reads as broken off when another reason closes its session (a sign-out), never as done; breaks: a sign-out in the middle of the work leaves a finished card, and nobody goes on with it", () => {
  const signedOut: Command = { _tag: "CloseSession", reason: "signed-out" };
  const cut = play([...asleep, signedOut, ended(1, { kind: "cut", cause: "session-closed" })]);
  expect(cut.state.runs[r(1)]).toMatchObject({ end: { kind: "crashed" } });
});

// witness: apps/server/src/engine/domain/decide.questions.ts | // At rest, the session it kept open is idle from now. → return;
it("ED-DISMISS-IDLE: The last question of a conversation at rest closed, by its person or its driver, starts the session's idle time again; breaks: a dismissed question leaves the agent's process running until the next message", () => {
  const idle = (scene: ReturnType<typeof play>) =>
    Object.values(scene.state.wakes).filter(({ kind }) => kind === "session-idle");
  const rest = [...running, question, turnEnded];
  const spent = play(rest).state.wakes;
  const due = Object.values(spent).find(({ kind }) => kind === "session-idle")!.dueAt;
  const past = [...rest, fired("session-idle", "s1", due)];
  expect(idle(play(past))).toEqual([]);
  expect(idle(play([...past, { command: dismiss, at: due + 1 }]))).toHaveLength(1);
  const closed = signal({ kind: "request-closed", key: "codex-async:q1", state: "dismissed" });
  expect(idle(play([...past, { command: closed, at: due + 1 }]))).toHaveLength(1);
});

// witness: apps/server/src/engine/domain/decide.questions.ts | b.emit({ ...answered, effectId: into }); → b.emit({ ...answered, bySend: carrier });
it("ED-ANSWER-ASLEEP: An answer steered into a turn asleep on another question is kept by that steer: taken, its question closes answered; failed, it opens again; breaks: the question waits on a run that never comes and can be answered no more", () => {
  const second = signal({
    kind: "request-opened",
    turn: T(2),
    key: "codex-async:q2",
    ask: { kind: "question", questions: [{ id: "0", question: "And?" }], dismissible: true },
  });
  // Run 1 asked and ended; run 2 asked too, was dismissed and sleeps; now run 1's is answered.
  const answering = [
    send("go"),
    prepared(1),
    opened(1, { steer: true }),
    sent(1),
    question,
    turnEnded,
    send("next"),
    prepared(2),
    sent(2),
    second,
    { _tag: "Dismiss", requestId: requestId(r(2), 1) } as const,
    {
      _tag: "Answer",
      requestId: asked,
      answer: { answers: { "0": "pnpm" } },
      summary: "pnpm",
    } as const,
  ];
  const given = play(answering);
  expect(given.effects.map(({ kind }) => kind)).toEqual(["provider.steer"]);
  const item = itemId(r(2), 2);
  expect(given.decision).toMatchObject({ step: { result: { runId: r(2), requestId: asked } } });
  const took = play([...answering, settled(item, "provider.steer", { kind: "ok" })]);
  expect(took.events).toMatchObject([
    { _tag: "EffectOutcomeRecorded" },
    { _tag: "RequestClosed", requestId: asked, state: "answered" },
  ]);
  const lost = play([
    ...answering,
    settled(item, "provider.steer", { kind: "failed", reason: "gone" }),
  ]);
  expect(Object.values(lost.state.requests)).toMatchObject([{ answerable: true }]);
});
