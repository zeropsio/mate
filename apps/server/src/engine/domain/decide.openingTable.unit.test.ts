// @effect-diagnostics globalConsole:off -- the printed tables are the unit's receipt in its output.
import { expect, it } from "vite-plus/test";

import type { Command } from "./command.ts";
import {
  T,
  T0,
  atWork,
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  send,
  sent,
  settled,
  signal,
  stop,
  withdraw,
} from "../testing/scene.ts";

type Steps = Parameters<typeof play>[0];
type Row = ReadonlyArray<string>;

const agent = (instanceId: string, driver = "claudeAgent") => ({
  instanceId,
  driver,
  model: "opus",
  options: [{ id: "effort", value: "high" }],
});
const assigned = {
  _tag: "AssignAgent",
  agent: { ...agent("claude-ana"), profile: { kind: "mate" } },
} as Command;
const mode = (runtimeMode: "full-access" | "approval-required"): Command => ({
  _tag: "SetRuntimeMode",
  runtimeMode,
});
const rotation = (fresh: boolean): Command => ({
  _tag: "RotateSession",
  reason: "chief",
  fresh,
  seed: null,
});
const restart: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const writing: Command = { _tag: "PrepareSession" };
const toolsReplaced: Command = { _tag: "ReplaceTools" } as Command;

/** The latest `session.open` asked in these steps, settled with what its handler reports of it. */
const opens = (steps: Steps, session: string, steer = false): Command => {
  const asked = steps
    .map((_, i) => play(steps.slice(0, i + 1)).effects)
    .flat()
    .findLast(({ kind }) => kind === "session.open")!;
  const payload = asked.payload as Record<string, unknown>;
  return {
    _tag: "EffectSettled",
    effectId: asked.effectId,
    outcome: {
      kind: "ok",
      value: {
        sessionId: session,
        driver: payload.driver,
        model: payload.model,
        nativeRef: "native-1",
        capabilities: { steer, steerTaken: steer, inSessionOptions: ["effort"] },
        requestedModel: payload.model,
        instanceId: payload.instanceId,
        options: payload.options ?? [],
        runtimeMode: payload.runtimeMode,
        rotation: payload.fresh === undefined ? null : { fresh: payload.fresh, seed: payload.seed },
        generation: payload.generation,
      },
    },
  };
};

/** What the step asks for: the message's send, a close by its reason, an open and its mode. */
const answer = (steps: Steps): string => {
  const { effects, state } = play(steps);
  const said = effects.flatMap(({ kind, payload }) => {
    const of = payload as Record<string, unknown>;
    if (kind === "provider.send") return [`sends on ${String(of.sessionId)}`];
    if (kind === "session.close") return [`closes (${String(of.reason)})`];
    if (kind === "session.open") return [`opens (${String(of.runtimeMode)})`];
    return kind === "run.prepare" ? ["asks admission"] : [];
  });
  return said.length > 0 ? said.join(", ") : state.queue.length > 0 ? "waits" : "nothing";
};

const print = (head: Row, rows: ReadonlyArray<Row>) => {
  const wide = head.map((_, i) => Math.max(...[head, ...rows].map((row) => row[i]!.length)));
  console.log(
    [head, ...rows].map((row) => row.map((c, i) => c.padEnd(wide[i]!)).join(" | ")).join("\n"),
  );
};

const begun = [assigned, mode("full-access"), send()];
const opening: Steps = [...begun, prepared(1)];
const ran: Steps = [...opening, opens(opening, "s1"), sent(1), ended(1)];
const idleClosed: Steps = [
  ...ran,
  fired("session-idle", "s1", T0 + 30 * 60_000),
  settled("s1", "session.close", { kind: "ok" }),
];
const written: Steps = [...idleClosed, writing];

const NOTHING_SENT = "it opens as the person writes, nothing sent yet";

/** Where a session is on its way when the change comes. */
const ON_THE_WAY: ReadonlyArray<readonly [string, Steps]> = [
  ["it opens for the message", opening],
  [
    "it opens as the person writes, their message behind it",
    [...written, send("two"), prepared(2)],
  ],
  [NOTHING_SENT, written],
];

