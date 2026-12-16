import { expect, it } from "vite-plus/test";
import type { Command } from "./command.ts";
import { runAbout } from "./state.ts";
import {
  T,
  T0,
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
} from "../testing/scene.ts";

const MINUTE = 60_000;
const aimed = (number: number) => ({ kind: "aimed", about: { kind: "change", number } }) as const;
/** A message aimed at Draft `number` from its card, running in a turn that takes steers. */
const aimedRunning = (number: number) => [
  send("fix the empty state", { from: aimed(number) }),
  prepared(1),
  opened(1, { steer: true }),
  sent(1),
];
const steer = (text: string, number?: number, run = 1): Command => ({
  _tag: "Steer",
  runId: r(run),
  text,
  ...(number === undefined ? {} : { about: { kind: "change", number } }),
});
const recovered: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const about = (scene: ReturnType<typeof play>, n: number) => runAbout(scene.state.runs[r(n)]!);

// witness: apps/server/src/engine/domain/evolve.ts |               : [...run.aimed, { itemId: event.itemId, number: named }], →               : run.aimed,
it("ED-RUNABOUT: A run is known to work on the Draft its message was aimed at, then on each Draft an aimed message steered into it names, each once; a typed message's run names none", () => {
  expect(about(play(running), 1), "a typed message").toEqual([]);
  expect(about(play(aimedRunning(7)), 1), "aimed from a card").toEqual([7]);
  expect(
    about(play([...aimedRunning(7), steer("also this", 9), steer("and that", 7)]), 1),
    "steered into it",
  ).toEqual([7, 9]);
  expect(
    about(play([send(), prepared(1), opened(1, { steer: true }), sent(1), steer("on #4", 4)]), 1),
    "a typed run an aimed steer reached",
  ).toEqual([4]);
});

// witness: apps/server/src/engine/domain/evolve.ts | : runAbout(state.runs[event.joins]!), → : [],
it("ED-ABOUTJOINS: A run works on what the run it joins works on, then on what its own messages name, through every run between: a usage resume, a resume of a resume, a restart's continuation, the agent's own turn after a hidden compaction", () => {
  const limited = [...aimedRunning(7), signal({ kind: "usage-limit", resetsAt: T0 + MINUTE })];
  const resumed = [...limited, fired("usage-resume", r(1), T0 + MINUTE)];
  expect(about(play(resumed), 2), "a usage resume").toEqual([7]);
  const steered = play([...resumed, prepared(2), sent(2), steer("and #9", 9, 2)]);
  expect(about(steered, 2), "a resume an aimed message steered into").toEqual([7, 9]);
  const probed = play([
    ...aimedRunning(7),
    signal({ kind: "usage-limit", resetsAt: null }),
    fired("usage-probe", r(1), T0 + 15 * MINUTE),
    prepared(2),
    signal({ kind: "usage-limit", turn: T(2), resetsAt: null }),
    fired("usage-probe", r(2), T0 + 45 * MINUTE),
  ]);
  expect(probed.state.runs[r(3)]?.joins, "a resume of a resume").toBe(r(2));
  expect(about(probed, 3)).toEqual([7]);
  const continued = play([...aimedRunning(7), recovered, fired("restart-continuation", r(1), T0)]);
  expect(continued.state.runs[r(2)]?.joins).toBe(r(1));
  expect(about(continued, 2), "a restart's continuation").toEqual([7]);
  const aimedState = play(aimedRunning(7)).state;
  const claude = { ...aimedState, session: { ...aimedState.session!, driver: "claudeAgent" } };
  const compacted = play(
    [
      signal({
        kind: "turn-ended",
        turn: T(1),
        outcome: { kind: "completed" },
        source: "agent",
        context: {
          usedTokens: 320_000,
          maxTokens: 1_000_000,
          autoCompactWindow: 400_000,
          autoCompactThreshold: 367_000,
        },
      }),
      prepared(2),
      sent(2),
      ended(2),
      signal({ kind: "turn-started", turn: "bg" as never, origin: "self", providerTurnId: "bg" }),
    ],
    claude,
  );
  expect(compacted.state.runs[r(2)]).toMatchObject({ maintenance: true, joins: r(1) });
  expect(compacted.state.runs[r(3)]?.joins, "a self turn after the hidden compaction").toBe(r(2));
  expect(about(compacted, 3)).toEqual([7]);
  const free = play([...running, recovered, fired("restart-continuation", r(1), T0)]);
  expect(about(free, 2), "the continuation of a typed message's run").toEqual([]);
});

// witness: apps/server/src/engine/domain/evolve.ts |                 body.delivery.state === "refused" && → false &&
it("ED-ABOUTREFUSED: A run is about the Draft an aimed message names only while that message is delivered or being delivered: a steer the agent refused leaves it, while the opener's own aim stays; breaks: a refused steer aimed at another Draft holds that Draft's Accept until the run ends", () => {
  const steered = play([...aimedRunning(7), steer("and #9", 9)]);
  const opened = steered.events.findLast(
    (event) => event._tag === "ItemOpened" && event.body.kind === "person",
  );
  const item = opened?._tag === "ItemOpened" ? opened.itemId : "";
  expect(about(steered, 1), "being delivered").toEqual([7, 9]);
  const refused = play([
    ...aimedRunning(7),
    steer("and #9", 9),
    settled(item, "provider.steer", { kind: "failed", reason: "refused" }),
  ]);
  expect(about(refused, 1), "refused").toEqual([7]);
});

