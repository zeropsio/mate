// @effect-diagnostics globalConsole:off -- the printed table is the unit's receipt in its output.
import { expect, it } from "vite-plus/test";
import {
  BootId,
  ConversationId,
  requestId,
  wakeId,
  type RunState,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command, ProviderSignal } from "./command.ts";
import { RUN_MOVES } from "./runTable.ts";
import {
  atWork,
  ended,
  opened,
  play,
  prepared,
  r,
  send,
  settled,
  signal,
  T,
  T0,
} from "../testing/scene.ts";

const ok = { kind: "ok" } as const;
const sent = (n: number) => settled(r(n), "provider.send", ok);
const ask = { kind: "approval", requestKind: "command", detail: "rm -rf build" } as const;
const turnEnd = (outcome: Extract<ProviderSignal, { kind: "turn-ended" }>["outcome"]) =>
  signal({ kind: "turn-ended", turn: T(2), outcome, source: "agent" });

type Step = Command | { readonly command: Command; readonly at: number };

/**
 * Every state run 2 can be in, entered the way a run reaches it: queued behind a running run 1,
 * the rest after run 1 ended on the session that stays open. Running, its agent has shown a step.
 */
const first: ReadonlyArray<Step> = [
  send(),
  prepared(1),
  opened(1, { steer: true }),
  sent(1),
  atWork(1),
];
const admitted: ReadonlyArray<Step> = [...first, ended(1), send("next")];
const runningTwo: ReadonlyArray<Step> = [...admitted, prepared(2), sent(2), atWork(2)];
const STATES: Record<RunState, ReadonlyArray<Step>> = {
  queued: [...first, send("next")],
  admitted,
  sending: [...admitted, prepared(2)],
  running: runningTwo,
  waiting: [
    ...runningTwo,
    signal({ kind: "request-opened", turn: T(2), key: "q2", ask, answerable: true }),
  ],
  ended: [...runningTwo, ended(2)],
};

/** Every command and signal that names run 2, its turn, its request or its session. */
const INPUTS: Readonly<Record<string, Step>> = {
  Send: send("more"),
  Stop: { _tag: "Stop", runId: r(2) },
  Steer: { _tag: "Steer", runId: r(2), text: "also this" },
  StartBriefAgain: { _tag: "StartBriefAgain", runId: r(2), take: 1 },
  ReleaseTaskTake: { _tag: "ReleaseTaskTake", taskId: "t1", runId: r(2) },
  Answer: { _tag: "Answer", requestId: requestId(r(2), 1), answer: "allow", summary: "Allowed" },
  Dismiss: { _tag: "Dismiss", requestId: requestId(r(2), 1) },
  Continue: { _tag: "Continue" },
  Archive: { _tag: "Archive" },
  CloseSession: { _tag: "CloseSession", reason: "signed-out" },
  Recovered: { _tag: "Recovered", bootId: BootId.make("boot-2"), cutEffects: [] },
  "watchdog fired": {
    command: { _tag: "WakeFired", wakeId: wakeId(ConversationId.make("mate"), "watchdog", r(2)) },
    at: T0 + 11 * 60_000,
  },
  "run.prepare ok": prepared(2),
  "run.prepare failed": prepared(2, { kind: "failed", reason: "refused", refused: true }),
  "provider.send ok": sent(2),
  "provider.send failed": settled(r(2), "provider.send", { kind: "failed", reason: "broken pipe" }),
  "turn-started": signal({
    kind: "turn-started",
    turn: T(2),
    origin: "engine",
    providerTurnId: "p2",
  }),
  "turn-started by the agent": signal({
    kind: "turn-started",
    turn: "own-1" as TurnHandle,
    origin: "self",
    providerTurnId: "p9",
  }),
  activity: signal({ kind: "activity", turn: T(2) }),
  "item-opened": signal({
    kind: "item-opened",
    turn: T(2),
    key: "i2",
    by: { kind: "mate" },
    body: { kind: "note", text: "working", streaming: true, answer: false },
  }),
  "request-opened": signal({
    kind: "request-opened",
    turn: T(2),
    key: "q3",
    ask,
    answerable: true,
  }),
  "request-closed": signal({ kind: "request-closed", key: "q2", state: "answered" }),
  "work-upserted": signal({
    kind: "work-upserted",
    work: "w2",
    origin: T(2),
    workKind: "helper",
    status: "running",
  }),
  "turn-ended completed": turnEnd({ kind: "completed" }),
  "turn-ended interrupted": turnEnd({ kind: "interrupted" }),
  "turn-ended failed": turnEnd({ kind: "failed", class: "provider", words: "it broke" }),
  "turn-ended usage-limited": turnEnd({ kind: "usage-limited", resetsAt: "unknown" }),
  "turn-ended cut": turnEnd({ kind: "cut", cause: "process-exit" }),
  "turn-ended undelivered": turnEnd({ kind: "undelivered", words: "never arrived" }),
  "turn-ended unknown": turnEnd({ kind: "unknown", words: "moved on" }),
  "usage-limit": signal({ kind: "usage-limit", turn: T(2), resetsAt: null }),
  "session-exited": signal({ kind: "session-exited", reason: "the process exited" }),
  "agent-caught-up": signal({ kind: "agent-caught-up" }),
};