const CHANGES: ReadonlyArray<readonly [string, ReadonlyArray<Command>]> = [
  ["nothing", []],
  ["stricter mode", [mode("approval-required")]],
  ["other model", [{ _tag: "SwitchModel", model: "sonnet" }]],
  [
    "option only a new session takes",
    [{ _tag: "SwitchModel", model: "opus", options: [{ id: "fastMode", value: true }] }],
  ],
  [
    "option it takes per turn",
    [{ _tag: "SwitchModel", model: "opus", options: [{ id: "effort", value: "low" }] }],
  ],
  ["there and back", [mode("approval-required"), mode("full-access")]],
  ["rotated", [rotation(false)]],
  ["rotated afresh", [rotation(true)]],
];

const OPENING_TABLE = [
  ["nothing", "sends on s2", "sends on s2", "nothing; then sends on s2"],
  ["stricter mode", "closes (settings)", "closes (settings)", "nothing; then closes (settings)"],
  ["other model", "closes (model)", "closes (model)", "nothing; then closes (model)"],
  [
    "option only a new session takes",
    "closes (settings)",
    "closes (settings)",
    "nothing; then closes (settings)",
  ],
  ["option it takes per turn", "sends on s2", "sends on s2", "nothing; then sends on s2"],
  ["there and back", "sends on s2", "sends on s2", "nothing; then sends on s2"],
  ["rotated", "closes (closed)", "closes (closed)", "nothing; then closes (closed)"],
  ["rotated afresh", "closes (closed)", "closes (closed)", "nothing; then closes (closed)"],
];

