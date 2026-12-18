import { expect, it } from "vite-plus/test";
import { effectId, requestId } from "@t3tools/contracts";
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

const recovered = (cut: ReadonlyArray<string> = []) =>
  ({
    _tag: "Recovered",
    bootId: "boot-2" as never,
    cutEffects: cut.map((id) => id as never),
  }) as const;

// witness: apps/server/src/engine/domain/decide.restart.ts | if (refusal === null && !crewRun) { → if (refusal === null && !crewRun && run.state !== "running") {
it("ED45: A restart cuts the live run and arms its continuation: a new run that joins the cut one, acts for its principal and resumes its session's thread", () => {
  const cut = play([...running, recovered()]);
  expect(cut.state.runs[r(1)]?.end).toMatchObject({ kind: "cut-by-restart" });
  expect(cut.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    joins: r(1),
  });
  const continued = play([...running, recovered(), fired("restart-continuation", r(1), T0)]);
  expect(continued.state.runs[r(2)]).toMatchObject({
    state: "admitted",
    joins: r(1),
    principal: { kind: "person", subject: "ana" },
  });
  expect(
    play([...running, recovered(), fired("restart-continuation", r(1), T0), prepared(2)]).effects,
  ).toMatchObject([{ kind: "session.open", payload: { resume: "native-1" } }]);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (state.lastPersonSeq > run.sinceSeq) return "a newer person message"; → if (state.lastPersonSeq < run.sinceSeq) return "a newer person message";
it("ED46: A restart does not continue a run when a newer person message waits, a Stop was asked, the turn was maintenance or the conversation is archived", () => {
  const rows = [
    { given: [...running, send("newer")], reason: "a newer person message" },
    { given: [...running, stop()], reason: "a Stop was asked" },
    {
      given: [
        send("/compact", { maintenance: true }),
        prepared(1),
        opened(1),
        settled(r(1), "provider.send", { kind: "ok" }),
      ],
      reason: "a maintenance turn",
    },
    { given: [...running, { _tag: "Archive" as const }], reason: "archived" },
  ];
  for (const { given, reason } of rows) {
    const scene = play([...given, recovered()]);
    expect(scene.state.runs[r(1)]?.end).toMatchObject({ notContinued: reason });
    expect(scene.events.some((e) => e._tag === "WakeArmed")).toBe(false);
  }
  expect(
    play([...running, recovered(), send("I'm back"), fired("restart-continuation", r(1), T0)]).state
      .runs[r(1)]?.end,
  ).toMatchObject({ notContinued: "a newer person message" });
  expect(
    play([
      ...running,
      recovered(),
      { _tag: "Archive" },
      fired("restart-continuation", r(1), T0),
    ]).events.some((e) => e._tag === "RunNotContinued"),
  ).toBe(true);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | const crewRun = run !== undefined && crewCarriesOn(b.state); → const crewRun = run !== undefined && (crewCarriesOn(b.state) || run.principal.kind === "crew");
it("ED181: A restart arms the continuation of a crew's report the Mate's conversation was answering, as the crew's, while a run in a crewmate's own conversation is left to its crew; breaks: a crew's end report a restart cut is never answered and its Draft never described", () => {
  const crew = { kind: "crew", startedBy: "ana" } as const;
  const report = [{ command: send("Run 4 ended: 3 landed."), by: crew }, prepared(1), opened(1)];
  const answered = play([...report, settled(r(1), "provider.send", { kind: "ok" }), recovered()]);
  expect(answered.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    joins: r(1),
    principal: crew,
  });
  const crewmate = {
    command: {
      _tag: "AssignAgent",
      agent: {
        instanceId: "claudeAgent",
        driver: "claudeAgent",
        model: null,
        profile: { kind: "crewmate", id: "rhea", name: "Rhea" },
      },
    } as const,
    by: crew,
  };
  const own = play([
    crewmate,
    ...report,
    settled(r(1), "provider.send", { kind: "ok" }),
    recovered(),
  ]);
  expect(own.state.runs[r(1)]?.end).toMatchObject({ kind: "cut-by-restart" });
  expect(own.events.some((e) => e._tag === "WakeArmed")).toBe(false);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (cutsInARow(state, run) >= CUTS_IN_A_ROW) return `cut by ${CUTS_IN_A_ROW} restarts in a row`; → if (cutsInARow(state, run) > CUTS_IN_A_ROW) return `cut by ${CUTS_IN_A_ROW} restarts in a row`;
it("ED182: A run whose work two restarts in a row cut is continued again, and one a third cut in a row is not; breaks: work that brings its server down is started again after every restart, for good", () => {
  const goesOn = (n: number) => [
    fired("restart-continuation", r(n - 1), T0),
    prepared(n),
    opened(n, { session: `s${n}` }),
    settled(r(n), "provider.send", { kind: "ok" }),
    recovered(),
  ];
  const twice = play([...running, recovered(), ...goesOn(2)]);
  expect(twice.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    joins: r(2),
  });
  const thrice = play([...running, recovered(), ...goesOn(2), ...goesOn(3)]);
  expect(thrice.state.runs[r(3)]?.end).toMatchObject({
    kind: "cut-by-restart",
    notContinued: "cut by 3 restarts in a row",
  });
  expect(thrice.events.some((e) => e._tag === "WakeArmed")).toBe(false);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (run !== undefined && run.state === "sending" && neverSent.has(run.id) && !crewRun) { → if (run !== undefined && run.state === "admitted" && neverSent.has(run.id) && !crewRun) {
it("ED47: A restart puts a message whose send never started back at the head, to go as it was", () => {
  const scene = play([
    ...running,
    turnEnded,
    send("second"),
    prepared(2),
    {
      _tag: "Recovered",
      bootId: "boot-2" as never,
      cutEffects: [],
      unstartedEffects: [effectId(r(2), "provider.send", 1)],
    },
  ]);
  expect(scene.state.runs[r(2)]).toMatchObject({ state: "admitted", text: "second" });
  expect(scene.effects).toMatchObject([{ kind: "session.open" }]);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | ? resentText(toldOf(run), "a server restart") → ? continueText(run)
it("ED48: A message whose send a restart cut mid-flight goes again in its own words, marked", () => {
  const scene = play([
    ...running,
    turnEnded,
    send("second"),
    prepared(2),
    recovered([effectId(r(2), "provider.send", 1)]),
  ]);
  expect(scene.state.runs[r(2)]?.end).toMatchObject({ kind: "cut-by-restart" });
  expect(scene.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    text: "(Sent again after a server restart; it may have reached you already.)\n\nsecond",
  });
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (run.sendAttempts >= 2 && run.stopAsked === null) return false; → if (run.sendAttempts >= 1 && run.stopAsked === null) return false;
it("ED49: A message the session could not take goes again once, on a new session, and ends its run failed, the message refused, when it could not go twice", () => {
  const undelivered = (n = 1) =>
    settled(
      r(1),
      "provider.send",
      { kind: "failed", reason: "no live session", undelivered: true },
      n,
    );
  expect(play([send("go"), prepared(1), opened(1), undelivered()]).effects).toMatchObject([
    { kind: "session.open" },
  ]);
  expect(
    play([send("go"), prepared(1), opened(1), undelivered(), opened(1, { session: "s2", n: 2 })])
      .effects,
  ).toMatchObject([
    {
      kind: "provider.send",
      effectId: effectId(r(1), "provider.send", 2),
      payload: { text: "go" },
    },
  ]);
  const failed = play([
    send("go"),
    prepared(1),
    opened(1),
    undelivered(),
    opened(1, { session: "s2", n: 2 }),
    undelivered(2),
  ]);
  expect(failed.state.runs[r(1)]?.end).toMatchObject({ kind: "failed" });
  expect(delivery(failed.log)).toBe("refused");
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (run.sendAttempts >= 2 && run.stopAsked === null) return false; → if (run.sendAttempts >= 2) return false;
it("ED-STOPPEDTWICE: A message the person stopped while it went again ends stopped when its second send is not taken either, never failed with a try again; breaks: Bo stops a message the session could not take, the new session cannot take it either, and it offers Try again for what he stopped", () => {
  const undelivered = (n: number) =>
    settled(
      r(1),
      "provider.send",
      { kind: "failed", reason: "no live session", undelivered: true },
      n,
    );
  const { state, log } = play([
    send("go"),
    prepared(1),
    opened(1),
    undelivered(1),
    opened(1, { session: "s2", n: 2 }),
    stop(),
    undelivered(2),
  ]);
  expect(state.runs[r(1)]?.end).toMatchObject({ kind: "stopped" });
  expect(delivery(log)).toBe("refused");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (run.personBody?.delivery.state === "queued") { → if (run.personBody?.delivery.state === "queued" && end.kind !== "usage-limit") {
it("ED50: A person's message never reads queued once its run has ended: a failed send, a restart, an exited session, a usage limit and a turn never seen to start each settle its delivery", () => {
  const endings = [
    settled(r(1), "provider.send", { kind: "failed", reason: "socket closed" }),
    recovered([effectId(r(1), "provider.send", 1)]),
    signal({ kind: "session-exited", reason: "exit 137" }),
    signal({ kind: "usage-limit", turn: T(1), resetsAt: T0 + 60_000 }),
    turnEnded,
  ];
  for (const last of endings) {
    const scene = play([send("go"), prepared(1), opened(1), last]);
    expect(scene.state.runs[r(1)]?.state).toBe("ended");
    expect(delivery(scene.log)).not.toBe("queued");
  }
});

// witness: apps/server/src/engine/domain/decide.effects.ts | (outcome.undelivered === undefined || outcome.undelivered === true) && → (outcome.undelivered === undefined && outcome.undelivered === true) &&
it("ED114: A person's message whose run ended while it was being sent reads refused once its send reports it never reached the agent, and stays unknown when the send may have", () => {
  const exitedThenSettled = (undelivered: true | "unknown") =>
    play([
      send("go"),
      prepared(1),
      opened(1),
      signal({ kind: "session-exited", reason: "No conversation found" }),
      settled(r(1), "provider.send", {
        kind: "failed",
        reason: "No conversation found",
        undelivered,
      }),
    ]);
  const refused = exitedThenSettled(true);
  expect(delivery(refused.log)).toBe("refused");
  expect(
    refused.effects.filter((e) => e.kind === "session.open" || e.kind === "provider.send"),
  ).toEqual([]);
  expect(delivery(exitedThenSettled("unknown").log)).toBe("unknown");
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (b.state.askedKeys[signal.key] !== undefined) return; → if (b.state.askedKeys[signal.key] !== undefined && Object.values(b.state.requests).some((request) => request.key === signal.key)) return;
it("ED51: A signal delivered again changes nothing: a batch under a new batch id records nothing, and a request delivered again after its answer is not asked again", () => {
  const ask = { kind: "approval", requestKind: "command", detail: "rm -rf build" } as const;
  const batch = signal(
    { kind: "item-opened", turn: T(1), key: "k", by: { kind: "mate" }, body: note("k") },
    { kind: "item-closed", turn: T(1), key: "k", body: { ...note("k"), streaming: false } },
    { kind: "request-opened", turn: T(1), key: "q", ask },
  );
  const proofRunning = [
    send("go"),
    prepared(1),
    opened(1),
    settled(r(1), "provider.send", { kind: "ok", value: { providerTurnId: "t1" } }),
  ];
  const once = play([...proofRunning, batch]);
  const twice = play([...proofRunning, batch, batch]);
  expect(twice.log).toEqual(once.log);
  const answered = play([
    ...proofRunning,
    requestOpened("q"),
    { _tag: "Answer", requestId: requestId(r(1), 1), answer: "yes", summary: "yes" },
    requestOpened("q"),
  ]);
  expect(answered.log.filter((e) => e._tag === "RequestOpened")).toHaveLength(1);
  expect(answered.state.runs[r(1)]?.state).toBe("running");
});

function delivery(log: ReturnType<typeof play>["log"]) {
  return log
    .flatMap((e) =>
      (e._tag === "ItemOpened" || e._tag === "ItemUpdated") && e.body.kind === "person"
        ? [e.body.delivery.state]
        : [],
    )
    .at(-1);
}

const MINUTE = 60_000;
const restoredBoot = (unstarted: ReadonlyArray<string> = []) =>
  ({
    command: {
      ...recovered(),
      unstartedEffects: unstarted.map((id) => id as never),
      restored: true,
    },
    at: T0 + MINUTE,
  }) as const;

// witness: apps/server/src/engine/domain/decide.restart.ts | for (const id of queue) { → for (const id of queue.slice(1)) {
it("ED-RESTORED: A boot on state restored from a backup ends every run not ended cut, the live one, the queued ones and one whose send never started, and continues or sends none of them; breaks: a Mate restored on a new disk sends again work that may have run and ended after its backup was taken", () => {
  const scene = play([...waiting, send("next"), send("third"), restoredBoot()]);
  for (const n of [1, 2, 3]) {
    expect(scene.state.runs[r(n)]?.end).toMatchObject({
      kind: "cut-by-restart",
      continuedBy: null,
      notContinued: "restored from a backup",
    });
  }
  expect(scene.state.queue).toEqual([]);
  expect(scene.events.some((e) => e._tag === "WakeArmed")).toBe(false);
  expect(
    scene.effects.filter((e) => e.kind === "provider.send" || e.kind === "session.open"),
  ).toEqual([]);
  const unsent = play([
    ...running,
    turnEnded,
    send("second"),
    prepared(2),
    restoredBoot([effectId(r(2), "provider.send", 1)]),
  ]);
  expect(unsent.state.runs[r(2)]?.end).toMatchObject({ notContinued: "restored from a backup" });
  expect(unsent.effects.filter((e) => e.kind === "session.open")).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | words: words ?? RESTORED_WORDS, → ...(words === undefined ? {} : { words }),
it("ED-RESTOREDWORDS: A run a boot on restored state cut says the Mate was restored from a backup after its disk was lost, where the restart names no words of its own; breaks: the person reads only that the Mate restarted and never learns its disk was lost and came back from a backup", () => {
  const scene = play([...waiting, restoredBoot()]);
  expect(scene.state.runs[r(1)]?.end).toMatchObject({
    words: "The Mate was restored from a backup after its disk was lost.",
    restart: { restored: true },
  });
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (wake.cron === null && wake.dueAt <= b.now) { → if (wake.cron === null) {
it("ED-RESTOREDWAKE: A boot on restored state cancels each one-time wake already due and keeps a later one and a schedule; breaks: a reminder that fired after the backup was taken fires a second time on the new disk", () => {
  const due = {
    _tag: "ArmWake",
    kind: "draft-merged",
    key: "due",
    dueAt: T0,
    text: "due",
  } as const;
  const later = { ...due, key: "later", dueAt: T0 + 60 * MINUTE } as const;
  const daily = { _tag: "ArmWake", kind: "standup", key: "daily", cron: "0 9 * * *" } as const;
  const scene = play([due, later, daily, restoredBoot()]);
  const cancelled = scene.events.filter((e) => e._tag === "WakeCancelled");
  expect(cancelled).toHaveLength(1);
  expect(Object.values(scene.state.wakes).map((w) => w.dueAt)).toContain(T0 + 60 * MINUTE);
  expect(Object.values(scene.state.wakes).some((w) => w.cron !== null)).toBe(true);
  expect(Object.values(scene.state.wakes).some((w) => w.dueAt === T0 && w.cron === null)).toBe(
    false,
  );
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (note?.text != null) { → if (note?.text === undefined) {
it("ED-RESTOREDWORK: Background work lost with the restored session wakes no turn of its own and reaches the agent with the person's next message; breaks: a Mate restored on a new disk starts a turn by itself to tell the agent of work it lost", () => {
  const sleeping = signal({
    kind: "work-upserted",
    work: "w1",
    origin: T(1),
    workKind: "shell",
    status: "running",
    title: "sleep 420",
  });
  const restored = play([...running, sleeping, ended(1), restoredBoot()]);
  const lost = Object.values(restored.state.wakes).filter((w) => w.kind === "lost-work");
  expect(lost).toHaveLength(1);
  expect(lost.every((w) => w.dueAt === Number.MAX_SAFE_INTEGER)).toBe(true);
  expect(restored.state.runs[r(2)]).toBeUndefined();
  const next = play([
    ...running,
    sleeping,
    ended(1),
    restoredBoot(),
    send("next"),
    prepared(2),
    opened(2),
  ]);
  const texts = next.effects.flatMap((e) =>
    e.kind === "provider.send" ? [(e.payload as { text: string }).text] : [],
  );
  expect(texts).toEqual([
    expect.stringMatching(/“sleep 420” was stopped by a restart before it reported\.\n\nnext$/),
  ]);
});