/** Plays steps; a rule that moves a run along an edge the table does not declare reads as that move. */
const played = (steps: ReadonlyArray<Step>) => {
  try {
    return play(steps);
  } catch (error) {
    return `undeclared move: ${(error as Error).message}`;
  }
};

/** What run 2 reads after one input: refused, unchanged, or the state it moved to. */
const outcome = (from: RunState, input: Step): string => {
  const scene = played([...STATES[from], input]);
  if (typeof scene === "string") return scene;
  if (scene.decision._tag === "Reject") return `refused ${scene.decision.rejection.reason}`;
  const run = scene.state.runs[r(2)];
  if (run === undefined) return "gone";
  if (run.state === from) return "stays";
  return run.state === "ended" ? `ended ${run.end?.kind}` : run.state;
};

const RUN_STATES = ["queued", "admitted", "sending", "running", "waiting", "ended"] as const;

/** The run's table: each input's outcome in each state, in `RUN_STATES` order. */
const TABLE: ReadonlyArray<readonly [input: string, ...outcomes: ReadonlyArray<string>]> = [
  ["Send", "stays", "stays", "stays", "stays", "stays", "stays"],
  ["Stop", "ended stopped", "ended stopped", "stays", "stays", "stays", "refused run-ended"],
  [
    "Steer",
    "refused run-not-running",
    "refused run-not-running",
    "refused run-not-running",
    "stays",
    "stays",
    "refused run-not-running",
  ],
  ["StartBriefAgain", ...RUN_STATES.map(() => "refused nothing-to-continue")],
  ["ReleaseTaskTake", "ended stopped", "ended stopped", "stays", "stays", "stays", "stays"],
  [
    "Answer",
    "refused unknown-request",
    "refused unknown-request",
    "refused unknown-request",
    "refused unknown-request",
    "running",
    "refused unknown-request",
  ],
  [
    "Dismiss",
    "refused unknown-request",
    "refused unknown-request",
    "refused unknown-request",
    "refused unknown-request",
    "refused not-dismissible",
    "refused unknown-request",
  ],
  ["Continue", "stays", "stays", "stays", "stays", "stays", "stays"],
  [
    "Archive",
    "refused working",
    "refused working",
    "refused working",
    "refused working",
    "refused working",
    "stays",
  ],
  ["CloseSession", "stays", "stays", "stays", "stays", "stays", "stays"],
  [
    "Recovered",
    "admitted",
    "stays",
    "admitted",
    "ended cut-by-restart",
    "ended cut-by-restart",
    "stays",
  ],
  [
    "watchdog fired",
    "refused wake-not-armed",
    "refused wake-not-armed",
    "stays",
    "stays",
    "refused wake-not-armed",
    "refused wake-not-armed",
  ],
  [
    "run.prepare ok",
    "refused unknown-effect",
    "sending",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
  ],
  [
    "run.prepare failed",
    "refused unknown-effect",
    "ended failed",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
  ],
  [
    "provider.send ok",
    "refused unknown-effect",
    "refused unknown-effect",
    "running",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
  ],
  [
    "provider.send failed",
    "refused unknown-effect",
    "refused unknown-effect",
    "ended failed",
    "refused unknown-effect",
    "refused unknown-effect",
    "refused unknown-effect",
  ],
  ["turn-started", "stays", "stays", "running", "stays", "stays", "stays"],
  ["turn-started by the agent", "stays", "running", "stays", "stays", "stays", "stays"],
  ["activity", "stays", "stays", "running", "stays", "stays", "stays"],
  ["item-opened", "stays", "stays", "running", "stays", "stays", "stays"],
  ["request-opened", "stays", "stays", "waiting", "waiting", "stays", "stays"],
  ["request-closed", "stays", "stays", "stays", "stays", "running", "stays"],
  ["work-upserted", "stays", "stays", "stays", "stays", "stays", "stays"],
  [
    "turn-ended completed",
    "stays",
    "stays",
    "ended completed",
    "ended completed",
    "ended completed",
    "stays",
  ],
  [
    "turn-ended interrupted",
    "stays",
    "stays",
    "ended failed",
    "ended failed",
    "ended failed",
    "stays",
  ],
  ["turn-ended failed", "stays", "stays", "ended failed", "ended failed", "ended failed", "stays"],
  [
    "turn-ended usage-limited",
    "stays",
    "stays",
    "ended usage-limit",
    "ended usage-limit",
    "ended usage-limit",
    "stays",
  ],
  ["turn-ended cut", "stays", "stays", "ended crashed", "ended crashed", "ended crashed", "stays"],
  ["turn-ended undelivered", "stays", "stays", "admitted", "ended failed", "ended failed", "stays"],
  ["turn-ended unknown", "stays", "stays", "ended failed", "ended failed", "ended failed", "stays"],
  [
    "usage-limit",
    "stays",
    "stays",
    "ended usage-limit",
    "ended usage-limit",
    "ended usage-limit",
    "stays",
  ],
  ["session-exited", "admitted", "stays", "stays", "ended crashed", "ended crashed", "stays"],
  ["agent-caught-up", "stays", "stays", "stays", "stays", "stays", "stays"],
];

