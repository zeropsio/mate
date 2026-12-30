import { expect, it } from "vite-plus/test";
import { ConversationId, SessionId, wakeId, type Principal } from "@t3tools/contracts";
import type { Command, EffectDraft } from "./command.ts";
import { HELD_FOR_SEND } from "./state.ts";
import {
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  settled,
  signal,
  stop,
  T,
  T0,
} from "../testing/scene.ts";

const conversation = ConversationId.make("mate");
const crew: Principal = { kind: "crew", startedBy: "ana" };
const SLEEP = "Wait two minutes, then print a confirmation";
const lostNote = (titles: string, how = "by a restart", plural = false) =>
  plural
    ? `Your background work ${titles} were stopped ${how} before they reported.`
    : `Your background work ${titles} was stopped ${how} before it reported.`;
const upserted = (key: string, title: string, status: "running" | "lost" | "stopped", n = 1) =>
  ({
    kind: "work-upserted",
    work: key,
    origin: T(n),
    workKind: "shell",
    status,
    title,
  }) as const;
const work = (key: string, title: string, n = 1): Command =>
  signal(upserted(key, title, "running", n));
/** The bridge's own order as a session dies: its live work lost, then the exit. */
const exited = (...titles: ReadonlyArray<readonly [string, string]>): Command =>
  signal(...titles.map(([key, title]) => upserted(key, title, "lost")), {
    kind: "session-exited",
    reason: "exit 137",
  });
const recovered = (): Command => ({ _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] });
const sent = (run: number) => settled(r(run), "provider.send", { kind: "ok" });
const sessionClosed = (session = "s1") => settled(session, "session.close", { kind: "ok" });
const backgrounded = [...running, work("w1", SLEEP), ended(1)];
const lostWakeId = wakeId(conversation, "lost-work", "note");
const lostFired = fired("lost-work", "note", T0);
const sendText = (scene: { readonly effects: ReadonlyArray<EffectDraft> }) =>
  scene.effects.flatMap((effect) =>
    effect.kind === "provider.send" ? [(effect.payload as { text: string }).text] : [],
  );
/** Lost-work notes that would wake the Mate on their own: one held for a message never does. */
const dueLostWork = (
  wakes: ReadonlyArray<{ readonly kind: string; readonly dueAt: number | null }>,
) => wakes.filter((wake) => wake.kind === "lost-work" && wake.dueAt !== Number.MAX_SAFE_INTEGER);

