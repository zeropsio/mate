// @effect-diagnostics globalConsole:off -- the printed tables are the unit's receipt in its output.
import { expect, it } from "vite-plus/test";

import type { Command } from "./command.ts";
import { fold } from "./evolve.ts";
import {
  T,
  T0,
  atWork,
  ended,
  fired,
  play,
  prepared,
  r,
  send,
  settled,
  signal,
} from "../testing/scene.ts";

type Steps = Parameters<typeof play>[0];
type Row = ReadonlyArray<string>;

const print = (head: Row, rows: ReadonlyArray<Row>) => {
  const wide = head.map((_, i) => Math.max(...[head, ...rows].map((row) => row[i]!.length)));
  console.log(
    [head, ...rows].map((row) => row.map((c, i) => c.padEnd(wide[i]!)).join(" | ")).join("\n"),
  );
};

const effort = (value: string) => [{ id: "effort", value }];
const claude = {
  instanceId: "claude-ana",
  driver: "claudeAgent",
  model: "opus",
  options: effort("high"),
};
const codex = { instanceId: "codex", driver: "codex", model: "gpt", resumes: false } as const;
const ran = (profile: object): Steps => [
  { _tag: "AssignAgent", agent: { ...claude, profile } } as Command,
  { _tag: "SetRuntimeMode", runtimeMode: "full-access" },
  send("go"),
  prepared(1),
  settled(r(1), "session.open", {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claudeAgent",
      model: "opus",
      nativeRef: "native-1",
      capabilities: { steer: false, inSessionOptions: ["effort"] },
      requestedModel: "opus",
      instanceId: "claude-ana",
      options: effort("high"),
      runtimeMode: "full-access",
    },
  }),
  settled(r(1), "provider.send", { kind: "ok" }),
];
const work = (status: "running" | "idle" | "completed"): Command =>
  signal({
    kind: "work-upserted",
    work: "w1",
    origin: T(1),
    workKind: "helper",
    status,
    title: "Explore",
  });
const MATE = { kind: "mate" };
const ana = { kind: "person", subject: "ana" } as const;
const left = (...statuses: ReadonlyArray<Parameters<typeof work>[0]>): Steps => [
  ...ran(MATE),
  ...statuses.map(work),
  ended(1),
];

const WORK: ReadonlyArray<readonly [string, Steps]> = [
  ["it works on", left("running")],
  ["it rests", left("running", "idle")],
  ["it is done", left("running", "completed")],
];

const switched = (model: string, options = effort("high")): Command => ({
  _tag: "SwitchModel",
  model,
  options,
});
const ASKED: ReadonlyArray<readonly [string, Command]> = [
  ["stricter mode", { _tag: "SetRuntimeMode", runtimeMode: "approval-required" }],
  ["option only a new session takes", switched("opus", [{ id: "fastMode", value: "on" }])],
  ["option it takes per turn", switched("opus", effort("low"))],
  ["other model", switched("sonnet")],
  ["other agent", { _tag: "ChooseAgent", ...codex }],
  ["message to another agent", send("next", { settings: { on: codex } })],
  ["message", send("next")],
  ["archive", { _tag: "Archive" }],
];

/** Whether the change is taken, and what the next message then does to the session. */
const answer = (before: Steps, asked: Command): string => {
  const { decision, state } = play([...before, asked]);
  if (decision._tag === "Reject") return `refused (${decision.rejection.reason})`;
  if (state.archived) return "archived";
  const sends = asked._tag === "Send" ? [asked] : [asked, send("next")];
  const { effects } = play([...before, ...sends, prepared(2)]);
  const said = effects.map(({ kind, payload }) =>
    kind === "session.close"
      ? `closes (${String((payload as { readonly reason: unknown }).reason)})`
      : kind === "provider.send"
        ? "sends on s1"
        : kind,
  );
  return `taken, ${said.join(", ")}`;
};

