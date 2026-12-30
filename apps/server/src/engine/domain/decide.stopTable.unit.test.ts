// @effect-diagnostics globalConsole:off -- the printed table is the unit's receipt in its output.
import { expect, it } from "vite-plus/test";
import {
  effectId,
  wakeId,
  type ItemFrom,
  type MateMessageItem,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import {
  T,
  T0,
  atWork,
  ended,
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
} from "../testing/scene.ts";

type Steps = Parameters<typeof play>[0];
const at = (ms: number, command: Command) => ({ command, at: T0 + ms });
const peer = { projectId: "p-b", projectName: "Notes", mateName: "Bee" };
/** A message another Mate sent, or its answer. */
const told = (kind: "ask" | "answer") => ({
  command: send(kind, {
    from: {
      kind: "mate",
      message: { id: kind, kind, inReplyTo: "sent-1", from: peer } as unknown as MateMessageItem,
    } satisfies ItemFrom,
  }),
  at: T0 + 1,
  by: { kind: "mate", messageId: kind, ownerUserId: "ana" } as const,
});
const brief = at(1, send("brief", { from: { kind: "task", taskId: "t-1" } }));
const begun = (n: number, ms: number) => [at(ms, prepared(n)), at(ms, sent(n))];
const helper = signal({
  kind: "work-upserted",
  work: "w1",
  origin: T(1),
  workKind: "helper",
  status: "running",
  title: "Explore",
});
const interrupted = ended(1, { kind: "interrupted" });
const afterStop = [
  at(5, interrupted),
  at(6, prepared(2)),
  at(6, opened(2, { session: "s2" })),
  at(6, sent(2)),
];
const interruptFailed = settled(r(1), "provider.interrupt", { kind: "failed", reason: "no turn" });
/** A Stop whose control drew the message behind the turn as waiting. */
const listing = (seen: number): Command => ({
  _tag: "Stop",
  expectTurnId: r(seen),
  waiting: [r(2)],
});
const restart: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
/** Eighteen turns, one after another; the last runs. */
const longAgo = Array.from({ length: 18 }, (_, i) => i + 2).flatMap((n) => [
  at(n * 10, send(`turn ${n}`)),
  ...begun(n, n * 10),
  ...(n === 19 ? [] : [at(n * 10 + 5, ended(n))]),
]);

const own = (turn: string, wokenBy?: ReadonlyArray<string>) =>
  signal({
    kind: "turn-started",
    turn: turn as TurnHandle,
    origin: "self",
    providerTurnId: turn,
    ...(wokenBy === undefined ? {} : { wokenBy }),
  });
const shell = (status: "running" | "completed") =>
  signal({
    kind: "work-upserted",
    work: "sh1",
    origin: "own-2" as TurnHandle,
    workKind: "shell",
    status,
    title: "Watch the build",
    ...(status === "completed" ? { betweenTurns: true as const } : {}),
  });
const ownOver = signal({
  kind: "turn-ended",
  turn: "own-2" as TurnHandle,
  outcome: { kind: "completed" },
  source: "agent",
});
/** The agent's own turn 2 leaves a shell, which outlives eighteen turns and wakes the agent. */
const shellLongAgo: Steps = [
  send("go"),
  prepared(1),
  opened(1, { selfTurns: true }),
  sent(1),
  at(1, ended(1)),
  at(2, own("own-2")),
  at(2, shell("running")),
  at(3, ownOver),
  ...Array.from({ length: 18 }, (_, i) => i + 3).flatMap((n) => [
    at(n * 10, send(`turn ${n}`)),
    ...begun(n, n * 10),
    at(n * 10 + 5, ended(n)),
  ]),
  at(300, shell("completed")),
  at(301, own("own-21", ["sh1"])),
];

/** What a Stop finds; the turn its person saw is run 1, unless the row names another. */
const STATES: ReadonlyArray<readonly [name: string, before: Steps, seen?: number]> = [
  ["it runs", running],
  ["it runs, their words wait", [...running, at(1, send("behind"))]],
  ["it runs, a Mate's message waits", [...running, told("ask")]],
  ["it was asked to stop", [...running, stop()]],
  ["its session closes on the Stop", [...running, stop(), stop()]],
  ["it ended", [...running, at(5, ended(1))]],
  ["it ended and left a helper", [...running, helper, at(5, ended(1))]],
  [
    "it ended, words written while it ran now run",
    [...running, at(1, send("behind")), at(5, ended(1)), ...begun(2, 6)],
  ],
  [
    "it ended, words written after it now run",
    [...running, at(5, ended(1)), at(6, send("next")), ...begun(2, 6)],
  ],
  [
    "it ended, a Mate's message now runs",
    [...running, told("ask"), at(5, ended(1)), ...begun(2, 6)],
  ],
  [
    "it ended, a Mate's answer now runs",
    [...running, told("answer"), at(5, ended(1)), ...begun(2, 6)],
  ],
  ["it ended, a brief now runs", [...running, brief, at(5, ended(1)), ...begun(2, 6)]],
  ["it was stopped, a Mate's message now runs", [...running, told("ask"), stop(), ...afterStop]],
  ...(["ask", "answer"] as const).map(
    (kind) =>
      [
        `it was stopped by a Stop that listed a Mate's ${kind}, which now runs`,
        [...running, told(kind), at(2, listing(1)), ...afterStop],
      ] as const,
  ),
  [
    "it was stopped by a Stop that listed a brief, which now runs",
    [...running, brief, at(2, listing(1)), ...afterStop],
  ],
  [
    "it was stopped, words written after the Stop now run",
    [...running, stop(), at(1, send("instead")), ...afterStop],
  ],
  ["it ended eighteen turns ago", [...running, at(5, ended(1)), ...longAgo]],
  ["it ended eighteen turns ago, a shell of an older one now woke the agent", shellLongAgo, 3],
  [
    "it went on with a turn a restart cut, a Mate's older message now runs",
    [
      ...running,
      atWork(1),
      told("ask"),
      at(5, restart),
      at(5, { _tag: "WakeFired", wakeId: wakeId("mate" as never, "restart-continuation", r(1)) }),
      at(5, prepared(3)),
      at(5, opened(3)),
      at(5, sent(3)),
      at(5, ended(3)),
    ],
    3,
  ],
  [
    "a restart cut it and it is to go on, a Mate's answer now runs",
    [...running, atWork(1), told("answer"), at(5, restart)],
  ],
];

const ACTS: ReadonlyArray<readonly [name: string, command: (seen: number) => Command]> = [
  ["names it", (seen) => ({ _tag: "Stop", expectTurnId: r(seen) })],
  ["names it, lists nothing", (seen) => ({ _tag: "Stop", expectTurnId: r(seen), waiting: [] })],
  ["names it, lists 2", listing],
  ["names nothing", () => stop()],
];

/** One answer: refused, or the runs stopped or asked to and whether the session closes. */
const answer = (steps: Steps): string => {
  const { decision, events, effects } = play(steps);
  if (decision._tag === "Reject") return decision.rejection.reason;
  const asked = events.flatMap((e) => (e._tag === "RunStopAsked" ? [e.runId] : []));
  return [
    ...asked.map((id) => `stops ${id.slice(id.lastIndexOf("/") + 1)}`),
    ...(effects.some(({ kind }) => kind === "session.close") ? ["closes"] : []),
  ].join(", ");
};

const TABLE = [
  ["it runs", "stops 1", "stops 1", "stops 1", "stops 1"],
  [
    "it runs, their words wait",
    "stops 2, stops 1",
    "stops 1",
    "stops 2, stops 1",
    "stops 2, stops 1",
  ],
  ["it runs, a Mate's message waits", "stops 1", "stops 1", "stops 1", "stops 1"],
  ["it was asked to stop", "closes", "closes", "closes", "closes"],
  [
    "its session closes on the Stop",
    "stop-already-asked",
    "stop-already-asked",
    "stop-already-asked",
    "stop-already-asked",
  ],
  ["it ended", "run-not-running", "run-not-running", "run-not-running", "run-not-running"],
  ["it ended and left a helper", "closes", "closes", "closes", "closes"],
  ["it ended, words written while it ran now run", "stops 2", "run-ended", "stops 2", "stops 2"],
  ["it ended, words written after it now run", "run-ended", "run-ended", "stops 2", "stops 2"],
  ["it ended, a Mate's message now runs", "run-ended", "run-ended", "run-ended", "stops 2"],
  ["it ended, a Mate's answer now runs", "run-ended", "run-ended", "run-ended", "stops 2"],
  ["it ended, a brief now runs", "run-ended", "run-ended", "run-ended", "stops 2"],
  ["it was stopped, a Mate's message now runs", "run-ended", "run-ended", "run-ended", "stops 2"],
  [
    "it was stopped by a Stop that listed a Mate's ask, which now runs",
    "run-ended",
    "run-ended",
    "run-ended",
    "stops 2",
  ],
  [
    "it was stopped by a Stop that listed a Mate's answer, which now runs",
    "run-ended",
    "run-ended",
    "run-ended",
    "stops 2",
  ],
  [
    "it was stopped by a Stop that listed a brief, which now runs",
    "run-ended",
    "run-ended",
    "run-ended",
    "stops 2",
  ],
  [
    "it was stopped, words written after the Stop now run",
    "run-ended",
    "run-ended",
    "stops 2",
    "stops 2",
  ],
  ["it ended eighteen turns ago", "run-ended", "run-ended", "run-ended", "stops 19"],
  [
    "it ended eighteen turns ago, a shell of an older one now woke the agent",
    "run-ended",
    "run-ended",
    "run-ended",
    "stops 21",
  ],
  [
    "it went on with a turn a restart cut, a Mate's older message now runs",
    "run-ended",
    "run-ended",
    "run-ended",
    "stops 2",
  ],
  [
    "a restart cut it and it is to go on, a Mate's answer now runs",
    "stops 1",
    "stops 1",
    "stops 1",
    "stops 1, stops 2",
  ],
];

// witness: apps/server/src/engine/domain/decide.send.ts | return run === undefined || ownWords(run); → return true;
it("ED-STOP-LATE: A Stop that comes late ends only what it would have ended in time, the turn its person saw and the person's own words behind it; breaks: a Stop pressed as the turn ends, twice, or on an old screen stops another Mate's message, a brief or a turn nobody pressed it for", () => {
  const rows = STATES.map(([name, before, seen = 1]) => [
    name,
    ...ACTS.map(([, command]) => answer([...before, at(1_000, command(seen))])),
  ]);
  const head = ["the turn seen", ...ACTS.map(([name]) => name)];
  const wide = head.map((_, i) => Math.max(...[head, ...rows].map((row) => row[i]!.length)));
  console.log(
    [head, ...rows].map((row) => row.map((c, i) => c.padEnd(wide[i]!)).join(" | ")).join("\n"),
  );
  expect(rows).toEqual(TABLE);
});

const ends = (steps: Steps) => {
  const { state } = play(steps);
  return {
    first: state.runs[r(1)]?.end?.kind ?? state.runs[r(1)]?.state,
    active: state.activeRunId,
    session: state.session?.id ?? null,
    /** What wakes the agent by itself; a note held for the next message does not. */
    wakes: Object.values(state.wakes).flatMap(({ kind, dueAt }) => (dueAt <= T0 ? [kind] : [])),
  };
};

// witness: apps/server/src/engine/domain/decide.effects.ts | if (b.state.session?.id === run.sessionId) return closeSession(b, "stop"); → if (b.state.session === null) return closeSession(b, "stop");
it("ED-STOP-UNREACHED: A Stop whose interrupt fails closes the session, and only its close ends the run and lets the next go, on a new session; breaks: the next message goes into a session whose old turn still works", () => {
  const failed = play([...running, told("ask"), stop(), interruptFailed]);
  expect(failed.effects).toMatchObject([
    { kind: "session.close", payload: { sessionId: "s1", reason: "stop" } },
  ]);
  expect(failed.state.activeRunId).toBe(r(1));
  const closed = [
    ...running,
    told("ask"),
    stop(),
    interruptFailed,
    settled("s1", "session.close", { kind: "ok" }),
  ];
  expect(ends(closed)).toMatchObject({ first: "stopped", active: r(2), session: null });
});

// witness: apps/server/src/engine/domain/decide.restart.ts | const stopped = stopAsked !== null || closedByStop; → const stopped = stopAsked !== null;
it("ED-STOP-RESTART: A restart remembers the Stop: the run ends stopped by its person and is not continued, and work its close was ending ends stopped with nobody woken for it; breaks: the stopped turn reads as cut and asks for a message to go on, or the agent wakes to finish what the person stopped", () => {
  const asked = [...running, stop(), restart];
  expect(play(asked).state.runs[r(1)]?.end).toEqual({
    kind: "stopped",
    by: { kind: "person", subject: "ana" },
  });
  expect(ends(asked).wakes).toEqual([]);
  // The close was on its way as the server died: the restart names it cut, or never started.
  const close = effectId("s1", "session.close", 1);
  const bootId = "boot-2" as never;
  const cutClose: Command = { _tag: "Recovered", bootId, cutEffects: [close] };
  const unsentClose: Command = {
    _tag: "Recovered",
    bootId,
    cutEffects: [],
    unstartedEffects: [close],
  };
  for (const boot of [cutClose, unsentClose]) {
    expect(ends([...running, helper, ended(1), stop(), boot]).wakes).toEqual([]);
  }
  const closing = play([...running, helper, ended(1), stop(), cutClose]);
  expect(Object.keys(closing.state.effects)).toEqual([]);
  expect(
    closing.log.flatMap((e) =>
      e._tag === "ItemClosed" && e.body.kind === "work" ? [e.body.status] : [],
    ),
  ).toEqual(["stopped"]);
  expect(play([...running, helper, stop(), restart]).state.runs[r(1)]?.end?.kind).toBe("stopped");
});
