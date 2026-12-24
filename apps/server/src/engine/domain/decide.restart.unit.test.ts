import { expect, it } from "vite-plus/test";
import { effectId, requestId } from "@t3tools/contracts";
import {
  admittedAgain,
  atWork,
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
} from "../testing/scene.ts";

const recovered = (cut: ReadonlyArray<string> = []) =>
  ({
    _tag: "Recovered",
    bootId: "boot-2" as never,
    cutEffects: cut.map((id) => id as never),
  }) as const;

// witness: apps/server/src/engine/domain/decide.restart.ts | if (refusal === null && !crewRun) { → if (refusal === null && !crewRun && run.state !== "running") {
it("ED45: A restart cuts the live run and arms its continuation: a new run that joins the cut one, acts for its principal and resumes its session's thread", () => {
  const working = [...running, atWork()];
  const cut = play([...working, recovered()]);
  expect(cut.state.runs[r(1)]?.end).toMatchObject({ kind: "cut-by-restart" });
  expect(cut.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    joins: r(1),
  });
  const continued = play([...working, recovered(), fired("restart-continuation", r(1), T0)]);
  expect(continued.state.runs[r(2)]).toMatchObject({
    state: "admitted",
    joins: r(1),
    principal: { kind: "person", subject: "ana" },
  });
  expect(
    play([...working, recovered(), fired("restart-continuation", r(1), T0), prepared(2)]).effects,
  ).toMatchObject([{ kind: "session.open", payload: { resume: "native-1" } }]);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | state.lastPersonSeq > run.sinceSeq && → state.lastPersonSeq < run.sinceSeq &&
it("ED46: A restart does not continue a run when a newer person message waits, a Stop was asked, the turn was maintenance or the conversation is archived", () => {
  const rows = [
    { given: [...running, atWork(), send("newer")], reason: "a newer person message" },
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
  ];
  for (const { given, reason } of rows) {
    const scene = play([...given, recovered()]);
    expect(scene.state.runs[r(1)]?.end).toMatchObject({ notContinued: reason });
    expect(scene.events.some((e) => e._tag === "WakeArmed")).toBe(false);
  }
  // Archived at rest, the agent's own turn is the run a restart cuts there.
  const archivedOwnTurn = play([
    ...running,
    turnEnded,
    { _tag: "Archive" },
    signal({ kind: "turn-started", turn: "own-1" as never, origin: "self", providerTurnId: "p9" }),
    recovered(),
  ]);
  expect(archivedOwnTurn.state.runs[r(2)]?.end).toMatchObject({ notContinued: "archived" });
  expect(archivedOwnTurn.events.some((e) => e._tag === "WakeArmed")).toBe(false);
  expect(
    play([
      ...running,
      atWork(),
      recovered(),
      send("I'm back"),
      fired("restart-continuation", r(1), T0),
    ]).state.runs[r(1)]?.end,
  ).toMatchObject({ notContinued: "a newer person message" });
  expect(
    play([
      ...running,
      atWork(),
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
  const answered = play([
    ...report,
    settled(r(1), "provider.send", { kind: "ok" }),
    atWork(),
    recovered(),
  ]);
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

// witness: apps/server/src/engine/domain/decide.restart.ts | if (cutsInARow(state, run) >= CUTS_IN_A_ROW) return CUT_TOO_OFTEN; → if (cutsInARow(state, run) > CUTS_IN_A_ROW) return CUT_TOO_OFTEN;
it("ED182: A run whose work two restarts in a row cut is continued again, and one a third cut in a row is not; breaks: work that brings its server down is started again after every restart, for good", () => {
  const goesOn = (n: number) => [
    fired("restart-continuation", r(n - 1), T0),
    prepared(n),
    opened(n, { session: `s${n}` }),
    settled(r(n), "provider.send", { kind: "ok" }),
    atWork(n, `s${n}`),
    recovered(),
  ];
  const twice = play([...running, atWork(), recovered(), ...goesOn(2)]);
  expect(twice.events.find((e) => e._tag === "WakeArmed")).toMatchObject({
    kind: "restart-continuation",
    joins: r(2),
  });
  const thrice = play([...running, atWork(), recovered(), ...goesOn(2), ...goesOn(3)]);
  expect(thrice.state.runs[r(3)]?.end).toMatchObject({
    kind: "cut-by-restart",
    notContinued: "cut by 3 restarts in a row",
  });
  expect(thrice.events.some((e) => e._tag === "WakeArmed")).toBe(false);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | if (run !== undefined && run.state === "sending" && neverSent.has(run.id) && !crewRun) { → if (run !== undefined && run.state === "admitted" && neverSent.has(run.id) && !crewRun) {
it("ED47: A restart puts a message whose send never started back at the head, to go as it was once its admission is asked anew", () => {
  const cut = [
    ...running,
    turnEnded,
    send("second"),
    prepared(2),
    {
      _tag: "Recovered",
      bootId: "boot-2" as never,
      cutEffects: [],
      unstartedEffects: [effectId(r(2), "provider.send", 1)],
    } as const,
  ];
  const scene = play(cut);
  expect(scene.state.runs[r(2)]).toMatchObject({ state: "admitted", text: "second" });
  expect(scene.effects).toMatchObject([{ kind: "run.prepare" }]);
  expect(play([...cut, admittedAgain(2)]).effects).toMatchObject([{ kind: "session.open" }]);
  const again = play([...cut, admittedAgain(2), opened(2, { session: "s2" })]);
  expect(again.effects).toMatchObject([{ kind: "provider.send", payload: { text: "second" } }]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts | if (run.state === "sending") return true; → if (run.state === "sending") return false;
it("ED48: A message whose send a restart cut mid-flight goes again itself, its words marked, its files and its mode with it; breaks: a plan asked for with a picture goes again as a note to carry on, without the picture, and the agent starts the work", () => {
  const picture = {
    type: "image",
    id: "pic-1",
    name: "shot.png",
    mimeType: "image/png",
    sizeBytes: 12,
  } as const;
  const cut = [
    ...running,
    turnEnded,
    send("second", { attachments: [picture], interactionMode: "plan" }),
    prepared(2),
    recovered([effectId(r(2), "provider.send", 1)]),
  ];
  const scene = play(cut);
  expect(scene.state.runs[r(2)]).toMatchObject({ state: "admitted", end: null });
  expect(delivery(scene.log)).toBe("queued");
  expect(scene.events.some((e) => e._tag === "WakeArmed")).toBe(false);
  expect(play([...cut, admittedAgain(2), opened(2, { session: "s2" })]).effects).toMatchObject([
    {
      kind: "provider.send",
      payload: {
        text: "(Sent again after a server restart; it may have reached you already.)\n\nsecond",
        attachments: [picture],
        interactionMode: "plan",
      },
    },
  ]);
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
  const again = [send("go"), prepared(1), opened(1), undelivered(), admittedAgain(1)];
  expect(play(again).effects).toMatchObject([{ kind: "session.open" }]);
  expect(play([...again, opened(1, { session: "s2", n: 2 })]).effects).toMatchObject([
    {
      kind: "provider.send",
      effectId: effectId(r(1), "provider.send", 2),
      payload: { text: "go" },
    },
  ]);
  const failed = play([...again, opened(1, { session: "s2", n: 2 }), undelivered(2)]);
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
    admittedAgain(1),
    opened(1, { session: "s2", n: 2 }),
    stop(),
    undelivered(2),
  ]);
  expect(state.runs[r(1)]?.end).toMatchObject({ kind: "stopped" });
  expect(delivery(log)).toBe("refused");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (run.personBody?.delivery.state === "queued") { → if (run.personBody?.delivery.state === "queued" && end.kind !== "usage-limit") {
it("ED50: A person's message never reads queued once its run has ended: a failed send, an exited session, a usage limit and a turn never seen to start each settle its delivery", () => {
  const endings = [
    settled(r(1), "provider.send", { kind: "failed", reason: "socket closed" }),
    [
      signal({ kind: "session-exited", reason: "exit 137" }),
      settled(r(1), "provider.send", {
        kind: "failed",
        reason: "exit 137",
        undelivered: "unknown",
      }),
    ],
    signal({ kind: "usage-limit", turn: T(1), resetsAt: T0 + 60_000 }),
    turnEnded,
  ];
  for (const last of endings) {
    const scene = play([send("go"), prepared(1), opened(1), ...[last].flat()]);
    expect(scene.state.runs[r(1)]?.state).toBe("ended");
    expect(delivery(scene.log)).not.toBe("queued");
  }
});

// witness: apps/server/src/engine/domain/decide.effects.ts | (outcome.undelivered === undefined || outcome.undelivered === true) && → (outcome.undelivered === undefined && outcome.undelivered === true) &&
it("ED114: A person's message whose run ended while it was being sent reads refused once its send reports it never reached the agent, and stays unknown when the send may have", () => {
  const stoppedThenSettled = (undelivered: true | "unknown") =>
    play([
      send("go"),
      prepared(1),
      opened(1),
      stop(),
      signal({ kind: "session-exited", reason: "No conversation found" }),
      settled(r(1), "provider.send", {
        kind: "failed",
        reason: "No conversation found",
        undelivered,
      }),
    ]);
  const refused = stoppedThenSettled(true);
  expect(delivery(refused.log)).toBe("refused");
  expect(
    refused.effects.filter((e) => e.kind === "session.open" || e.kind === "provider.send"),
  ).toEqual([]);
  expect(delivery(stoppedThenSettled("unknown").log)).toBe("unknown");
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (run.state === "sending" && run.stopAsked === null) { → if (run.state === "queued" && run.stopAsked === null) {
it("ED-EXITSENDING: A session that exits while a message is on its way leaves the message to its send: never delivered, it goes once more on a new session; perhaps or surely delivered, its run ends crashed and never sends it again; breaks: an agent killed as a message leaves fails that message, or answers it twice", () => {
  const exited = signal({ kind: "session-exited", reason: "exit 137" });
  const sending = [send("go"), prepared(1), opened(1), exited];
  const failed = (undelivered: true | "unknown", n = 1) =>
    settled(r(1), "provider.send", { kind: "failed", reason: "exit 137", undelivered }, n);
  const sends = (scene: ReturnType<typeof play>) =>
    scene.effects.filter((e) => e.kind === "session.open" || e.kind === "provider.send");

  const requeued = [...sending, failed(true), admittedAgain(1)];
  expect(sends(play(requeued))).toMatchObject([{ kind: "session.open" }]);
  const again = [...requeued, opened(1, { session: "s2", n: 2 })];
  expect(sends(play(again))).toMatchObject([{ kind: "provider.send", payload: { text: "go" } }]);

  const twice = play([...again, failed(true, 2)]);
  expect(twice.state.runs[r(1)]?.end).toMatchObject({ kind: "failed" });
  expect(delivery(twice.log)).toBe("refused");

  const maybe = play([...sending, failed("unknown")]);
  expect(maybe.state.runs[r(1)]?.end).toMatchObject({ kind: "crashed" });
  expect(delivery(maybe.log)).toBe("unknown");
  expect(sends(maybe)).toEqual([]);

  const reached = play([...sending, settled(r(1), "provider.send", { kind: "ok" })]);
  expect(reached.state.runs[r(1)]?.end).toMatchObject({ kind: "crashed" });
  expect(delivery(reached.log)).toBe("delivered");
  expect(sends(reached)).toEqual([]);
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