// witness: apps/server/src/engine/domain/decide.send.ts |     joins: continues?.id ?? null, →     joins: null,
it("ED-CONTINUES: A person's press that goes on with the run that broke off (Try again, Continue after a restart) joins it and works on what it worked on, whole: one that failed, crashed, or was cut by a restart nothing continued; breaks: Try again on a rework aimed at a Draft names nothing and leaves that Draft's Accept open while the Mate works on it again", () => {
  const again = send("Try again", { continues: r(1) });
  const failed = [...aimedRunning(7), ended(1, { kind: "failed", class: "provider", words: "x" })];
  const crashed = [...aimedRunning(7), signal({ kind: "session-exited", reason: "exit 137" })];
  const cut = [...aimedRunning(7), recovered];
  for (const [kind, scene] of [
    ["failed", play([...failed, again])],
    ["crashed", play([...crashed, again])],
    ["cut", play([...cut, again])],
  ] as const) {
    expect(scene.state.runs[r(1)]?.end?.kind, kind).toBe(
      kind === "cut" ? "cut-by-restart" : kind === "failed" ? "failed" : "crashed",
    );
    expect(scene.state.runs[r(2)]?.joins, kind).toBe(r(1));
    expect(about(scene, 2), kind).toEqual([7]);
  }
  expect(play([...cut, again]).state.runs[r(1)]?.end).toMatchObject({ continuedBy: r(2) });
});

// witness: apps/server/src/engine/domain/decide.send.ts |   if (continued) throw new Rejected("run-continued"); →   if (false) throw new Rejected("run-continued");
it("ED-CONTINUESONCE: A press that goes on with a run too late is refused, never sent as a message of its own: once a run went on with it (the press made twice, Continue after the restart's own continuation) as already continued, and where newer work came after it, it ended well or it is still on as nothing to continue; two presses make one retry", () => {
  const again = send("Try again", { continues: r(1) });
  const crashed = [...aimedRunning(7), signal({ kind: "session-exited", reason: "exit 137" })];
  const refusal = (scene: ReturnType<typeof play>) =>
    scene.decision._tag === "Reject" ? scene.decision.rejection.reason : "accepted";
  const twice = play([...crashed, again, again]);
  expect(refusal(twice), "pressed twice").toBe("run-continued");
  expect(Object.keys(twice.state.runs), "one retry").toEqual([r(1), r(2)]);
  const continued = [...aimedRunning(7), recovered, fired("restart-continuation", r(1), T0)];
  expect(refusal(play([...continued, again])), "the restart's continuation").toBe("run-continued");
  expect(refusal(play([...crashed, send("Something else"), again])), "newer work").toBe(
    "nothing-to-continue",
  );
  expect(refusal(play([...aimedRunning(7), ended(1), again])), "ended well").toBe(
    "nothing-to-continue",
  );
  expect(refusal(play([...aimedRunning(7), again])), "still on").toBe("nothing-to-continue");
});

/** A background job run 1's turn started; one that completes does so between the agent's turns. */
const job = (status: "running" | "completed", between = status === "completed") =>
  signal({
    kind: "work-upserted",
    work: "job",
    origin: T(1),
    workKind: "shell",
    status,
    title: "pnpm test",
    ...(between ? { betweenTurns: true as const } : {}),
  });
/** Run 1, aimed at #6 on an agent that opens turns of its own, left a job running as it ended. */
const jobLeft = [
  send("fix the empty state", { from: aimed(6) }),
  prepared(1),
  opened(1, { selfTurns: true, steer: true }),
  sent(1),
  job("running"),
  ended(1),
];
const ownTurn = signal({
  kind: "turn-started",
  turn: "x1" as never,
  origin: "self",
  providerTurnId: "x1",
});
/** A free message, on its way. */
const freeSending = [send("Tidy the README"), prepared(2)];

// witness: apps/server/src/engine/domain/evolve.ts |       const taking = active?.state === "sending" && active.id !== event.runId ? active.id : null; →       const taking = null;
it("ED-FILEDTAKES: The run whose message is on its way as the agent's own turn on another run's finished work is filed beside it works on what that run was about, as the agent goes on with it once the message lands; a turn filed under the message's own run takes nothing; breaks: the Draft a rework's finished job was for offers Accept the moment a free message lands while the agent acts on the job's result", () => {
  const filed = play([...jobLeft, job("completed"), ...freeSending, ownTurn]);
  expect(filed.state.runs[r(2)]?.trigger.kind).toBe("person");
  expect([about(filed, 1), about(filed, 2)], "filed under the job's run").toEqual([[6], [6]]);
  const own = play([...jobLeft, job("completed", false), ...freeSending, ownTurn]);
  expect(about(own, 2), "nothing due: filed under the message's run").toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts |     if (open && active.id !== runId) b.emit({ _tag: "ResultTaken", runId: active.id, from: runId }); →     if (false) b.emit({ _tag: "ResultTaken", runId: active.id, from: runId });
it("ED-RESULTTAKEN: A finished result the driver hands into another run's turn (one open, or a message on its way) makes that run work on what the work's run was about; one finished in its own run's turn moves nothing; breaks: the Draft a rework's job was for offers Accept the moment the job ends in a free message's turn, though the agent goes on with its result there", () => {
  const sending = play([...jobLeft, ...freeSending, job("completed")]);
  expect(about(sending, 2), "a message on its way").toEqual([6]);
  const lands = signal({
    kind: "turn-started",
    turn: T(2),
    origin: "engine",
    providerTurnId: "t2",
  });
  const running = play([...jobLeft, ...freeSending, lands, sent(2), job("completed", false)]);
  expect(running.state.runs[r(2)]?.state, "its turn open").toBe("running");
  expect(about(running, 2)).toEqual([6]);
  const inOwn = play([...jobLeft.slice(0, -1), job("completed", false)]);
  expect(
    inOwn.log.filter((e) => e._tag === "ResultTaken"),
    "its own run's turn",
  ).toEqual([]);
});
