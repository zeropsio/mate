import { expect, it } from "vite-plus/test";
import {
  effectId,
  requestId,
  type ChatImageAttachment,
  type KnownEngineEvent,
  type Principal,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { localeLine, steeredNote } from "./told.ts";
import { briefLine } from "../read/brief.ts";
import {
  ended,
  fired,
  opened,
  play,
  prepared,
  admittedAgain,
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

const ana: Principal = { kind: "person", subject: "ana" };
const bo: Principal = { kind: "person", subject: "bo" };
const sent = (run: number) => settled(r(run), "provider.send", { kind: "ok" });
const runningWithSteer = [send(), prepared(1), opened(1, { steer: true }), sent(1)];
const runningWithPictureSteer = [
  send(),
  prepared(1),
  opened(1, { steer: true, steerAttachments: true }),
  sent(1),
];
const steeredPicture = {
  type: "image",
  id: "img-s",
  name: "belts.png",
  mimeType: "image/png",
  sizeBytes: 2048,
} as unknown as ChatImageAttachment;

const BG = "bg" as TurnHandle;
const selfTurn = (turn: TurnHandle = BG) =>
  signal({ kind: "turn-started", turn, origin: "self", providerTurnId: turn });
const bgEnded = (turn: TurnHandle = BG) =>
  signal({ kind: "turn-ended", turn, outcome: { kind: "completed" }, source: "agent" });
const idle = [...runningWithSteer, turnEnded];
const message = (n: number) => `${r(n)}/i/1`;
const ends = (log: ReadonlyArray<KnownEngineEvent>) =>
  log.flatMap((e) =>
    e._tag === "RunEnded" ? [`${e.runId.split("/").at(-1)}:${e.end.kind}/${e.source}`] : [],
  );

const asleep = [
  ...runningWithSteer,
  signal({
    kind: "request-opened",
    turn: T(1),
    key: "codex-async:q1",
    ask: { kind: "question", questions: [], dismissible: true },
  }),
  { _tag: "Dismiss", requestId: requestId(r(1), 1) } as const,
];

// witness: apps/server/src/engine/domain/decide.send.ts | command.into === "queue" && !live.awaitsMessage → !live.awaitsMessage
it("ED-SEND-INTO: Send keeps one message when the turn ends before or after the press and queues it when the turn cannot take it", () => {
  const from = { kind: "aimed", board: true, call: true } as const;
  const picture = send("look", { into: "auto", attachments: [steeredPicture], from });
  const body = { text: "look", attachments: [steeredPicture], from };
  const item = `${r(1)}/i/2`;
  const during = play([...runningWithPictureSteer, picture]);
  expect(during.effects).toMatchObject([
    { kind: "provider.steer", payload: { itemId: item, attachments: [steeredPicture] } },
  ]);
  expect(during.effects[0]?.payload).toMatchObject({
    text: expect.stringContaining(steeredNote(item)),
  });
  expect(during.state.items[item]?.body).toMatchObject({ ...body, sendId: "c4" });
  const late = play(
    [
      turnEnded,
      settled(item, "provider.steer", { kind: "failed", reason: "ended", undelivered: true }),
    ],
    during.state,
  );
  expect(late.events).toContainEqual(
    expect.objectContaining({
      _tag: "ItemClosed",
      itemId: item,
      body: expect.objectContaining({
        ...body,
        sendId: "c4",
        delivery: expect.objectContaining({ state: "refused" }),
      }),
    }),
  );
  expect(late.state.runs[r(2)]).toBeUndefined();
  const after = play([...runningWithPictureSteer, turnEnded, picture]);
  expect(after.state.runs[r(2)]?.personBody).toMatchObject({ ...body, sendId: "c5" });
  expect(after.effects.map((e) => e.kind)).toEqual(["run.prepare"]);

  const auto = send("more", { into: "auto" });
  for (const steps of [runningWithSteer, [...runningWithSteer, requestOpened()]]) {
    expect(play([...steps, auto]).effects.map((e) => e.kind)).toEqual(["provider.steer"]);
    for (const next of [
      send(),
      send("later", { into: "queue" }),
      send("plan", { into: "auto", interactionMode: "plan" }),
      picture,
    ]) {
      expect(play([...steps, next]).state.queue).toEqual([r(2)]);
    }
  }
  expect(play([...running, auto]).state.queue).toEqual([r(2)]);
  for (const ending of [stop(), { _tag: "CloseSession", reason: "signed-out" } as const]) {
    expect(play([...runningWithSteer, ending, auto]).state.queue).toEqual([r(2)]);
  }
  expect(play([...idle, send(), selfTurn(), auto]).state.queue).toEqual([r(3)]);
  expect(play([...idle, { _tag: "Archive" }, auto]).decision).toMatchObject({
    rejection: { reason: "archived" },
  });
  expect(
    play([...runningWithSteer, send("continue", { into: "auto", continues: r(1) })]).decision,
  ).toMatchObject({ rejection: { reason: "nothing-to-continue" } });
});

// witness: apps/server/src/engine/domain/decide.send.ts | command.into === "queue" && !live.awaitsMessage → command.into === "queue"
it("ED-SEND-ASLEEP: Even Queue answers a dismissed question, but a peer and a taken brief wait for their own turns", () => {
  for (const into of ["auto", "queue"] as const) {
    const reply = send("reply", { into });
    expect(play([...asleep, reply]).effects).toMatchObject([
      { kind: "provider.steer", payload: { text: "reply" } },
    ]);
    expect(play([...asleep, stop(), reply]).state.queue).toEqual([r(2)]);
    const peer = { kind: "mate", messageId: "ask", ownerUserId: "owner" } as const;
    const ask = send("ask", {
      into,
      from: {
        kind: "mate",
        message: {
          id: "ask",
          kind: "ask",
          from: { projectId: "p", projectName: "", mateName: "" },
        },
      },
    });
    const brief = send("brief", { into, from: { kind: "task", taskId: "t" } });
    for (const next of [{ command: ask, by: peer }, brief]) {
      const waiting = play([...asleep, next]);
      expect(waiting.state.queue).toEqual([r(2)]);
      expect(waiting.state.runs[r(2)]).toMatchObject(
        "by" in next ? { principal: peer } : { taskId: "t" },
      );
      const silent = play([fired("watchdog", r(1), T0 + 11 * 60_000)], waiting.state);
      expect(silent.effects.map((e) => e.kind)).toEqual(["provider.interrupt"]);
    }
  }
});

// witness: apps/server/src/engine/domain/decide.steer.ts | if (run.state !== "running" && run.state !== "waiting") throw new Rejected("run-not-running"); → if (run.state !== "waiting") throw new Rejected("run-not-running");
it("ED99: Steer puts a message, with the person's pictures where the driver takes them, into the running turn", () => {
  const words = play([...runningWithSteer, { _tag: "Steer", runId: r(1), text: "use pnpm" }]);
  expect(words.effects.map((effect) => effect.kind)).toEqual(["provider.steer"]);
  expect(words.events[0]).toMatchObject({ body: { delivery: { state: "steered" } } });

  const pictures = play([
    ...runningWithPictureSteer,
    { _tag: "Steer", runId: r(1), text: "look", attachments: [steeredPicture] },
  ]);
  expect(pictures.effects.map((effect) => effect.kind)).toEqual(["provider.steer"]);
  expect(pictures.events[0]).toMatchObject({
    body: { attachments: [steeredPicture], delivery: { state: "steered" } },
  });
  expect(pictures.effects[0]).toMatchObject({ payload: { attachments: [steeredPicture] } });
});

// witness: apps/server/src/engine/domain/decide.steer.ts | const words = typeof told === "string" ? told : told(item); → const words = text;
it("ED100: A message sent while the Mate works asks its agent to answer it in words the person reads, and the record keeps what they typed", () => {
  // A Mate answered two such questions only in its thinking; a compaction then summarised them
  // as answered and the person never got a reply.
  const scene = play([
    ...runningWithSteer,
    { _tag: "Steer", runId: r(1), text: "is the stage live?" },
  ]);
  expect(scene.events[0]).toMatchObject({ body: { text: "is the stage live?" } });
  expect(scene.effects[0]).toMatchObject({
    kind: "provider.steer",
    payload: { text: `is the stage live?\n\n${steeredNote(`${r(1)}/i/2`)}` },
  });
});

// witness: apps/server/src/engine/domain/decide.steer.ts | crew: b.envelope.principal.kind === "crew", → crew: false,
it("ED-CREWSTEER: What a crew sends into a running turn is told to its agent as the crew's, never as the person's to answer in the chat; breaks: a crewmate or a Mate writes its answer to a person who asked nothing", () => {
  const scene = play([
    ...runningWithSteer,
    {
      command: { _tag: "Steer", runId: r(1), text: "Copy the logs." },
      by: { kind: "crew", startedBy: "ana" },
    },
  ]);
  const { text } = scene.effects[0]!.payload as { readonly text: string };
  expect([
    text.startsWith("Copy the logs."),
    text.includes("Your crew sent this"),
    text.includes("The person sent this"),
  ]).toEqual([true, true, false]);
});

// witness: apps/server/src/engine/domain/decide.steer.ts | (attachments.length > 0 && session.capabilities.steerAttachments !== true) → (attachments.length > 0 && session.capabilities.steerAttachments === false)
it("ED101: Steer is refused where the driver cannot steer, with pictures where the driver takes words only, into a queued or unknown run, in an archived conversation, and from the engine itself", () => {
  const refused = (scene: ReturnType<typeof play>, reason: string) =>
    expect(scene.decision).toMatchObject({ _tag: "Reject", rejection: { reason } });
  refused(play([...running, { _tag: "Steer", runId: r(1), text: "faster" }]), "steer-unsupported");
  refused(
    play([
      ...runningWithSteer,
      { _tag: "Steer", runId: r(1), text: "look", attachments: [steeredPicture] },
    ]),
    "steer-unsupported",
  );
  refused(
    play([...runningWithSteer, send("queued"), { _tag: "Steer", runId: r(2), text: "faster" }]),
    "run-not-running",
  );
  refused(
    play([...runningWithSteer, { _tag: "Steer", runId: r(9), text: "faster" }]),
    "unknown-run",
  );
  refused(
    play([
      ...runningWithSteer,
      turnEnded,
      { _tag: "Archive" },
      signal({
        kind: "turn-started",
        turn: "own-1" as TurnHandle,
        origin: "self",
        providerTurnId: "p9",
      }),
      { _tag: "Steer", runId: r(2), text: "faster" },
    ]),
    "archived",
  );
  refused(
    play([
      ...runningWithSteer,
      { command: { _tag: "Steer", runId: r(1), text: "faster" }, by: { kind: "engine" } },
    ]),
    "invalid-principal",
  );
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | const named = steered ?? b.state.reportsDue[0]; → const named = steered;
it("ED102: A turn the agent starts itself joins the run whose finished work it takes up first — the oldest still due, whichever run's work finished last — or the latest run when none is due; breaks: the agent's turn on one person's checks is filed, and acts, as another person's run", () => {
  const job = (key: string, run: number, status: "running" | "completed") =>
    signal({
      kind: "work-upserted",
      work: key,
      origin: T(run),
      workKind: "shell",
      status,
      title: key,
      ...(status === "completed" ? { betweenTurns: true as const } : {}),
    });
  const reported = play([
    send(),
    prepared(1),
    opened(1, { selfTurns: true }),
    sent(1),
    job("checks", 1, "running"),
    turnEnded,
    { command: send("other"), by: bo },
    prepared(2),
    job("build", 2, "running"),
    ended(2),
    job("checks", 1, "completed"),
    job("build", 2, "completed"),
    selfTurn(),
    bgEnded(),
    selfTurn("bg2" as TurnHandle),
  ]);
  expect(reported.state.runs[r(3)]).toMatchObject({
    joins: r(1),
    trigger: { kind: "wake", cause: "self" },
    principal: ana,
  });
  expect(reported.state.runs[r(4)]).toMatchObject({
    state: "running",
    joins: r(2),
    principal: bo,
  });

  const latest = play([
    ...running,
    turnEnded,
    signal({ kind: "turn-started", turn: BG, origin: "self", providerTurnId: "bg" }),
  ]);
  expect(latest.state.runs[r(2)]).toMatchObject({
    state: "running",
    joins: r(1),
    trigger: { kind: "wake", cause: "self" },
    principal: ana,
  });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (active?.state === "admitted") { → if (active?.state === "sending") {
it("ED103: A turn the agent starts itself while a run is prepared requeues that run, which is asked about again and sent when the agent's own turn ends", () => {
  // A driver that takes no message into a running turn: the message waits for the agent's turn.
  const own = signal({ kind: "turn-started", turn: BG, origin: "self", providerTurnId: "bg" });
  const scene = play([...running, turnEnded, send("next"), own]);
  expect(scene.state.queue).toEqual([r(2)]);
  expect(scene.state.runs[r(3)]).toMatchObject({ state: "running", joins: r(1) });
  const asked = play([...running, turnEnded, send("next"), own, prepared(2), bgEnded()]);
  expect(asked.state.runs[r(2)]?.state).toBe("admitted");
  expect(asked.effects.map((effect) => effect.kind)).toEqual(["run.prepare"]);
  const after = play([
    ...running,
    turnEnded,
    send("next"),
    own,
    prepared(2),
    bgEnded(),
    admittedAgain(2),
  ]);
  expect(after.state.runs[r(2)]?.state).toBe("sending");
  expect(after.effects.map((effect) => effect.kind)).toEqual(["provider.send"]);
});

// witness: apps/server/src/engine/domain/evolve.ts | prepare: run.state === "queued" ? "none" : "done", → prepare: "done",
it("ED-REFUSEDQUEUED: A run refused while the agent's own turn holds it in the queue is asked about again before it is sent; breaks: it reaches the agent once that turn ends, on a sign-in it was refused", () => {
  const own = signal({ kind: "turn-started", turn: BG, origin: "self", providerTurnId: "bg" });
  const refused = settled(r(2), "run.prepare", { kind: "failed", reason: "No.", refused: true });
  const after = play([...running, turnEnded, send("next"), own, refused, bgEnded()]);
  expect(after.effects.map((effect) => effect.kind)).toEqual(["run.prepare"]);
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | return first.personBody?.delivery.state === "queued" ? first : undefined; → return first.personBody?.delivery.state === "steered" ? first : undefined;
it("ED104: A person's waiting message is steered into a turn the agent starts itself, which becomes its run; that turn's end ends the run and admits the next waiting message", () => {
  const scene = play([...idle, send("carry on"), selfTurn(), prepared(2)]);
  expect(scene.state.runs[r(2)]).toMatchObject({ state: "running", turn: BG });
  expect(scene.state.runs[r(3)]).toBeUndefined();
  expect(scene.effects).toMatchObject([
    {
      kind: "provider.steer",
      payload: {
        runId: r(2),
        sessionId: "s1",
        itemId: message(2),
        text: `carry on\n\n${steeredNote()}`,
      },
    },
  ]);
  expect(scene.events.find((event) => event._tag === "ItemUpdated")).toMatchObject({
    itemId: message(2),
    body: { kind: "person", text: "carry on", delivery: { state: "steered" } },
  });

  const { state, log } = play([
    ...idle,
    send("first"),
    send("second"),
    selfTurn(),
    prepared(2),
    bgEnded(),
  ]);
  expect(ends(log)).toEqual(["1:completed/agent", "2:completed/agent"]);
  expect(state.activeRunId).toBe(r(3));
  expect(state.runs[r(3)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | text: steeredWith(whereWith(refused, run, chapterTask(b.state, run))), → text: steeredWith(refused),
it("ED-OWNTURNWHERE: A person's waiting message steered into the agent's own turn carries what its own send would: its language and where the work stands; breaks: a message that happens to meet a finished helper's turn is answered in the wrong language", () => {
  const scene = play([...idle, send("oprav nadpis", { locale: "cs" }), selfTurn(), prepared(2)]);
  expect(scene.effects).toMatchObject([
    {
      kind: "provider.steer",
      payload: {
        text: `<zerops-where>\n${localeLine("cs")}\n</zerops-where>\n\noprav nadpis\n\n${steeredNote()}`,
      },
    },
  ]);
});

// witness: apps/server/src/engine/domain/decide.send.ts | turn: run.turn, → turn: run.id,
it("ED105: A message stopped before the agent's turn opens never goes into it, and a Stop on a message that went into the agent's turn stops that turn", () => {
  const before = play([...idle, send("carry on"), stop(2), selfTurn()]);
  expect(before.state.runs[r(2)]?.end).toMatchObject({ kind: "stopped" });
  // The stopped run stays stopped: the agent's turn is a run of its own.
  expect(before.state.runs[r(3)]).toMatchObject({ state: "running", joins: null });
  expect(before.effects.map((effect) => effect.kind)).not.toContain("provider.steer");

  const into = play([...idle, send("carry on"), selfTurn(), prepared(2), stop(2)]);
  expect(into.effects).toMatchObject([
    { kind: "provider.interrupt", payload: { runId: r(2), turn: BG } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | refused ? outcome.reason : null → null
it("ED106: A message refused while it waits in the agent's own turn reads not delivered with why, none of its words leave, and that turn runs on; breaks: the agent works on words it was not to get, or their author is never told", () => {
  const why = "the signer is offboarded";
  const refusal = prepared(2, { kind: "failed", reason: why, refused: true });
  const scene = play([...idle, send("carry on"), selfTurn(), refusal]);
  expect(scene.state.runs[r(2)]).toMatchObject({
    state: "running",
    personBody: { delivery: { state: "refused", why } },
  });
  expect(scene.effects).toEqual([]);
  // Not sent once that turn ends either.
  const after = play([...idle, send("carry on"), selfTurn(), refusal, bgEnded()]);
  expect(after.state.runs[r(3)]).toBeUndefined();
});

const told = (steps: Parameters<typeof play>[0]) =>
  steps.flatMap((_, at) =>
    play(steps.slice(0, at + 1)).effects.flatMap(({ kind, payload }) =>
      kind === "provider.send" || kind === "provider.steer"
        ? [(payload as { readonly text: string }).text]
        : [],
    ),
  );
const words = (all: ReadonlyArray<string>, text: string) =>
  all.filter((one) => one.includes(text)).length;

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | if (ready) steerOwnMessage(b, run); → steerOwnMessage(b, run);
it("ED-INTURN-READY: A message whose admission has not settled when the agent opens a turn of its own goes into that turn only then, with where the work stands and what was refused meanwhile; breaks: the agent works on the message without knowing its branch, or tries again what it was refused", () => {
  const meets = [...idle, send("carry on"), selfTurn()];
  const waits = play(meets);
  expect(waits.effects).toEqual([]);
  expect(waits.state.runs[r(2)]).toMatchObject({
    state: "running",
    turn: BG,
    personBody: { delivery: { state: "queued", at: null, inTurn: true } },
  });
  const ready = prepared(2, { kind: "ok", value: { where: "W", refused: ["Bash: no"] } });
  const goes = play([...meets, ready]);
  expect(goes.effects).toMatchObject([
    { kind: "provider.steer", payload: { runId: r(2), itemId: message(2) } },
  ]);
  expect(goes.state.runs[r(2)]?.personBody?.delivery).toEqual({ state: "steered", at: T0 });
  const [text, ...more] = told([...meets, ready]).slice(1);
  expect(more).toEqual([]);
  expect(text).toContain("W\n</zerops-where>");
  expect(text).toContain("- Bash: no\n</zerops-refused>");
});

const ownStep = signal({
  kind: "item-opened",
  turn: BG,
  key: "step",
  by: { kind: "mate" },
  body: { kind: "note", text: "On it.", streaming: true, answer: false },
});
const restarted: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const crashes = signal({ kind: "session-exited", reason: "exit 1" });

// witness: apps/server/src/engine/domain/decide.runs.ts | else moveOutOfTurn(b, run); → else updatePerson(b, run, "refused");
it("ED-INTURN-MOVES: A message still waiting for its admission when the agent's own turn completes, crashes, meets its limit or is cut by a restart waits as its sender's own again, at its place and in its language, and reaches the agent once; breaks: words the agent never had read as delivered, or reach it twice", () => {
  const meets = [...idle, send("oprav nadpis", { locale: "cs" }), selfTurn(), ownStep];
  const late = prepared(2, { kind: "ok", value: { refused: ["Bash: no"] } });
  for (const end of [
    bgEnded(),
    crashes,
    signal({ kind: "usage-limit", turn: BG, resetsAt: T0 }),
    restarted,
  ]) {
    const { state, log } = play([...meets, end]);
    const first = log.find((e) => e._tag === "ItemOpened" && e.itemId === message(2));
    expect(state.runs[r(2)]).toMatchObject({
      personBody: { delivery: { state: "unknown" }, movedTo: message(3) },
    });
    expect(state.runs[r(3)]).toMatchObject({
      text: "oprav nadpis",
      locale: "cs",
      joins: null,
      personBody: {
        sendId: `c${idle.length}`,
        delivery: { state: "queued" },
        first: { at: first?.at },
      },
    });
  }
  // What its late admission read as refused goes with it.
  const all = told([...meets, bgEnded(), late, prepared(3), sent(3), ended(3), send("and now")]);
  expect(words(all, "oprav nadpis")).toBe(1);
  expect(all.at(-1)).toContain("- Bash: no");
});

// witness: apps/server/src/engine/domain/decide.queue.ts | for (const message of [...run.folded.map((folded) => ({ ...folded, joins: null })), own]) { → for (const message of [own]) {
it("ED-INTURN-FOLDED: Each of a person's messages that wait together in the agent's own turn moves out of it under its own id and in its order, and reaches the agent once with its file; breaks: only the last of them reaches the agent, or the first without its picture", () => {
  const asked = [
    ...runningWithPictureSteer,
    send("first", { attachments: [steeredPicture] }),
    send("second"),
    turnEnded,
    selfTurn(),
    ownStep,
  ];
  expect(play(asked).state.runs[r(3)]?.folded).toHaveLength(1);
  const { state } = play([...asked, bgEnded()]);
  expect(state.runs[r(2)]?.personBody?.movedTo).toBe(message(4));
  expect(state.runs[r(3)]?.personBody?.movedTo).toBe(message(5));
  const goes = [...asked, bgEnded(), prepared(5)];
  const all = told(goes);
  expect(all.at(-1)).toMatch(/first[^]*second/);
  expect([words(all, "first"), words(all, "second")]).toEqual([1, 1]);
  expect(play(goes).effects).toMatchObject([{ payload: { attachments: [steeredPicture] } }]);
});

// witness: apps/server/src/engine/domain/evolve.ts | trigger.kind === "person" ? movedFrom(state, trigger.itemId) : goneOnFrom(state, event); → trigger.kind === "person" ? undefined : goneOnFrom(state, event);
it("ED-INTURN-MODE: A message that moves out of the agent's own turn keeps the mode it was asked in, though another person has since chosen a freer one; breaks: Ana's words run with the full access Bo chose for his own", () => {
  const { state } = play([
    ...idle,
    { _tag: "SetRuntimeMode", runtimeMode: "approval-required" },
    send("carry on"),
    selfTurn(),
    ownStep,
    { command: { _tag: "SetRuntimeMode", runtimeMode: "full-access" }, by: bo },
    bgEnded(),
  ]);
  expect(state.runs[r(2)]?.modeAtMost).toBe("approval-required");
  expect(state.runs[r(3)]?.modeAtMost).toBe("approval-required");
});

// witness: apps/server/src/engine/domain/decide.runs.ts | updatePerson(b, run, "refused", "it was stopped first", goes); → moveOutOfTurn(b, run);
it("ED-INTURN-STOPPED: A message stopped while it waits in the agent's own turn never reaches the agent and reads not delivered; breaks: the person stops the Mate and it starts on the message a moment later", () => {
  const steps = [...idle, send("carry on"), selfTurn(), stop(2), prepared(2), bgEnded()];
  expect(words(told(steps), "carry on")).toBe(0);
  const { state } = play(steps);
  expect(state.runs[r(2)]).toMatchObject({
    personBody: { delivery: { state: "refused", why: "it was stopped first" } },
  });
  expect(state.runs[r(3)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | if (run.stopAsked !== null) return; → void 0;
it("ED-INTURN-STOPPED-REFUSED: A message stopped in the agent's own turn comes back to its sender also when its admission is refused after the Stop; breaks: the words stand in no composer", () => {
  const no = prepared(2, { kind: "failed", reason: "Your sign-in has expired.", refused: true });
  const { state } = play([...idle, send("carry on"), selfTurn(), stop(2), no, bgEnded()]);
  expect(state.runs[r(2)]?.personBody).toMatchObject({
    delivery: { state: "refused", why: "it was stopped first" },
    back: { why: "withdrawn" },
  });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | run.startedAt !== null && run.personBody?.delivery.state === "refused"; → false;
it("ED-INTURN-REFUSED: A message its admission turned away in the agent's own turn is not sent by itself after a restart or a usage limit; breaks: the person reads why it was not delivered, and it runs later all the same", () => {
  const no = prepared(2, { kind: "failed", reason: "Your sign-in has expired.", refused: true });
  const meets = [...idle, send("carry on"), selfTurn(), no];
  expect(play(meets).state.runs[r(2)]?.personBody?.delivery.state).toBe("refused");
  const limited = [
    ...meets,
    signal({ kind: "usage-limit", turn: BG, resetsAt: T0 }),
    fired("usage", r(2), T0 + 60_000),
  ];
  for (const steps of [[...meets, restarted], limited]) {
    const { state } = play(steps);
    expect(state.runs[r(2)]?.personBody?.delivery.state).toBe("refused");
    const next = Object.keys(state.runs).length;
    const after = [...steps, prepared(next), opened(next, { session: "s2" })];
    expect(words(told(after), "carry on")).toBe(0);
  }
});

// witness: apps/server/src/engine/domain/decide.steer.ts | if (waitsInTurn(run)) return "run-not-running" as const; → void 0;
it("ED-INTURN-ORDER: A message sent while an earlier one still waits in the agent's own turn is refused as a steer, so its page sends it behind the first; breaks: the agent reads the second message before the first", () => {
  const more = { _tag: "Steer", runId: r(2), text: "and make it blue" } as const;
  const meets = [...idle, send("fix the footer"), selfTurn()];
  expect(play([...meets, more]).decision).toMatchObject({
    rejection: { reason: "run-not-running" },
  });
  expect(play([...meets, prepared(2), more]).decision._tag).toBe("Accept");
});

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
/** The crew's own Stop; `dropped`: of a piece it lets go, whose words it does not keep. */
const crewStop = (run: number, dropped = false) =>
  ({
    command: { _tag: "Stop", runId: r(run), crew: !dropped } as Command,
    by: { kind: "engine" },
  }) as const;
const noResume = settled(r(1), "session.open", {
  kind: "failed",
  reason: "Invalid params",
  resumed: true,
});
/** What a run's message says of itself as the run ends, and what its end leaves the crew. */
const leaves = (steps: Parameters<typeof play>[0], run = 1) => {
  const { state, log } = play(steps);
  const said = state.runs[r(run)]?.personBody;
  const end = log.findLast((e) => e._tag === "RunEnded" && e.runId === r(run));
  return {
    back: said?.back?.why,
    crew: said?.delivery.crew,
    left: end?._tag === "RunEnded" ? end.crew : undefined,
  };
};
const crews = { back: undefined, crew: true, left: { read: false, takes: "words" } };
const authors = (why: string) => ({
  back: why,
  crew: undefined,
  left: { read: false, takes: "along" },
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (end.kind === "usage-limit" || detail === "resume-failed") → if (end.kind === "usage-limit")
it("ED-CREW-RESUME: A crewmate's message whose session could not resume is its crew's to send again, and its author is offered nothing; one refused for any other reason is its author's; breaks: the author sends again what the crew sends too, and the crewmate reads it twice", () => {
  const opening = [crewmate, send("carry on"), prepared(1)];
  expect(leaves([...opening, noResume])).toEqual(crews);
  const failed = { kind: "failed", reason: "No room." } as const;
  expect(leaves([...opening, settled(r(1), "session.open", failed)])).toEqual(authors("refused"));
  expect(leaves([crewmate, send("carry on"), prepared(1, { ...failed, refused: true })])).toEqual(
    authors("refused"),
  );
  // The plan refused the turn: the crew holds it to the reset.
  expect(
    leaves([
      ...opening,
      opened(1),
      sent(1),
      signal({ kind: "usage-limit", turn: T(1), resetsAt: T0 }),
    ]).left,
  ).toEqual(crews.left);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (run.stopAsked?.crew === false) return { read, takes: "along" }; → void 0;
it("ED-CREW-STOPPED: A crewmate's message a person stops as its session opens is its author's again, once; one its crew stops is the crew's to send again, unless the crew let that piece go; breaks: the words stand in the author's box and go to the crewmate too, or stand nowhere", () => {
  const opening = [crewmate, send("carry on"), prepared(1)];
  expect(leaves([...opening, stop(1)])).toEqual(authors("withdrawn"));
  expect(leaves([...opening, { command: stop(1), by: bo }])).toEqual(authors("stopped"));
  expect(leaves([...opening, crewStop(1)])).toEqual(crews);
  expect(leaves([...opening, crewStop(1, true)])).toEqual(authors("stopped"));
  // A person's Stop over the crew's own, whichever comes first.
  const sending = [...opening, opened(1)];
  const over = play([...sending, crewStop(1), stop(1)]).state.runs[r(1)];
  const under = play([...sending, stop(1), crewStop(1)]).state.runs[r(1)];
  expect([over?.stopAsked?.crew, under?.stopAsked?.crew]).toEqual([false, false]);
});

// witness: apps/server/src/engine/domain/decide.restart.ts | run.stopAsked?.crew !== false → true
it("ED-CREW-RESTART: A restart answers for a crewmate's message as the Mate did before it: a person's own Stop still gives it back, the crew's keeps it; breaks: the same Stop gives the words to one before a restart and to another after it", () => {
  const sending = [crewmate, send("carry on"), prepared(1), opened(1)];
  expect(leaves([...sending, stop(1), restarted]).left).toMatchObject({ takes: "along" });
  expect(leaves([...sending, crewStop(1), restarted]).left).toMatchObject({ takes: "words" });
  expect(leaves([...sending, restarted]).left).toMatchObject({ takes: "words" });
  // Its send was asked and never tried: the words are still here.
  const unsent = {
    ...restarted,
    unstartedEffects: [effectId(r(1), "provider.send", 1)],
  } as Command;
  expect(leaves([...sending, stop(1), unsent])).toEqual(authors("withdrawn"));
  expect(leaves([...sending, crewStop(1), unsent])).toEqual(crews);
});

// witness: apps/server/src/engine/domain/decide.steer.ts | throw new Rejected("unknown-run", "Its crew sends it again."); → return;
it("ED-CREW-TAKEBACK: Taking back a message its crew sends again is refused, so a page that offered it a moment ago sends nothing; one a person's Stop gave back is taken once; breaks: the author's press and the crew's own sending both reach the crewmate", () => {
  const take = { _tag: "TakeBack", itemId: message(1) } as Command;
  const opening = [crewmate, send("carry on"), prepared(1)];
  expect(play([...opening, crewStop(1), take]).decision).toMatchObject({ _tag: "Reject" });
  expect(play([...opening, noResume, take]).decision).toMatchObject({ _tag: "Reject" });
  expect(play([...opening, stop(1), take]).decision._tag).toBe("Accept");
  expect(play([...opening, stop(1), take, take]).decision).toMatchObject({ _tag: "Reject" });
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (crew?.takes === "words" && unreadSteer(item) && staysOpen(b.state, item, end, stopped)) { → if (false) {
it("ED-CREW-STEER: A message sent into a crewmate's turn and not read as the crew stops it closes there as the crew's; a person's own Stop leaves it to its author; breaks: the crewmate gets it from its crew and from the author's Send again", () => {
  const claude = { steer: true, steerTaken: true };
  const turn = [crewmate, send(), prepared(1), opened(1, claude), sent(1)];
  const steer = { _tag: "Steer", runId: r(1), text: "and the docs" } as const;
  const into = `${r(1)}/i/2`;
  const interrupted = ended(1, { kind: "interrupted" });
  const byCrew = play([...turn, steer, crewStop(1), interrupted]);
  expect(byCrew.state.items[into]).toBeUndefined();
  expect(byCrew.log).toContainEqual(
    expect.objectContaining({
      _tag: "ItemClosed",
      itemId: into,
      body: expect.objectContaining({ delivery: expect.objectContaining({ crew: true }) }),
    }),
  );
  const byPerson = play([...turn, steer, stop(1), interrupted]).state.items[into]?.body;
  expect(byPerson).toMatchObject({ delivery: { unread: "waits" } });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | if (settled === "not-known") return "lost"; → void 0;
it("ED-CREW-LOST: A message a crewmate's completed turn left unread reads as of unknown arrival once its session ends, so its author can send it again; breaks: it reads as sent, and nobody sends it", () => {
  const claude = { steer: true, steerTaken: true };
  const turn = [crewmate, send(), prepared(1), opened(1, claude), sent(1)];
  const steer = { _tag: "Steer", runId: r(1), text: "and the docs" } as const;
  const into = `${r(1)}/i/2`;
  const arrived = settled(into, "provider.steer", { kind: "ok" });
  const { log } = play([...turn, steer, arrived, turnEnded, crashes]);
  expect(log).toContainEqual(
    expect.objectContaining({
      _tag: "ItemClosed",
      itemId: into,
      body: expect.objectContaining({ delivery: { state: "unknown", at: T0 } }),
    }),
  );
});

// witness: apps/server/src/engine/domain/decide.runs.ts | updatePerson(b, run, "refused", undefined, "crew"); → moveOutOfTurn(b, run);
it("ED-INTURN-CREW: A crewmate's message still waiting in its agent's own turn is not queued by the engine when a limit or a restart ends that turn, for its crew sends it again; breaks: the crewmate gets the same message twice", () => {
  const meets = [crewmate, ...idle, send("carry on"), selfTurn(), ownStep];
  for (const end of [signal({ kind: "usage-limit", turn: BG, resetsAt: T0 }), restarted]) {
    const { state } = play([...meets, end]);
    expect(state.runs[r(2)]?.personBody?.delivery).toMatchObject({ state: "refused", crew: true });
    expect(state.runs[r(3)]).toBeUndefined();
  }
  expect(play([...meets, bgEnded()]).state.runs[r(3)]?.text).toBe("carry on");
});

// witness: apps/server/src/engine/domain/decide.restart.ts | waitsInTurn(run) ? { reason } : { reason, resentAfter: RESTARTED } → { reason, resentAfter: RESTARTED }
it("ED-INTURN-RESTART: A message a restart meets waiting in the agent's own turn goes again as itself, with no word that it may have come before; breaks: the agent is told it may have had words that never left", () => {
  const { state } = play([...idle, send("carry on"), selfTurn(), restarted]);
  expect(state.runs[r(2)]).toMatchObject({ personBody: { delivery: { state: "queued" } } });
  expect(state.runs[r(2)]?.resentAfter).toBeUndefined();
  expect(state.runs[r(2)]?.personBody?.delivery.inTurn).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | if (first.maintenance || first.interactionMode !== "default") return; → if (first.maintenance && first.interactionMode !== "default") return;
it("ED107: A plan or a maintenance command waits for the agent's turn to end, first in line", () => {
  for (const waiting of [
    send("plan it", { interactionMode: "plan" }),
    send("/compact", { maintenance: true }),
  ]) {
    const scene = play([...idle, waiting, selfTurn()]);
    expect(scene.state.queue).toEqual([r(2)]);
    expect(scene.state.runs[r(3)]).toMatchObject({ state: "running", trigger: { cause: "self" } });
    expect(scene.effects.map((effect) => effect.kind)).not.toContain("provider.steer");
  }
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | if (first.taskId !== null && !isMateTaskConversation(b.state.conversationId)) return; → if (first.personBody?.from.kind === "task") return;
it("ED152: A taken task's brief, or the press that says a refused one again, never goes into a turn under way: it waits for a turn the agent starts itself, or one asleep on a dismissed question, to end, first in line, and starts its own run; breaks: a Board task's brief is read at the agent's next step inside another task's turn, and both tasks' work lands in one run", () => {
  const brief = send("Cache the menu.", { from: { kind: "task", taskId: "task-7" } });
  const own = play([...idle, brief, selfTurn()]);
  expect(own.state.queue).toEqual([r(2)]);
  expect(own.state.runs[r(3)]).toMatchObject({ state: "running", trigger: { cause: "self" } });
  expect(own.effects.map((effect) => effect.kind)).not.toContain("provider.steer");
  const after = play([...idle, brief, selfTurn(), prepared(2), bgEnded(), admittedAgain(2)]);
  expect(after.state.runs[r(2)]?.state).toBe("sending");
  expect(after.effects.map((effect) => effect.kind)).toEqual(["provider.send"]);

  const again = play([
    ...idle,
    brief,
    prepared(2, { kind: "failed", reason: "expired-login", refused: true }),
    send("Try again.", { continues: r(2) }),
    selfTurn(),
  ]);
  expect(again.state.queue).toEqual([r(3)]);
  expect(again.state.runs[r(4)]).toMatchObject({ joins: r(2), taskId: null });
  expect(again.effects.map((effect) => effect.kind)).not.toContain("provider.steer");

  const sleeping = play([...asleep, brief]);
  expect(sleeping.state.queue).toEqual([r(2)]);
  expect(sleeping.effects.map((effect) => effect.kind)).not.toContain("provider.steer");
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (signal.origin !== "self" && steered === undefined) return; → if (signal.origin !== "self") return;
it("ED108: A message steered in as its turn ended opens a turn of its own, and that turn's end ends the run the engine holds it as", () => {
  // The driver took the message as its next turn: unowned, its end would be dropped and the next
  // send, steered into it, would never end.
  const lateTurn = `${r(1)}/i/2` as TurnHandle;
  const late = [
    ...runningWithSteer,
    { _tag: "Steer", runId: r(1), text: "more" } as const,
    turnEnded,
    signal({ kind: "turn-started", turn: lateTurn, origin: "engine", providerTurnId: "T2" }),
  ];
  expect(play(late).state.runs[r(2)]).toMatchObject({
    state: "running",
    joins: r(1),
    trigger: { kind: "wake", cause: "self" },
    principal: ana,
  });
  const lateEnded = play([
    ...late,
    signal({
      kind: "turn-ended",
      turn: lateTurn,
      outcome: { kind: "completed" },
      source: "agent",
    }),
  ]);
  expect(lateEnded.state.runs[r(2)]).toMatchObject({ state: "ended", end: { kind: "completed" } });
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | ...(wokenBy === undefined ? {} : { wokenBy: [...wokenBy] }), → ...{},
it("ED-WOKEN-BY: A turn the agent starts itself keeps on its run's trigger the background work whose end woke it, as the bridge named it, and names none where the bridge saw none; breaks: the conversation cannot say what woke a run, or guesses it from when tasks ended", () => {
  const woken = play([
    ...running,
    turnEnded,
    signal({
      kind: "turn-started",
      turn: BG,
      origin: "self",
      providerTurnId: "bg",
      wokenBy: ["work-tests", "work-build"],
    }),
  ]);
  expect(woken.state.runs[r(2)]?.trigger).toEqual({
    kind: "wake",
    cause: "self",
    wakeId: null,
    wokenBy: ["work-tests", "work-build"],
  });
  const unnamed = play([...running, turnEnded, selfTurn()]);
  expect(unnamed.state.runs[r(2)]?.trigger).toEqual({ kind: "wake", cause: "self", wakeId: null });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | trigger: () => ({ kind: "person", itemId: queued }), → trigger: () => ({ kind: "wake", cause: "self", wakeId: null }),
it("ED-REQUEUE: The agent moves a person's message sent into its turn behind the turn, as that person's own waiting message, which runs when the turn ends; breaks: another task sent mid-turn is folded into the current work or lost", () => {
  const steered = [
    ...runningWithSteer,
    { _tag: "Steer", runId: r(1), text: "and write the docs" } as const,
  ];
  const into = `${r(1)}/i/2`;
  const moved = play([
    ...steered,
    { command: { _tag: "Requeue", itemId: into }, by: { kind: "engine" } },
  ] as never);
  expect(moved.decision).toMatchObject({ _tag: "Accept" });
  expect(moved.state.queue).toEqual([r(2)]);
  expect(moved.state.runs[r(2)]).toMatchObject({ state: "queued", principal: ana });
  expect(moved.state.runs[r(2)]?.personBody).toMatchObject({
    kind: "person",
    text: "and write the docs",
    delivery: { state: "queued" },
  });
  expect(moved.state.items[into]).toMatchObject({
    body: { movedTo: message(2), delivery: { state: "steered" } },
  });
  // Nobody wrote anew: the work it was moved behind is still the person's newest.
  expect(moved.state.lastPersonSeq).toBeLessThanOrEqual(moved.state.runs[r(1)]!.sinceSeq);
  const after = play([
    ...steered,
    { command: { _tag: "Requeue", itemId: into }, by: { kind: "engine" } },
    turnEnded,
  ] as never);
  expect(after.state.activeRunId).toBe(r(2));

  expect(
    play([
      ...steered,
      { command: { _tag: "Requeue", itemId: message(1) }, by: { kind: "engine" } },
    ] as never).decision,
  ).toMatchObject({ _tag: "Reject" });
});

// witness: apps/server/src/engine/domain/decide.queue.ts | ...(item.body.own === undefined ? {} : { own: item.body.own }), →
it("ED-OWNWORDS: A message its crew sent older words with keeps what its author wrote beside the whole, sent, steered or moved behind the turn; breaks: its author gets the crew's words back as their own", () => {
  const own = { text: "and blue", attachments: [] };
  const whole = "make it red\n\nand blue";
  const started = play([{ ...send(whole), own }] as never);
  expect(started.state.runs[r(1)]?.personBody).toMatchObject({ text: whole, own });

  const into = `${r(1)}/i/2`;
  const steered = [...runningWithSteer, { _tag: "Steer", runId: r(1), text: whole, own } as const];
  expect(play(steered as never).state.items[into]?.body).toMatchObject({ text: whole, own });

  const moved = play([
    ...steered,
    { command: { _tag: "Requeue", itemId: into }, by: { kind: "engine" } },
  ] as never);
  expect(moved.state.runs[r(2)]?.personBody).toMatchObject({ text: whole, own });
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (item.body.delivery.state !== "steered" || item.body.delivery.takenAt !== undefined) → if (item.body.delivery.state !== "steered")
it("ED-STEER-TAKEN: A message steered into the running turn is marked taken when the agent's model took it, once, and a later telling leaves it; breaks: the person reads that the Mate read their message before it did, or the time moves", () => {
  const steer = { _tag: "Steer", runId: r(1), text: "use pnpm" } as const;
  const steered = play([...runningWithSteer, steer]);
  const itemId = (steered.events[0] as { itemId: string }).itemId;
  const taken = signal({ kind: "message-taken", turn: itemId as TurnHandle });
  const first = play([...runningWithSteer, steer, taken]);
  expect(first.events).toMatchObject([
    {
      _tag: "ItemUpdated",
      itemId,
      body: { delivery: { state: "steered", takenAt: expect.any(Number) } },
    },
  ]);
  expect(play([...runningWithSteer, steer, taken, taken]).events).toEqual([]);
});

// witness: apps/server/src/engine/domain/told.ts | your very next reply starts with words to them, before any tool call. → go on.
it("ED-STEER-NOTE: The note on a message sent into a running turn asks the agent to answer in words before its next tool call, says its thinking never reaches the person, and names queue_after_this with the message for another task; the note asks, nothing enforces it (R4, owner #964/#965); breaks: a mid-turn question answered only in thinking, or another task done inside the running one", () => {
  const note = steeredNote("thread-ada/r/1/i/2");
  expect(note).toMatch(/before any tool call/u);
  expect(note).toMatch(/thinking never reaches them/u);
  expect(note).toMatch(/queue_after_this with message "thread-ada\/r\/1\/i\/2"/u);
  expect(steeredNote()).not.toMatch(/queue_after_this/u);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | state: notTaken(outcome), at: b.now, why } → state: notTaken(outcome), at: b.now }
it("ED-STEER-REFUSED-WHY: A steer that never reached the agent reads refused with the driver's reason, and one whose arrival is unknown reads unknown; breaks: the person reads that the Mate reads a message it never got", () => {
  const steered = [...runningWithSteer, { _tag: "Steer", runId: r(1), text: "use pnpm" } as const];
  const into = `${r(1)}/i/2`;
  const refused = play([
    ...steered,
    settled(into, "provider.steer", { kind: "failed", reason: "The session ended." }),
  ] as never);
  expect(refused.state.items[into]?.body).toMatchObject({
    delivery: { state: "refused", why: "The session ended." },
  });
  const unknown = play([
    ...steered,
    settled(into, "provider.steer", {
      kind: "failed",
      reason: "The connection broke.",
      undelivered: false,
    }),
  ] as never);
  expect(unknown.state.items[into]?.body).toMatchObject({
    delivery: { state: "unknown", why: "The connection broke." },
  });
});

// witness: apps/server/src/engine/domain/decide.steer.ts | if (run.stopAsked !== null) → if (run.stopAsked === "never")
it("ED-REQUEUE-STOPPED: A move of a message behind a turn the person stopped is refused and nothing runs after the turn; the message stays in it; breaks: Stop does not stop, the moved task starts anyway", () => {
  const steered = [
    ...runningWithSteer,
    { _tag: "Steer", runId: r(1), text: "and the docs" } as const,
  ];
  const into = `${r(1)}/i/2`;
  const late = [
    ...steered,
    stop(),
    { command: { _tag: "Requeue", itemId: into }, by: { kind: "engine" } },
  ];
  const moved = play(late as never);
  expect(moved.decision).toMatchObject({ _tag: "Reject" });
  expect(moved.state.queue).toEqual([]);
  expect(moved.state.items[into]?.body).not.toHaveProperty("movedTo");
  const after = play([...late, turnEnded] as never);
  expect(after.state.activeRunId).toBeNull();
  expect(after.state.queue).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.queue.ts |   state.session?.capabilities.steerTaken === true; →   state.session?.capabilities.steer === true;
it("ED-UNREAD-AT-STOP: A message steered into a turn the person stopped before the agent took it, on a driver that reports pickup, is marked unread and stays open until the person takes it back or the next run is queued, then lapses; taken back it closes and goes from the agent's brief; one the agent took, or on a driver that reports no pickup, closes as before; breaks: a message the Stop cancelled reads as read, its take back fails forever, or a message an agent may hold is offered to send again", () => {
  const claude = [send(), prepared(1), opened(1, { steer: true, steerTaken: true }), sent(1)];
  const steer = { _tag: "Steer", runId: r(1), text: "and the docs" } as const;
  const into = `${r(1)}/i/2`;
  const interrupted = ended(1, { kind: "interrupted" });
  const stopped = [...claude, steer, stop(), interrupted];
  const left = play(stopped as never).state;
  expect(left.runs[r(1)]?.end).toMatchObject({ kind: "stopped" });
  expect(left.items[into]?.body).toMatchObject({
    text: "and the docs",
    delivery: { state: "steered", unread: "waits" },
  });
  expect(briefLine(left.items[into]!.body)).toBeNull();
  const back = play([...stopped, { _tag: "TakeBack", itemId: into }] as never);
  expect(back.decision).not.toMatchObject({ _tag: "Reject" });
  expect(back.events).toMatchObject([
    { _tag: "ItemClosed", itemId: into, body: { takenBack: true } },
  ]);
  expect(back.state.items[into]).toBeUndefined();
  expect(back.state.queue).toEqual([]);
  expect(
    play([
      ...stopped,
      { _tag: "TakeBack", itemId: into },
      { _tag: "TakeBack", itemId: into },
    ] as never).decision,
  ).toMatchObject({ _tag: "Reject" });
  // The next run lapses it: it stays unread, no longer taken back.
  const next = play([...stopped, send("now the footer")] as never);
  expect(next.events).toContainEqual(
    expect.objectContaining({
      _tag: "ItemClosed",
      itemId: into,
      body: expect.objectContaining({ delivery: expect.objectContaining({ unread: "lapsed" }) }),
    }),
  );
  expect(
    play([...stopped, send("now the footer"), { _tag: "TakeBack", itemId: into }] as never)
      .decision,
  ).toMatchObject({ _tag: "Reject" });
  // Taken before the Stop: read, closed as before.
  const taken = signal({ kind: "message-taken", turn: into as TurnHandle });
  const read = play([...claude, steer, taken, stop(), interrupted] as never);
  expect(read.state.items[into]).toBeUndefined();
  expect(
    play([
      ...claude,
      steer,
      taken,
      stop(),
      interrupted,
      { _tag: "TakeBack", itemId: into },
    ] as never).decision,
  ).toMatchObject({ _tag: "Reject" });
  // A driver that reports no pickup: nothing says it was not read.
  const sentIn = settled(into, "provider.steer", { kind: "ok" });
  const silent = play([...runningWithSteer, steer, sentIn, stop(), interrupted] as never);
  expect(silent.state.items[into]).toBeUndefined();
  // A turn that ended by itself leaves no message unread (its late pickup: ED-LATE-PICKUP).
  expect(play([...claude, steer, turnEnded] as never).state.items[into]?.body).not.toMatchObject({
    delivery: { unread: expect.anything() },
  });
});

// witness: apps/server/src/engine/domain/decide.runs.ts | : staysUnread(b.state, item, end) → : false
it("ED-LATE-PICKUP: If the agent reports a late pickup, the message closes when the agent opens its turn. Without a report, the next turn ends the wait without claiming a read.", () => {
  const claude = [send(), prepared(1), opened(1, { steer: true, steerTaken: true }), sent(1)];
  const steer = { _tag: "Steer", runId: r(1), text: "and the docs" } as const;
  const into = `${r(1)}/i/2`;
  const endedFirst = [...claude, steer, turnEnded];
  const after = play(endedFirst as never).state;
  expect(after.runs[r(1)]?.state).toBe("ended");
  expect(after.items[into]?.body).toMatchObject({ delivery: { state: "steered" } });
  const taken = signal({ kind: "message-taken", turn: into as TurnHandle });
  const read = play([...endedFirst, taken] as never);
  expect(read.events).toMatchObject([
    {
      _tag: "ItemUpdated",
      itemId: into,
      body: { delivery: { state: "steered", takenAt: expect.any(Number) } },
    },
  ]);
  const own = signal({
    kind: "turn-started",
    turn: "own-1" as TurnHandle,
    origin: "self",
    providerTurnId: "p2",
  });
  expect(play([...endedFirst, taken, own] as never).state.items[into]).toBeUndefined();
  // The next turn ends without a pickup report.
  const sentIn = settled(into, "provider.steer", { kind: "ok" });
  const next = play([
    ...endedFirst,
    sentIn,
    send("now the footer"),
    prepared(2),
    sent(2),
    ended(2),
  ] as never);
  const closed = next.events.find(
    (event) => event._tag === "ItemClosed" && (event as { itemId?: string }).itemId === into,
  ) as { body: { delivery: { takenAt?: number; unread?: string } } } | undefined;
  expect(closed).toBeDefined();
  expect(next.state.items[into]).toBeUndefined();
  expect(closed?.body.delivery.takenAt).toBeUndefined();
  expect(closed?.body.delivery.unread).toBeUndefined();
  // A driver that reports no pickup: once its steer has settled, it closes with its turn.
  const unheard = play([...runningWithSteer, steer, sentIn, turnEnded] as never);
  expect(unheard.state.items[into]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.steer.ts | command.panel === true || command.board === true || command.call === true → command.board !== true && command.call === true
it("ED-STEER-BOARD: A message sent to be put on the Board and steered into the running turn keeps its Board mark on its item, as a send's does, with the Draft it is about; one typed keeps none; breaks: a Board message steered in loses what it was for, and its words go back without `/board`", () => {
  const steer = { _tag: "Steer", runId: r(1), text: "a login page" } as const;
  const into = `${r(1)}/i/2`;
  const board = play([...runningWithSteer, { ...steer, board: true }] as never).state;
  expect(board.items[into]?.body).toMatchObject({
    text: "a login page",
    from: { kind: "aimed", board: true },
  });
  const called = play([...runningWithSteer, { ...steer, call: true }] as never).state;
  expect(called.items[into]?.body).toMatchObject({ from: { kind: "aimed", call: true } });
  // A page's words are not the person's own, also steered in.
  const page = play([...runningWithSteer, { ...steer, panel: true }] as never).state;
  expect(page.items[into]?.body).toMatchObject({ from: { kind: "aimed", panel: true } });
  const typed = play([...runningWithSteer, steer] as never).state;
  expect(typed.items[into]?.body).toMatchObject({ from: { kind: "person" } });
});

// witness: apps/server/src/engine/domain/decide.steer.ts | if (run.maintenance && isAutoCompaction(run)) return "run-not-running" as const; → if (run.maintenance && !isAutoCompaction(run)) return "run-not-running" as const;
it("ED-STEERHOUSEKEEPING: A message steered while the engine compacts on its own after a turn is refused as a steer, so it goes as the next run behind the messages already waiting, and they go as one turn once the compaction ends; breaks: the message jumps the waiting ones into the compaction's turn, which no card draws, and the agent answers it first", () => {
  const started = play([...runningWithSteer]).state;
  const claude = { ...started, session: { ...started.session!, driver: "claudeAgent" } };
  const compacting = [
    send("left unify too"),
    signal({
      kind: "turn-ended",
      turn: T(1),
      outcome: { kind: "completed" },
      source: "agent",
      context: { usedTokens: 320_000, maxTokens: 1_000_000, autoCompactThreshold: 367_000 },
    }),
    prepared(3),
    sent(3),
  ];
  expect(play(compacting, claude).state.runs[r(3)]).toMatchObject({
    state: "running",
    maintenance: true,
  });
  expect(
    play([...compacting, { _tag: "Steer", runId: r(3), text: "and the backlog" }], claude).decision,
  ).toMatchObject({ _tag: "Reject", rejection: { reason: "run-not-running" } });

  expect(play([...compacting, send("later", { into: "auto" })], claude).state.queue).toEqual([
    r(2),
    r(4),
  ]);
  const compacted = play(
    [
      ...compacting,
      send("and the backlog"),
      signal({ kind: "turn-ended", turn: T(3), outcome: { kind: "completed" }, source: "agent" }),
    ],
    claude,
  ).state;
  expect(compacted.runs[r(2)]?.end).toEqual({ kind: "folded", into: r(4) });
  expect(compacted.runs[r(4)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.ownTurns.ts | b.state.endedRuns.findLast((id) => b.state.runs[id]?.end?.kind !== "folded") ?? → b.state.endedRuns.at(-1) ??
it("ED-SELFNOTFOLDED: A turn the agent opens itself while the person's messages wait, folded into one run, joins the latest run that ran, never a message folded into the waiting one; breaks: that message reads as sent during the agent's turn while its words wait for the next", () => {
  const scene = play([
    ...runningWithSteer,
    send("left unify too", { interactionMode: "plan" }),
    send("and the board's sections", { interactionMode: "plan" }),
    turnEnded,
    selfTurn(),
  ]);
  expect(scene.state.runs[r(2)]?.end).toEqual({ kind: "folded", into: r(3) });
  expect(scene.state.runs[r(4)]).toMatchObject({
    trigger: { kind: "wake", cause: "self" },
    joins: r(1),
  });
});

// witness: apps/server/src/engine/domain/decide.steer.ts | if (run.stopAsked !== null || b.state.closing !== null) → if (b.state.closing !== null)
it("ED-STOP-UNSENT: A picture sent during Stop waits for its own turn and a pending admission never turns into a read", () => {
  const picture = {
    _tag: "Steer",
    runId: r(1),
    text: "later",
    attachments: [steeredPicture],
  } as const;
  const other: Principal = { kind: "person", subject: "other" };
  const moved = play([
    ...runningWithPictureSteer,
    picture,
    { command: { _tag: "Requeue", itemId: `${r(1)}/i/2` }, by: { kind: "engine" } },
    stop(),
    restarted,
  ] as never);
  expect(moved.state.runs[r(2)]?.personBody).toMatchObject({
    attachments: [steeredPicture],
    delivery: { state: "refused" },
  });
  expect(moved.state.activeRunId).toBeNull();
  expect(moved.state.recovery?.items).toEqual([message(1)]);
  const steps = [...runningWithPictureSteer, stop(), { command: picture, by: other }];
  expect(play(steps).decision).toMatchObject({ rejection: { reason: "run-not-running" } });
  const queued = play([
    ...steps,
    { command: send("later", { attachments: [steeredPicture] }), by: other },
    restarted,
  ]);
  expect(queued.state.runs[r(2)]).toMatchObject({
    state: "admitted",
    principal: other,
    personBody: { attachments: [steeredPicture], delivery: { state: "queued" } },
  });
  const own = play([
    ...idle,
    send("unsent", { attachments: [steeredPicture] }),
    selfTurn(),
    stop(2),
    restarted,
    prepared(2),
  ]);
  expect(own.state.runs[r(2)]?.personBody?.delivery.state).toBe("refused");
  expect(own.effects).toEqual([]);
});