const WORK_TABLE = [
  [
    "stricter mode",
    "refused (background-work)",
    "taken, closes (settings)",
    "taken, closes (settings)",
  ],
  [
    "option only a new session takes",
    "refused (background-work)",
    "taken, closes (settings)",
    "taken, closes (settings)",
  ],
  ["option it takes per turn", "taken, sends on s1", "taken, sends on s1", "taken, sends on s1"],
  ["other model", "refused (background-work)", "taken, closes (model)", "taken, closes (model)"],
  ["other agent", "refused (background-work)", "taken, closes (model)", "taken, closes (model)"],
  [
    "message to another agent",
    "refused (background-work)",
    "taken, closes (model)",
    "taken, closes (model)",
  ],
  ["message", "taken, sends on s1", "taken, sends on s1", "taken, sends on s1"],
  ["archive", "refused (working)", "archived", "archived"],
];

// witness: apps/server/src/engine/domain/decide.sessions.ts | (lacks === "model" && !crewCarriesOn(state)) → (lacks === "model" && crewCarriesOn(state))
it("ED-WORKKEPT: Whatever a person changes on a conversation whose helper still works, the helper goes on: a change that needs a new session, another model or agent included, and an archive are refused until it ends; breaks: someone who picks another model or archives the chat kills a helper mid-work without a word", () => {
  const rows = ASKED.map(([name, asked]) => [
    name,
    ...WORK.map(([, before]) => answer(before, asked)),
  ]);
  print(["the helper", ...WORK.map(([name]) => name)], rows);
  expect(rows).toEqual(WORK_TABLE);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | if (endsLiveWork(b.state, lacks)) return; → if (lacks === "settings" && endsLiveWork(b.state, lacks)) return;
it("ED-WORKWAITS: A message held for live background work goes once the work ends or rests, or once its person picks the first agent back; breaks: it waits for a session nothing will open", () => {
  const waits = [
    ...ran(MATE),
    send("next"),
    { _tag: "ChooseAgent", ...codex } as Command,
    work("running"),
    ended(1),
    prepared(2),
  ];
  expect(play(waits).effects).toEqual([]);
  expect(play([...waits, work("completed")]).effects).toMatchObject([
    { kind: "session.close", payload: { reason: "model" } },
  ]);
  expect(play([...waits, work("idle")]).effects).toMatchObject([
    { kind: "session.close", payload: { reason: "model" } },
  ]);
  const back = play([...waits, { _tag: "ChooseAgent", ...claude, resumes: true } as Command]);
  expect(back.effects.map(({ kind }) => kind)).toEqual(["run.prepare"]);
});

// witness: apps/server/src/engine/domain/decide.ts | !crewCarriesOn(b.state) && → crewCarriesOn(b.state) &&
it("ED-CREWREPLACES: A crew gives its crewmate another agent and archives it whatever background work it left; breaks: a crew's change of a crewmate waits for a server the crewmate left running", () => {
  const crew = { kind: "engine" } as const;
  const crewmate = { kind: "crewmate", id: "max", name: "Max" };
  const before = [...ran(crewmate), work("running"), ended(1)];
  const other = { ...codex, profile: crewmate };
  const assign = { command: { _tag: "AssignAgent", agent: other } as unknown as Command, by: crew };
  const next = play([...before, assign, { command: send("next"), by: ana }, prepared(2)]);
  expect(next.effects).toMatchObject([{ kind: "session.close", payload: { reason: "model" } }]);
  // A person's press that removes the crewmate archives as that person.
  for (const by of [crew, ana])
    expect(play([...before, { command: { _tag: "Archive" }, by }]).state.archived).toBe(true);
});

const MINUTE = 60_000;
const reset = T0 + 60 * MINUTE;
const limited = (resetsAt: number | null, asked = send("still there?")): Steps => [
  ...left(),
  asked,
  prepared(2),
  settled(r(2), "provider.send", { kind: "ok" }),
  signal({ kind: "usage-limit", turn: T(2), resetsAt }),
];
const LIMITS: ReadonlyArray<readonly [string, Steps, ReturnType<typeof fired>]> = [
  ["reset known", limited(reset), fired("usage-resume", r(2), reset)],
  ["reset unknown", limited(null), fired("usage-probe", r(2), T0 + 15 * MINUTE)],
];
const archive: Command = { _tag: "Archive" };
const unarchive = (at: number) => ({ command: { _tag: "Unarchive" } as Command, at });
const LATER = reset + 24 * 60 * MINUTE;

/** What the conversation does by itself in the end: the run it goes on with, or none. */
const goesOn = (steps: Steps, from?: Parameters<typeof play>[1]): string => {
  const { state } = play(steps, from);
  const run = state.activeRunId === null ? undefined : state.runs[state.activeRunId];
  if (run === undefined) return state.pausedUntil === null ? "rests" : "waits for the reset";
  return run.trigger.kind === "wake" ? "resumes the cut work" : "takes the waiting message";
};

const ARCHIVED: ReadonlyArray<
  readonly [string, (cut: Steps, reached: ReturnType<typeof fired>) => Steps]
> = [
  ["never archived, reset reached", (cut, reached) => [...cut, reached]],
  ["archived, reset reached", (cut, reached) => [...cut, archive, reached]],
  [
    "archived, reset reached, taken back",
    (cut, reached) => [...cut, archive, reached, unarchive(LATER)],
  ],
  ["archived and taken back before it", (cut) => [...cut, archive, unarchive(T0 + MINUTE)]],
  [
    "archived and taken back before it, reset reached",
    (cut, reached) => [...cut, archive, unarchive(T0 + MINUTE), reached],
  ],
  [
    "stopped, archived, reset reached, taken back",
    (cut, reached) => [...cut, { _tag: "Stop", runId: r(2) }, archive, reached, unarchive(LATER)],
  ],
];
const ARCHIVED_TABLE = [
  ["never archived, reset reached", "resumes the cut work", "resumes the cut work"],
  ["archived, reset reached", "rests", "rests"],
  ["archived, reset reached, taken back", "resumes the cut work", "resumes the cut work"],
  ["archived and taken back before it", "waits for the reset", "waits for the reset"],
  [
    "archived and taken back before it, reset reached",
    "resumes the cut work",
    "resumes the cut work",
  ],
  ["stopped, archived, reset reached, taken back", "rests", "rests"],
];

// witness: apps/server/src/engine/domain/decide.wakes.ts | } else if (b.state.archived && resumesUnarchived(b.state, wake)) { → } else if (!b.state.archived && resumesUnarchived(b.state, wake)) {
it("ED-ARCHIVEKEEPSRESUME: Work a usage limit cut goes on once its chat is taken back from the archive, also when the limit's reset passed meanwhile; breaks: a chat archived over a limit and taken back rests for ever with its last message unanswered", () => {
  const rows = ARCHIVED.map(([name, steps]) => [
    name,
    ...LIMITS.map(([, cut, reached]) => goesOn(steps(cut, reached))),
  ]);
  print(["what happened to the chat", ...LIMITS.map(([name]) => name)], rows);
  expect(rows).toEqual(ARCHIVED_TABLE);
});

const restarted: Command = { _tag: "Recovered", bootId: "boot-2" as never, cutEffects: [] };
const CUT: ReadonlyArray<readonly [string, Steps, ReturnType<typeof fired>]> = [
  ...LIMITS,
  [
    "cut by a restart",
    [...limited(null).slice(0, -1), atWork(2), restarted],
    fired("restart-continuation", r(2), T0),
  ],
];
const byEngine = (command: Command) => ({ command, by: { kind: "engine" } as const });
const release = byEngine({ _tag: "ReleaseTaskTake", taskId: "task-7", runId: r(2) });
const stopped: Command = { _tag: "Stop", runId: r(2) };
const wrote = send("the next thing");

const ENDED_BY: typeof ARCHIVED = [
  ["nobody", (cut, reached) => [...cut, reached]],
  ["put back", (cut, reached) => [...cut, release, reached]],
  [
    "put back in the archive, then reached",
    (cut, reached) => [...cut, archive, release, reached, unarchive(LATER)],
  ],
  [
    "reached in the archive, then put back",
    (cut, reached) => [...cut, archive, reached, release, unarchive(LATER)],
  ],
  [
    "a message waits, reached in the archive, then put back",
    (cut, reached) => [...cut, wrote, archive, reached, release, unarchive(LATER)],
  ],
  ["stopped", (cut, reached) => [...cut, stopped, reached]],
  [
    "stopped in the archive, then reached",
    (cut, reached) => [...cut, archive, stopped, reached, unarchive(LATER)],
  ],
  [
    "reached in the archive, then stopped",
    (cut, reached) => [...cut, archive, reached, stopped, unarchive(LATER)],
  ],
];
const [RESUMES, RESTS, NEXT] = ["resumes the cut work", "rests", "takes the waiting message"];
const ENDED_TABLE = [
  ["nobody", RESUMES, RESUMES, RESUMES],
  ["put back", RESTS, RESTS, RESTS],
  ["put back in the archive, then reached", RESTS, RESTS, RESTS],
  ["reached in the archive, then put back", RESTS, RESTS, RESTS],
  ["a message waits, reached in the archive, then put back", NEXT, NEXT, NEXT],
  ["stopped", RESTS, RESTS, RESTS],
  ["stopped in the archive, then reached", RESTS, RESTS, RESTS],
  ["reached in the archive, then stopped", RESTS, RESTS, RESTS],
];

// witness: apps/server/src/engine/domain/decide.queue.ts | (isUsageWake(wake.kind) && resumesUnarchived(state, wake)) || continuesCut(state, wake); → (isUsageWake(wake.kind) && usageWakeResumes(state, wake)) || continuesCut(state, wake);
it("ED-STOPPEDSTAYS: Cut work a person stopped or put back on the Board never goes on by itself, also when they did it while its chat was archived; breaks: a task put back on the Board starts again days later, once its archived chat is taken back", () => {
  const rows = ENDED_BY.map(([name, steps]) => [
    name,
    ...CUT.map(([, cut, reached]) => goesOn(steps(cut, reached))),
  ]);
  print(["who ended it", ...CUT.map(([name]) => name)], rows);
  expect(rows).toEqual(ENDED_TABLE);
});

const taken = send("brief", { from: { kind: "task", taskId: "task-7" } });
/** A release the version before left on work an archived chat holds: the task's take alone says it. */
const releasedBefore = (cut: Steps) => {
  const { events } = play([...cut, archive, release]);
  const { state } = play([...cut, archive]);
  return fold(
    state,
    events.filter(({ _tag }) => _tag === "TaskTakeReleased"),
  );
};

// witness: apps/server/src/engine/domain/decide.queue.ts | take.taskId === from.taskId && take.state === "released" → false
it("ED-STOPPEDBEFORE: A task put back on the Board while its archived chat waited over a limit rests also where the version before recorded only that it was put back, and HQ's repeated word changes nothing; breaks: the release brings to life work people took back before it", () => {
  const rows = LIMITS.map(([name, , reached], known) => {
    const before = releasedBefore(limited(known === 0 ? reset : null, taken));
    return [
      name,
      goesOn([reached, unarchive(LATER)], before),
      goesOn([release, reached, unarchive(LATER)], before),
    ];
  });
  expect(rows).toEqual(LIMITS.map(([name]) => [name, RESTS, RESTS]));
});

/** Minutes until the engine tries a limit of unknown reset that the last run of these steps meets. */
const nextTry = (steps: Steps): number => {
  const before = play(steps).state;
  const run = before.activeRunId!;
  const met = play([
    ...steps,
    settled(run, "run.prepare", { kind: "ok" }),
    settled(run, "session.open", { kind: "ok", value: { sessionId: "s2", nativeRef: "n" } }),
    settled(run, "provider.send", { kind: "ok" }),
    signal({ kind: "usage-limit", turn: run as string as ReturnType<typeof T>, resetsAt: null }),
  ]);
  const armed = met.events.find(
    (event) => event._tag === "WakeArmed" && event.kind === "usage-probe",
  );
  return armed?._tag === "WakeArmed" ? (armed.dueAt - armed.at) / MINUTE : Number.NaN;
};

// witness: apps/server/src/engine/domain/evolve.ts | event.kind === "usage-probe" && event.dueAt !== HELD_FOR_SEND → event.kind === "usage-probe"
it("ED-PROBEHELD: The time a limit's try waited in the archive counts for nothing: the next limit is tried as soon as without the archive; breaks: a chat taken back from the archive waits an hour for a limit that lifts in minutes", () => {
  const rows = LIMITS.map(([name, cut, reached]) => [
    name,
    nextTry([...cut, reached]),
    nextTry([...cut, archive, reached, unarchive(LATER)]),
  ]);
  expect(rows).toEqual([
    ["reset known", 15, 15],
    ["reset unknown", 30, 30],
  ]);
});