// witness: apps/server/src/engine/domain/decide.lostWork.ts | if (notes.length === 0 || !hearsWhere(run)) return words; → if (notes.length === 0 || run.maintenance) return words;
it("ED-COMMAND-NOTE: A slash command goes to the agent alone, and a note of lost work it finds waiting reaches the agent after it; breaks: the command arrives as ordinary words, or the agent never hears that its work was stopped", () => {
  const command = [
    ...running,
    work("w1", SLEEP),
    send("/compact"),
    ended(1),
    exited(["w1", SLEEP]),
    prepared(2),
    opened(2, { session: "s2" }),
  ];
  expect(sendText(play(command))).toEqual(["/compact"]);
  const over = [...command, sent(2), { ...ended(2), sessionId: SessionId.make("s2") } as Command];
  expect(play(over).state.wakes[lostWakeId]).toMatchObject({ dueAt: T0 });
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | served === b.state.latestRunId → served !== b.state.latestRunId
it("ED83: Lost background work wakes the agent once on the run it served and the note names the work", () => {
  const rows = [
    { steps: [...backgrounded, recovered()], text: lostNote(`“${SLEEP}”`) },
    {
      steps: [...backgrounded, exited(["w1", SLEEP])],
      text: lostNote(`“${SLEEP}”`, "when its session ended"),
    },
  ];
  for (const { steps, text } of rows) {
    const { log, state } = play(steps);
    expect(log.filter((event) => event._tag === "WakeArmed" && event.kind === "lost-work")).toEqual(
      [expect.objectContaining({ wakeId: lostWakeId, dueAt: T0, joins: r(1), text })],
    );
    const woken = [...steps, lostFired];
    expect(play(woken).state.runs[r(2)]).toMatchObject({
      joins: r(1),
      trigger: { kind: "wake", cause: "lost-work" },
    });
    expect(sendText(play([...woken, prepared(2), opened(2)]))).toEqual([text]);
    expect(state.runs[r(2)]).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | if (lost.length === 0) return; → if (lost.length === 0 || crewCarriesOn(b.state)) return;
it("ED-CREWLOSS: A crewmate hears about lost background work on the next crew message without a turn of its own", () => {
  const crewmate = [
    {
      command: {
        _tag: "AssignAgent",
        agent: {
          instanceId: "claudeAgent",
          driver: "claudeAgent",
          model: null,
          profile: { kind: "crewmate", id: "backend", name: "Backend" },
        },
      } as Command,
      by: crew,
    },
    ...backgrounded,
  ];
  const rows = [
    { loss: recovered(), how: "by a restart" },
    { loss: exited(["w1", SLEEP]), how: "when its session ended" },
  ];
  for (const { loss, how } of rows) {
    const steps = [...crewmate, loss];
    const { state } = play(steps);
    expect(dueLostWork(Object.values(state.wakes))).toEqual([]);
    expect(state.runs[r(2)]).toBeUndefined();
    const next = [...steps, { command: send("next"), by: crew }, prepared(2), opened(2)];
    expect(sendText(play(next))).toEqual([`${lostNote(`“${SLEEP}”`, how)}\n\nnext`]);
    expect(play([...next, sent(2)]).state.wakes[lostWakeId]).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | if (notes.length === 0 || !hearsWhere(run)) return words; → if (notes.length === 0 || hearsWhere(run)) return words;
it("ED84: A person's message already waiting carries the note of lost work, with no wake of its own", () => {
  const rows = [
    [...running, work("w1", SLEEP), send("next"), ended(1), recovered()],
    [...backgrounded, recovered(), send("next")],
    [...backgrounded, recovered(), send("next"), lostFired],
  ];
  for (const steps of rows) {
    const scene = play([...steps, prepared(2), opened(2)]);
    expect(sendText(scene)).toEqual([`${lostNote(`“${SLEEP}”`)}\n\nnext`]);
    expect(Object.keys(scene.state.runs)).toEqual([r(1), r(2)]);
    expect(
      play([...steps, prepared(2), opened(2), sent(2)]).state.wakes[lostWakeId],
    ).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | stop: BY_THE_PERSON, → stop: "by a restart",
it("ED85: Lost work wakes no one after a person's Stop or an archive, and work a person's Stop ended reaches the agent with the next message, stopped by the person", () => {
  const noWake = [
    [...running, work("w1", SLEEP), stop(), ended(1), recovered()],
    // Only a crew archives over live work.
    [
      ...backgrounded,
      { command: { _tag: "Archive" } as Command, by: { kind: "engine" } as const },
      recovered(),
    ],
  ];
  for (const steps of noWake) {
    const { log } = play(steps);
    expect(log.some((event) => event._tag === "ItemClosed" && event.body.kind === "work")).toBe(
      true,
    );
    expect(
      dueLostWork(log.flatMap((event) => (event._tag === "WakeArmed" ? [event] : []))),
    ).toEqual([]);
  }

  const HELPER = "Watch the api build";
  const JOB = "Tail the worker log";
  const stoppedNote = lostNote(`“${HELPER}” and “${JOB}”`, "by the person", true);
  const steps = [
    ...running,
    work("w1", HELPER),
    work("w2", JOB),
    ended(1),
    stop(),
    sessionClosed(),
  ];
  const { log, state } = play(steps);
  expect(
    log.flatMap((e) => (e._tag === "ItemClosed" && e.body.kind === "work" ? [e.body.status] : [])),
  ).toEqual(["stopped", "stopped"]);
  expect(play([...steps, lostFired]).state.runs[r(2)]).toBeUndefined();
  expect(state.runs[r(2)]).toBeUndefined();
  const next = [...steps, send("carry on"), prepared(2), opened(2, { session: "s2" })];
  expect(sendText(play(next))).toEqual([`${stoppedNote}\n\ncarry on`]);
  expect(
    Object.values(play([...next, sent(2)]).state.wakes).map((wake) => wake.kind),
  ).not.toContain("lost-work");
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | if (runPending(b.state)) return; → if (!runPending(b.state)) return;
it("ED86: A note of lost work held for a message that never went fires on its own", () => {
  const held = [...running, work("w1", SLEEP), send("next"), ended(1), recovered()];
  const { log } = play([...held, stop(2)]);
  expect(
    log.findLast((event) => event._tag === "WakeArmed" && event.kind === "lost-work"),
  ).toMatchObject({ dueAt: T0, text: lostNote(`“${SLEEP}”`) });
  const woken = [...held, stop(2), lostFired, prepared(3), opened(3)];
  expect(sendText(play(woken))).toEqual([lostNote(`“${SLEEP}”`)]);
});

const MCP_NOTE = "Linear is connected for Claude (MCP server `linear`, 12 tools).";
const cardFinished: Command = {
  _tag: "ArmWake",
  kind: "mcp-ready",
  key: "proposal-1",
  dueAt: T0,
  text: MCP_NOTE,
};
const cardFired = fired("mcp-ready", "proposal-1", T0);
const mcpRuns = (scene: ReturnType<typeof play>) =>
  Object.values(scene.state.runs).filter(
    (run) => run.trigger.kind === "wake" && run.trigger.cause === "mcp-ready",
  );
const cardDue = (scene: ReturnType<typeof play>) =>
  scene.log.findLast((event) => event._tag === "WakeArmed" && event.kind === "mcp-ready");

// witness: apps/server/src/engine/domain/decide.wakes.ts | if (b.state.archived) return rearmLostWork(b, wake, HELD_FOR_SEND); → if (b.state.archived) return;
it("ED-ARCHIVEDNOTES: Notes about lost work, ready connectors and undrawn cards wait through an archive and reach the agent once on return", () => {
  const rows = [
    { kind: "lost-work", key: "note", text: lostNote(`“${SLEEP}”`) },
    { kind: "mcp-ready", key: "proposal-1", text: MCP_NOTE },
    { kind: "card-undrawn", key: "note", text: "Draw the card again." },
  ];
  for (const { kind, key, text } of rows) {
    const id = wakeId(conversation, kind, key);
    const archived = [
      ...running,
      ended(1),
      { _tag: "ArmWake", kind, key, text, dueAt: T0 } as const,
      { _tag: "Archive" } as const,
      fired(kind, key, T0),
    ];
    const { state } = play(archived);
    expect(state.archived).toBe(true);
    expect(state.runs[r(2)]).toBeUndefined();
    expect(state.wakes[id]).toMatchObject({ dueAt: HELD_FOR_SEND, text });

    const reopen = { command: { _tag: "Unarchive" }, at: T0 + 1_000 } as const;
    const back = [...archived, reopen];
    expect(play(back).state.wakes[id]).toMatchObject({ dueAt: reopen.at });
    expect(sendText(play([...back, fired(kind, key, reopen.at), prepared(2)]))).toEqual([text]);
    const next = [...back, send("next"), prepared(2)];
    expect(sendText(play(next))).toEqual([`${text}\n\nnext`]);
    expect(play([...next, sent(2)]).state.wakes[id]).toBeUndefined();
    const cancelled = play([...archived, { _tag: "CancelWake", wakeId: id }, reopen]);
    expect(cancelled.state.wakes[id]).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | ...cardNotes(b)].filter( → ...cardNotes(b).filter((wake) => wake.dueAt === HELD_FOR_SEND)].filter(
it("ED-MCPREADY: A finished MCP card wakes a Mate at rest once with its note, goes with a person's message already waiting instead, fired or not, and wakes nothing in an archived conversation; breaks: the Mate answers the card beside the person's message, or twice", () => {
  const atRest = play([...running, ended(1), cardFinished, cardFired, prepared(2)]);
  expect(mcpRuns(atRest)).toHaveLength(1);
  expect(sendText(atRest)).toEqual([MCP_NOTE]);

  const messages = [
    [...running, cardFinished, send("next"), cardFired, ended(1)],
    [...running, send("next"), cardFinished, cardFired, ended(1)],
    [...running, ended(1), send("next"), cardFinished, cardFired],
    [...running, ended(1), cardFinished, send("next")],
  ];
  for (const steps of messages) {
    const scene = play([...steps, prepared(2)]);
    expect(sendText(scene)).toEqual([`${MCP_NOTE}\n\nnext`]);
    expect(mcpRuns(scene)).toEqual([]);
    const sentScene = play([...steps, prepared(2), sent(2), ended(2)]);
    expect(Object.values(sentScene.state.wakes).map((wake) => wake.kind)).not.toContain(
      "mcp-ready",
    );
  }

  const archived = play([
    ...running,
    ended(1),
    { _tag: "Archive" } as Command,
    cardFinished,
    cardFired,
  ]);
  expect(Object.keys(archived.state.runs)).toEqual([r(1)]);
});

// witness: apps/server/src/engine/domain/decide.lostWork.ts | for (const wake of [b.state.wakes[lostWorkWakeId(b)], ...cardNotes(b)]) { → for (const wake of [b.state.wakes[lostWorkWakeId(b)]]) {
it("ED-MCPREADYREST: A finished MCP card's note waits out a running turn and comes due the moment the conversation is at rest, waking it once; breaks: the card finished while the Mate worked is never told", () => {
  const busy = [...running, cardFinished, cardFired];
  const held = play(busy);
  expect(mcpRuns(held)).toEqual([]);
  expect(cardDue(held)).toMatchObject({ dueAt: HELD_FOR_SEND });
  const rest = [...busy, { command: ended(1), at: T0 + 5_000 }];
  expect(cardDue(play(rest))).toMatchObject({ dueAt: T0 + 5_000 });
  const after = play([...rest, fired("mcp-ready", "proposal-1", T0 + 5_000), prepared(2)]);
  expect(mcpRuns(after)).toHaveLength(1);
  expect(sendText(after)).toEqual([MCP_NOTE]);
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | const status = workEndAtClose(item.body.status, reason === "stop"); → const status = reason === "stop" ? "stopped" : "lost";
it("ED-RESTINGCLOSE: A helper resting after its turn (Codex's idle) ends completed when its session closes, by a restart or a person's Stop, and no note or wake tells the Mate it was lost; work still running beside it is lost or stopped as before; breaks: after a restart the Mate is woken to hear that helpers which had reported were stopped", () => {
  const REVIEW = "Review the diff";
  const resting = signal({
    kind: "work-upserted",
    work: "w2",
    origin: T(1),
    workKind: "helper",
    status: "idle",
    title: REVIEW,
  });
  const endings = (steps: Parameters<typeof play>[0]) =>
    Object.fromEntries(
      play(steps).log.flatMap((e) =>
        e._tag === "ItemClosed" && e.body.kind === "work" ? [[e.body.title, e.body.status]] : [],
      ),
    );
  const lostWakes = (steps: Parameters<typeof play>[0]) =>
    play(steps).log.flatMap((e) =>
      e._tag === "WakeArmed" && e.kind === "lost-work" ? [e.text] : [],
    );

  const alone = [...running, resting, ended(1), recovered()];
  expect(endings(alone)).toEqual({ [REVIEW]: "completed" });
  expect(lostWakes(alone)).toEqual([]);
  expect(play([...alone, lostFired]).state.runs[r(2)]).toBeUndefined();

  const restarted = [...running, work("w1", SLEEP), resting, ended(1), recovered()];
  expect(endings(restarted)).toEqual({ [SLEEP]: "lost", [REVIEW]: "completed" });
  expect(lostWakes(restarted)).toEqual([lostNote(`“${SLEEP}”`)]);

  const stopped = [...running, work("w1", SLEEP), resting, ended(1), stop(), sessionClosed()];
  expect(endings(stopped)).toEqual({ [SLEEP]: "stopped", [REVIEW]: "completed" });
  expect(lostWakes(stopped)).toEqual([lostNote(`“${SLEEP}”`, "by the person")]);
});