// witness: apps/server/src/engine/domain/decide.runs.ts | const lacks = session === null ? null : misfit(b.state, session, run); → const lacks = session === null || run.sessionOpenAttempts > 0 ? null : misfit(b.state, session, run);
it("ED-OPENFIT: A message goes only into a session opened as its person last chose, whatever they changed while it opened; breaks: someone who switches from full access to asking as the session opens has their message run with full access, or a rotation asked meanwhile is lost", () => {
  const rows = CHANGES.map(([name, change]) => [
    name,
    ...ON_THE_WAY.map(([state, before]) => {
      const steps = [...before, ...change];
      const open = [...steps, opens(steps, "s2")];
      if (state !== NOTHING_SENT) return answer(open);
      return `${answer(open)}; then ${answer([...open, send("two"), prepared(2)])}`;
    }),
  ]);
  print(["changed while it opens", ...ON_THE_WAY.map(([name]) => name)], rows);
  expect(rows).toEqual(OPENING_TABLE);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | const owed = asked !== null && !servedRotation(b.state, asked, opened) ? asked : null; → const owed = asked;
it("ED-OPENAGAIN: The session opened again after a change runs as last chosen and takes the message, so the change costs one opening and never a loop; breaks: a message waits while its session opens and closes for ever", () => {
  const rows = CHANGES.slice(1).map(([name, change]) => {
    const changed = [...opening, ...change];
    const first = [...changed, opens(changed, "s2")];
    if (answer(first) === "sends on s2") return [name, "sends on s2"];
    const closed = [...first, settled("s2", "session.close", { kind: "ok" })];
    return [name, answer(closed), answer([...closed, opens(closed, "s3")])];
  });
  expect(rows).toEqual([
    ["stricter mode", "opens (approval-required)", "sends on s3"],
    ["other model", "opens (full-access)", "sends on s3"],
    ["option only a new session takes", "opens (full-access)", "sends on s3"],
    ["option it takes per turn", "sends on s2"],
    ["there and back", "sends on s2"],
    ["rotated", "opens (full-access)", "sends on s3"],
    ["rotated afresh", "opens (full-access)", "sends on s3"],
  ]);
});

const bo = { kind: "person", subject: "bo" } as const;
const byBo = (command: Command) => ({ command, by: bo });
const asking: Steps = [assigned, mode("approval-required")];
const anaOpens: Steps = [...asking, send("one"), prepared(1)];
const anaWorks: Steps = [...anaOpens, opens(anaOpens, "s1"), sent(1)];

/** The mode the message runs in once every session it asks for has opened or closed. */
const runsIn = (steps: Steps, session = 2): string => {
  const { effects } = play(steps);
  const asked = effects.find(({ kind }) => kind !== "run.prepare");
  const next = `s${session}`;
  if (asked === undefined || session > 5) return "waits";
  if (asked.kind === "session.open") return runsIn([...steps, opens(steps, next)], session + 1);
  if (asked.kind === "provider.send") return play(steps).state.session?.runtimeMode ?? "unknown";
  const { sessionId } = asked.payload as { readonly sessionId: string };
  const closed = settled(sessionId, "session.close", { kind: "ok" });
  return runsIn([...steps, closed], session);
};

const HOUR = 60 * 60_000;
const anaLimited: Steps = [
  ...anaWorks,
  signal({ kind: "usage-limit", turn: T(1), resetsAt: T0 + HOUR }),
];
/** The run these steps start, once its admission settles. */
const admitted = (steps: Steps): Steps => [
  ...steps,
  settled(play(steps).state.activeRunId!, "run.prepare", { kind: "ok" }),
];

/** Ana's message sent into a turn that a limit cuts before its agent read it. */
const anaSteers = (first: Steps[number], change: Steps): Steps => {
  const before: Steps = [...asking, first, prepared(1)];
  return admitted([
    ...before,
    opens(before, "s1", true),
    sent(1),
    atWork(),
    { _tag: "Steer", runId: r(1), text: "and the docs" },
    settled(`${r(1)}/i/3`, "provider.steer", { kind: "ok" }),
    ...change,
    signal({ kind: "usage-limit", turn: T(1), resetsAt: T0 + HOUR, parks: true }),
    settled("s1", "session.close", { kind: "ok" }),
    fired("usage-resume", r(1), T0 + HOUR),
  ]);
};

const ANA_WAITS: ReadonlyArray<readonly [string, (change: Steps) => Steps]> = [
  [
    "as its session opens",
    (change) => {
      const changed = [...anaOpens, ...change];
      return [...changed, opens(changed, "s1")];
    },
  ],
  ["before its admission", (change) => [...asking, send("one"), ...change, prepared(1)]],
  [
    "behind a running turn",
    (change) => [...anaWorks, send("two"), ...change, ended(1), prepared(2)],
  ],
  [
    "after a limit cut it",
    (change) => admitted([...anaLimited, ...change, fired("usage-resume", r(1), T0 + HOUR)]),
  ],
  [
    "after a limit, archived through the reset",
    (change) =>
      admitted([
        ...anaLimited,
        ...change,
        { _tag: "Archive" },
        fired("usage-resume", r(1), T0 + HOUR),
        { _tag: "Unarchive" },
      ]),
  ],
  ["unread in her turn a limit cut", (change) => anaSteers(send("one"), change)],
  ["unread in Bo's turn a limit cut", (change) => anaSteers(byBo(send("Bo's")), change)],
];
const wider = mode("full-access");
const stricter = mode("approval-required");
const MODES_BY: ReadonlyArray<readonly [string, Steps]> = [
  ["nobody", []],
  ["Bo widens", [byBo(wider)]],
  ["Bo's message widens", [byBo(send("Bo's", { settings: { runtimeMode: "full-access" } }))]],
  ["Bo widens, then Ana chooses it too", [byBo(wider), stricter, wider]],
  ["Bo widens, then Ana chooses the same", [byBo(wider), wider]],
  ["Ana widens", [wider]],
  ["Ana widens, Bo narrows", [wider, byBo(stricter)]],
  ["Ana widens, Bo narrows and widens", [wider, byBo(stricter), byBo(wider)]],
];
const [ASKS, FULL] = ["approval-required", "full-access"];
const MODES_TABLE = [
  ["nobody", ASKS, ASKS, ASKS, ASKS, ASKS, ASKS, ASKS],
  ["Bo widens", ASKS, ASKS, ASKS, ASKS, ASKS, ASKS, ASKS],
  ["Bo's message widens", ASKS, ASKS, ASKS, ASKS, ASKS, ASKS, ASKS],
  ["Bo widens, then Ana chooses it too", FULL, FULL, FULL, FULL, FULL, FULL, FULL],
  ["Bo widens, then Ana chooses the same", FULL, FULL, FULL, FULL, FULL, FULL, FULL],
  ["Ana widens", FULL, FULL, FULL, FULL, FULL, FULL, FULL],
  ["Ana widens, Bo narrows", ASKS, ASKS, ASKS, ASKS, ASKS, ASKS, ASKS],
  ["Ana widens, Bo narrows and widens", FULL, FULL, FULL, FULL, FULL, FULL, FULL],
];

// witness: apps/server/src/engine/domain/state.ts | : stricter(state.runtimeMode, run.modeAtMost); → : state.runtimeMode;
it("ED-MODEOWN: A message waiting to run never gets a freer mode by another person's choice, and a stricter one always holds; breaks: Ana asked to be asked before each command, Bo writes with full access, and her waiting message runs with full access", () => {
  const rows = MODES_BY.map(([name, change]) => [
    name,
    ...ANA_WAITS.map(([, waits]) => runsIn(waits(change))),
  ]);
  print(["who changes the mode", ...ANA_WAITS.map(([name]) => name)], rows);
  expect(rows).toEqual(MODES_TABLE);
});

/** The agent schedules itself a prompt in run 1's turn, as its CLI words the job. */
const schedules = (recurring: boolean, turn = T(1)): Command =>
  signal({
    kind: "item-closed",
    turn,
    key: "cron-1",
    by: { kind: "mate" },
    body: { kind: "call", title: "Schedule", state: "done" },
    data: {
      toolName: "CronCreate",
      input: { cron: "0 * * * *", prompt: "Look again", recurring },
      result: {
        content: `Scheduled ${recurring ? "recurring job" : "one-shot task"} job1 (hourly)`,
      },
    },
  } as never);
const working = signal({
  kind: "work-upserted",
  work: "w1",
  origin: T(1),
  workKind: "shell",
  status: "running",
  title: "Watch",
});
const due = (at = T0 + HOUR) => fired("agent-schedule", "job1", at);
const anaAtWork: Steps = [...anaWorks, atWork()];

/** Ana's turn sets a wake; its session is gone when the wake comes due. */
const ANA_WAKES: ReadonlyArray<readonly [string, (change: Steps) => Steps]> = [
  [
    "her one prompt later",
    (change) => [...anaAtWork, schedules(false), ended(1), ...change, restart, due()],
  ],
  [
    "her recurring prompt",
    (change) => [...anaAtWork, schedules(true), ended(1), ...change, restart, due()],
  ],
  [
    "her recurring prompt, due once before",
    (change) => [
      ...anaAtWork,
      schedules(true),
      ended(1),
      ...change,
      due(),
      restart,
      due(T0 + 2 * HOUR),
    ],
  ],
  [
    "her one prompt, its run forgotten since",
    (change) => [...anaAtWork, schedules(false), ended(1), ...change, ...manyByBo, restart, due()],
  ],
  [
    "her older turn's work, lost with its session",
    (change) => [
      ...anaAtWork,
      working,
      ended(1),
      send("two"),
      prepared(2),
      sent(2),
      ended(2),
      restart,
      ...change,
      fired("lost-work", "note", T0),
    ],
  ],
  [
    "her recurring prompt, due once before, and she writes on",
    (change) => [
      ...anaAtWork,
      schedules(true),
      ended(1),
      ...change,
      due(),
      send("more"),
      withdraw(2),
      restart,
      due(T0 + 2 * HOUR),
    ],
  ],
  [
    "set after the change, in her turn",
    (change) => [...anaAtWork, ...change, schedules(false), ended(1), restart, due()],
  ],
  [
    "set in the agent's own turn after her Stop",
    (change) => [
      ...anaAtWork,
      stop(),
      ended(1, { kind: "interrupted" } as never),
      ...change,
      signal({ kind: "turn-started", turn: T(2), origin: "self", providerTurnId: "own" }),
      schedules(false, T(2)),
      ended(2),
      restart,
      due(),
    ],
  ],
];
/** Bo's messages, taken back unsent, until the state forgets the oldest runs. */
const manyByBo = Array.from({ length: 20 }, (_, i): Steps => [
  byBo(send("Bo's")),
  byBo(withdraw(i + 2)),
]).flat();
const WAKES_BY = MODES_BY.filter(([name]) => name !== "Bo's message widens");
const WAKES_TABLE = WAKES_BY.map(([name]) => {
  const widened = ["Bo widens, then Ana chooses it too", "Bo widens, then Ana chooses the same"];
  const hers = ["Ana widens", "Ana widens, Bo narrows and widens"];
  const mode = [...widened, ...hers].includes(name) ? FULL : ASKS;
  return [name, ...ANA_WAKES.map(() => mode)];
});

// witness: apps/server/src/engine/domain/decide.signals.ts | live.trigger.kind !== "wake" → live.principal.kind === "person"
it("ED-SCHEDULE-REPLY: A scheduled prompt stays silent after session replacement when only a placeholder comes back", () => {
  for (const scheduled of [false, true]) {
    const before = [...anaAtWork, schedules(false), ended(1), restart];
    const next = admitted([...before, scheduled ? due() : send("Look again")]);
    const sending = [...next, opens(next, "s2")];
    expect(answer(sending)).toBe("sends on s2");
    const sessionId = play(sending).state.session!.id;
    const { events } = play([
      ...sending,
      sent(2),
      {
        _tag: "ProviderSignals",
        sessionId,
        signals: [
          {
            kind: "turn-ended",
            turn: T(2),
            outcome: { kind: "completed", reason: "no_reply" },
            source: "agent",
          },
        ],
      },
    ]);
    expect(events).toContainEqual(expect.objectContaining({ _tag: "RunEnded", runId: r(2) }));
    const notes = events.flatMap((event) =>
      event._tag === "ItemClosed" && event.body.kind === "note" ? [event.body.text] : [],
    );
    expect(notes).toEqual(scheduled ? [] : ["The agent finished without a reply."]);
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | return state.runs[fired.joins]; → return undefined;
it("ED-WAKEOWN: What a wake starts, a prompt the agent set itself or a note of lost work, runs at most with the access of the person it was set for; breaks: Ana asked to be asked before each command, Bo chooses full access, and the prompt her agent left itself runs with full access", () => {
  const rows = WAKES_BY.map(([name, change]) => [
    name,
    ...ANA_WAKES.map(([, wakes]) => runsIn(admitted(wakes(change)))),
  ]);
  print(["who changes the mode", ...ANA_WAKES.map(([name]) => name)], rows);
  expect(rows).toEqual(WAKES_TABLE);
  // Bo chose before the work began, and the note joins no run: her latest one's limit holds.
  const begunAfter: Steps = [
    ...anaAtWork,
    send("two"),
    byBo(wider),
    working,
    ended(1),
    prepared(2),
    sent(2),
    ended(2),
    restart,
    fired("lost-work", "note", T0),
  ];
  expect(runsIn(admitted(begunAfter))).toBe(ASKS);
});

// witness: apps/server/src/engine/domain/evolve.ts | : { modeAtMost: goesOnFrom.modeAtMost }), → : {}),
it("ED-MODEKEPT: Work a restart cut goes on in the mode it was asked in, though another person has since chosen a freer one; breaks: a restart hands Ana's work the full access Bo chose for his own", () => {
  const cut: Steps = [...anaWorks, atWork(), byBo(wider), restart];
  expect(runsIn([...cut, fired("restart-continuation", r(1), T0), prepared(2)])).toBe(ASKS);
  // One the agent had not read goes again as itself.
  const unread: Steps = [...anaWorks, byBo(wider), restart];
  expect(runsIn([...unread, settled(r(1), "run.prepare", { kind: "ok" }, 2)])).toBe(ASKS);
});

const idling: Steps = [...ran, fired("session-idle", "s1", T0 + 30 * 60_000)];
const CLOSING: ReadonlyArray<readonly [string, Steps]> = [
  ["idle close, a message waits", [...idling, send("two"), prepared(2)]],
  ["idle close, its message not admitted yet", [...idling, send("two")]],
  [
    "idle close, the mode then changed",
    [...idling, mode("approval-required"), send("two"), prepared(2)],
  ],
  ["tools close, a message waits", [...ran, toolsReplaced, send("two"), prepared(2)]],
  ["idle close, nothing waits", idling],
];
const closeSettles = (outcome: Extract<Command, { _tag: "EffectSettled" }>["outcome"]) =>
  settled("s1", "session.close", outcome);
const OUTCOMES = [
  ["kept, its work lives", closeSettles({ kind: "ok", value: { kept: true } })],
  ["closed", closeSettles({ kind: "ok" })],
  ["failed", closeSettles({ kind: "failed", reason: "no answer" })],
  ["timed out", closeSettles({ kind: "timed-out", after: 60_000 })],
] as const;

const CLOSING_TABLE = [
  [
    "idle close, a message waits",
    "sends on s1",
    "opens (full-access)",
    "opens (full-access)",
    "opens (full-access)",
  ],
  // Its admission settles next, and then it goes on.
  ["idle close, its message not admitted yet", "nothing", "nothing", "nothing", "nothing"],
  [
    "idle close, the mode then changed",
    "closes (settings)",
    "opens (approval-required)",
    "opens (approval-required)",
    "opens (approval-required)",
  ],
  [
    "tools close, a message waits",
    "sends on s1",
    "opens (full-access)",
    "opens (full-access)",
    "opens (full-access)",
  ],
  ["idle close, nothing waits", "nothing", "nothing", "nothing", "nothing"],
];

// witness: apps/server/src/engine/domain/decide.effects.ts | if (run?.state === "admitted") return dispatch(b, run, true); → if (run?.state === "queued") return dispatch(b, run, true);
it("ED-CLOSEKEPT: A message that waited on a close goes on as the close settles, into the session kept or a new one; breaks: a message that arrives as the session is about to close waits until the helper that kept it open is done", () => {
  const rows = CLOSING.map(([name, before]) => [
    name,
    ...OUTCOMES.map(([, outcome]) => answer([...before, outcome])),
  ]);
  print(["what closes", ...OUTCOMES.map(([name]) => name)], rows);
  expect(rows).toEqual(CLOSING_TABLE);
  const late = [...idling, send("two"), OUTCOMES[0][1], prepared(2)];
  expect(answer(late)).toBe("sends on s1");
});

// witness: apps/server/src/engine/domain/decide.restart.ts | .filter((effect) => endsWithServer(effect.kind)) → .filter(() => false)
it("ED-RESTARTLOST: A restart ends every call its server had in flight, also one nobody lists any more, so the next message opens a session; breaks: after two quick restarts a message waits for ever on a session no process is opening", () => {
  expect(answer([...opening, restart])).toBe("asks admission");
  const again = settled(r(1), "run.prepare", { kind: "ok" }, 2);
  expect(answer([...opening, restart, again])).toBe("opens (full-access)");
  expect(answer([...written, restart, send("two"), prepared(2)])).toBe("opens (full-access)");
});

// A session from a build that reported none of what it was opened with fits as it did.
// witness: apps/server/src/engine/domain/decide.effects.ts | if (opened.generation === undefined) return true; → if (opened.generation === undefined) return false;
it("ED-OPENOLD: An open settled by a build that did not say which rotation it served counts as serving it; breaks: the first session after an update closes as it opens", () => {
  const rotated = [send(), rotation(false), prepared(1), opened(1)];
  expect(play(rotated).effects.map(({ kind }) => kind)).toEqual(["provider.send"]);
});