const printed = (rows: ReadonlyArray<ReadonlyArray<string>>): string => {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows
    .map((row) => row.map((cell, column) => cell.padEnd(widths[column]!)).join(" | "))
    .join("\n");
};

// witness: apps/server/src/engine/domain/runTable.ts | RunWaiting: { from: ["running"], to: "waiting" }, → RunWaiting: { from: ["sending"], to: "waiting" },
it("ED191: Every state of a run meets every command and signal that names the run, its turn, its request or its session as the run's table declares: refused, unchanged, or moved only along a move the table lists; breaks: a signal no sentence named for that state moves a run where no rule expects it, as a late turn's end reviving an ended run", () => {
  for (const state of RUN_STATES) {
    const entered = played(STATES[state]);
    expect(typeof entered === "string" ? entered : entered.state.runs[r(2)]?.state).toBe(state);
  }
  const declared = new Map(TABLE.map(([input, ...outcomes]) => [input, outcomes]));
  const undeclared: Array<string> = [];
  const rows = Object.entries(INPUTS).map(([input, step]) => {
    const cells = RUN_STATES.map((state, column) => {
      const seen = outcome(state, step);
      const expected = declared.get(input)?.[column];
      if (seen !== expected) {
        undeclared.push(`${input} in ${state}: declared ${expected ?? "nothing"}, decided ${seen}`);
      }
      return seen;
    });
    return [input, ...cells];
  });
  for (const input of declared.keys()) {
    if (INPUTS[input] === undefined) undeclared.push(`${input}: declared, never played`);
  }
  const moves = Object.entries(RUN_MOVES).map(
    ([move, { from, to }]) => `${move}: ${from.length === 0 ? "(born)" : from.join(", ")} -> ${to}`,
  );
  console.log(
    [
      "run 2 after one input, by the state it was in:",
      printed([["input", ...RUN_STATES], ...rows]),
      "moves:",
      ...moves,
      ...undeclared,
      `undeclared pairs: ${undeclared.length}`,
    ].join("\n"),
  );
  expect(undeclared).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.signals.ts | outcome.words ?? CUT_WORDS[outcome.cause] → outcome.words ?? outcome.cause
it("ED-CUTWORDS: A turn cut off with nothing said about why ends in a sentence a person reads; breaks: the chat of a Mate handed over in the middle of a turn shows the code word session-closed", () => {
  for (const cause of ["session-closed", "process-exit"] as const) {
    const scene = play([...STATES.running, turnEnd({ kind: "cut", cause })]);
    const end = scene.state.runs[r(2)]?.end;
    expect(end?.kind === "crashed" ? end.reason : end).toMatch(/^The agent's .* .*\.$/);
  }
});
