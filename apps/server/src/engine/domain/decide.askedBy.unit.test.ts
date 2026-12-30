import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import {
  BootId,
  RunQueued,
  itemId,
  requestId,
  type MateMessageItem,
  TurnHandle,
} from "@t3tools/contracts";
import type { Command } from "./command.ts";
import { fold } from "./evolve.ts";
import { initialState } from "./state.ts";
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
} from "../testing/scene.ts";

const decodeQueued = Schema.decodeUnknownSync(RunQueued);
const owner = { kind: "person", subject: "zerops-user:owner" } as const;
const other = { kind: "person", subject: "other" } as const;
const running = [
  { command: send(), by: owner },
  prepared(1),
  opened(1, { steer: true, selfTurns: true }),
  sent(1),
];
const restart: Command = { _tag: "Recovered", bootId: BootId.make("boot-2"), cutEffects: [] };
const resume = fired("restart-continuation", r(1), T0);
const asked = (scene: ReturnType<typeof play>, n: number) => scene.state.runs[r(n)]?.askedBy;
const steer: Command = { _tag: "Steer", runId: r(1), text: "Also check the logs" };
const turn = TurnHandle.make("background");
const self = (...wokenBy: string[]) =>
  signal({ kind: "turn-started", turn, origin: "self", providerTurnId: "bg", wokenBy });
const job = (n: number, status: "running" | "completed") =>
  signal({
    kind: "work-upserted",
    work: String(n),
    origin: T(n),
    workKind: "shell",
    status,
    title: "check",
    ...(status === "completed" ? { betweenTurns: true as const } : {}),
  });
const first = [...running, job(1, "running"), ended()];
const due = [...first, job(1, "completed")];
const schedule = signal({
  kind: "item-closed",
  turn: T(1),
  key: "cron",
  by: { kind: "mate" },
  body: {
    kind: "call",
    step: "tool",
    tool: { name: "CronCreate" },
    words: null,
    endedAt: T0,
    state: "done",
  },
  data: {
    toolName: "CronCreate",
    input: { cron: "0 * * * *", prompt: "Look again", recurring: false },
    result: { content: "Scheduled one-shot task job1 (hourly)" },
  },
});

// witness: apps/server/src/engine/domain/askedBy.ts | return recordedPersonId(principal.subject); → return principal.subject;
it("ED-ASKED-1: Each message records its own sender by Zerops user id", () => {
  const scene = play([
    { command: send(), by: other },
    { command: send(), by: owner },
  ]);
  expect([asked(scene, 1), asked(scene, 2)]).toEqual(["other", "owner"]);
  expect(scene.events).toContainEqual(
    expect.objectContaining({ _tag: "RunQueued", askedBy: "owner" }),
  );
});

// witness: apps/server/src/engine/domain/askedBy.ts | if (trigger.kind === "person") return person(cause.principal); → if (trigger.kind === "person") return cause.principal.kind === "mate" ? cause.principal.ownerUserId : person(cause.principal);
it("ED-ASKED-2: A task, a comment and a Mate's ask name no person as their asker", () => {
  const message = (kind: "notice" | "ask") => ({
    command: send(kind, {
      from: {
        kind: "mate",
        message: (kind === "notice"
          ? {
              id: kind,
              kind,
              about: {
                appId: "app",
                repo: "web",
                number: 5,
                branch: "b",
                head: "a".repeat(40),
                commentId: "c",
              },
            }
          : {
              id: kind,
              kind,
              from: { projectId: "p", projectName: "Notes", mateName: "Peer" },
            }) as MateMessageItem,
      },
    }),
    by: { kind: "mate", messageId: kind, ownerUserId: "owner" } as const,
  });
  const task = { kind: "task", taskId: "t" } as const;
  const scene = play([
    { command: send("task", { from: task }), by: task },
    message("notice"),
    message("ask"),
  ]);
  expect([1, 2, 3].map((n) => asked(scene, n))).toEqual([null, null, null]);
});

// witness: apps/server/src/engine/domain/askedBy.ts | wake.dueAt <= at → wake.dueAt === at
it("ED-ASKED-3: The agent's schedule belongs to nobody when the engine fires it or when a report is due with it", () => {
  const scheduled = [...running, schedule, job(1, "running"), ended()];
  const at = T0 + 3_600_000;
  const firedLater = play([
    ...running,
    schedule,
    ended(),
    restart,
    fired("agent-schedule", "job1", at),
  ]);
  expect(asked(firedLater, 2)).toBeNull();
  const fire = fired("agent-schedule", "job1", at);
  const wake = { command: self("1"), at };
  for (const order of [
    [wake, fire],
    [fire, wake],
  ]) {
    const together = play([...scheduled, job(1, "completed"), ...order]);
    expect(asked(together, 2)).toBeNull();
  }
});

// witness: apps/server/src/engine/domain/askedBy.ts | state.firedWake?.kind === "agent-schedule" → state.firedWake?.kind === "standup"
it("ED-ASKED-FIREDREPORT: A finished result still answers the ask that started its work after a schedule fires, and only the turn they share belongs to nobody; breaks: a private result goes as the answer to whoever asked last", () => {
  const at = T0 + 3_600_000;
  const scene = play([
    ...running,
    schedule,
    job(1, "running"),
    ended(),
    { command: send(), by: { kind: "mate", messageId: "m", ownerUserId: "owner" } },
    prepared(2),
    sent(2),
    ended(2),
    job(1, "completed"),
    fired("agent-schedule", "job1", at),
    { command: self("1"), at },
  ]);
  const { joins, principal, askedBy } = scene.state.runs[r(3)]!;
  expect({ joins, principal, askedBy }).toEqual({ joins: r(1), principal: owner, askedBy: null });
  expect(scene.state.firedWake).toBeNull();
});

// witness: apps/server/src/engine/domain/evolve.ts | trigger.cause === "agent-schedule" ? null : state.firedWake → trigger.cause === "agent-schedule" ? state.firedWake : state.firedWake
it("ED-ASKED-FIREDALONE: A schedule that ran in a turn of its own leaves the next finished work its asker; breaks: a person's background result is refused for a schedule long over", () => {
  const at = T0 + 3_600_000;
  const scene = play([...running, schedule, ended(), restart, fired("agent-schedule", "job1", at)]);
  expect(asked(scene, 2)).toBeNull();
  expect(scene.state.firedWake).toBeNull();
});

// witness: apps/server/src/engine/domain/askedBy.ts | if (!fromWork) return null; → if (fromWork) return null;
it("ED-ASKED-4: Finished work carries its asker only when it woke the agent", () => {
  expect(asked(play([...due, self("1")]), 2)).toBe("owner");
  expect(asked(play([...due, self()]), 2)).toBeNull();
});

// witness: apps/server/src/engine/domain/askedBy.ts | runs.every((id) → runs.some((id)
it("ED-ASKED-5: Reports of two askers give the agent's turn neither asker in either order", () => {
  const both = [
    ...first,
    { command: send(), by: other },
    prepared(2),
    sent(2),
    job(2, "running"),
    ended(2),
  ];
  for (const order of [
    [1, 2],
    [2, 1],
  ]) {
    const scene = play([
      ...both,
      ...order.map((n) => job(n, "completed")),
      self(...order.map(String)),
    ]);
    expect(asked(scene, 3)).toBeNull();
  }
});

// witness: apps/server/src/engine/domain/askedBy.ts | if (state.reportsDue[0] !== cause.joins) return null; → if (state.reportsDue[0] !== cause.joins) return joined;
it("ED-ASKED-6: A turn that joins only the latest run has no asker even after automatic compaction", () => {
  const { state } = play(running);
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
      self(),
    ],
    { ...state, session: { ...state.session!, driver: "claudeAgent" } },
  );
  expect([
    asked(play([...running, ended(), self()]), 2),
    asked(compacted, 2),
    asked(compacted, 3),
  ]).toEqual([null, "owner", null]);
});

// witness: apps/server/src/engine/domain/askedBy.ts | const joined = state.runs[cause.joins]?.askedBy ?? null; → const joined = person(cause.principal);
it("ED-ASKED-7: A restart and a usage resume keep the asker that the interrupted run still has", () => {
  const work = [...running, atWork()];
  const limit = signal({ kind: "usage-limit", resetsAt: T0 + 60000 });
  const lifted = fired("usage-resume", r(1), T0 + 60000);
  expect(asked(play([...work, restart, resume]), 2)).toBe("owner");
  expect(asked(play([...work, limit, lifted]), 2)).toBe("owner");
  expect(asked(play([...work, { command: steer, by: other }, limit, lifted]), 2)).toBeNull();
});

// witness: apps/server/src/engine/domain/evolve.ts | ? afterWords(run.askedBy, event.by.principal) → ? run.askedBy
it("ED-ASKED-8: A colleague's steer clears the asker through restart and steering back cannot restore it", () => {
  const mixed = [
    ...running,
    atWork(),
    { command: steer, by: other },
    signal({ kind: "message-taken", turn: TurnHandle.make(itemId(r(1), 3)) }),
    { command: steer, by: owner },
    signal({ kind: "message-taken", turn: TurnHandle.make(itemId(r(1), 4)) }),
  ];
  const scene = play([...mixed, restart, resume]);
  expect(scene.state.runs[r(2)]?.trigger).toMatchObject({ cause: "restart-continuation" });
  expect([asked(scene, 1), asked(scene, 2)]).toEqual([null, null]);
  expect(
    asked(
      play([{ command: send(), by: other }, ...running.slice(1), { command: steer, by: owner }]),
      1,
    ),
  ).toBeNull();
});

// witness: apps/server/src/engine/domain/evolve.ts | askedBy: afterWords(run.askedBy, event.by), → askedBy: run.askedBy,
it("ED-ASKED-9: Another person's answer or message into a sleeping turn clears its asker while the server's answer leaves it alone", () => {
  const question = (dismissible: boolean) =>
    signal({
      kind: "request-opened",
      turn: T(1),
      key: "q",
      ask: { kind: "question", questions: [{ id: "0", question: "Which?" }], dismissible },
    });
  const id = requestId(r(1), 1);
  const answer: Command = {
    _tag: "Answer",
    requestId: id,
    answer: { answers: { "0": "first" } },
    summary: "Answered",
  };
  const waiting = [...running, question(false)];
  const answered = play([...waiting, { command: answer, by: other }]);
  const automatic = play([...waiting, { command: answer, by: { kind: "engine" } }]);
  const asleep = play([
    ...running,
    question(true),
    { _tag: "Dismiss", requestId: id },
    { command: send(), by: other },
  ]);
  expect([asked(answered, 1), asked(automatic, 1), asked(asleep, 1)]).toEqual([
    null,
    "owner",
    null,
  ]);
});

// witness: apps/server/src/engine/domain/askedBy.ts | case "draft-merged": → case "draft-merge":
it("ED-ASKED-10: A merged Draft's wake has no asker even when it joins a person's run", () => {
  const scene = play([
    ...running,
    { _tag: "ArmWake", kind: "draft-merged", key: "12", joins: r(1), dueAt: T0 },
    fired("draft-merged", "12", T0),
  ]);
  expect(asked(scene, 2)).toBeNull();
});

// witness: apps/server/src/engine/domain/decide.runs.ts | first.askedBy === run.askedBy && → first.principal.kind === run.principal.kind &&
it("ED-ASKED-11: An older queued message decodes without an asker and stays separate from a new message by the same person", () => {
  const before = play(running).state;
  const old = play([{ command: send("first"), by: owner }], before);
  const events = old.events.map((event) => {
    if (event._tag !== "RunQueued") return event;
    const { askedBy: _, ...record } = event;
    return decodeQueued(record);
  });
  const scene = play([{ command: send("second"), by: owner }, ended()], fold(before, events));
  expect(asked(scene, 2)).toBeNull();
  expect(scene.state.activeRunId).toBe(r(2));
});

// witness: apps/server/src/engine/domain/evolve.ts | : filedRun?.askedBy; → : undefined;
it("ED-ASKED-12: A message that joins the agent's own turn keeps only an asker shared with the work that woke it", () => {
  for (const by of [owner, other]) {
    const waiting = [...due, { command: send(), by }];
    const expected = by === owner ? "owner" : null;
    expect(asked(play([...waiting, self("1")]), 2)).toBe(expected);
    const filed = play([
      ...waiting,
      prepared(2),
      self("1"),
      settled(r(2), "provider.send", { kind: "ok", value: { turn, providerTurnId: "bg" } }),
    ]);
    expect(asked(filed, 2)).toBe(expected);
  }
  const message = [...running, ended(), { command: send(), by: owner }];
  expect(asked(play([...message, self()]), 2)).toBeNull();
  const joined = play([
    ...message,
    prepared(2),
    self(),
    settled(r(2), "provider.send", { kind: "ok", value: { turn, providerTurnId: "bg" } }),
  ]);
  expect(asked(joined, 2)).toBeNull();
});

// witness: apps/server/src/engine/domain/askedBy.ts | return sharedAsker(state, cause.lostRuns ?? []); → return joined;
it("ED-ASKED-13: A lost work wake keeps an asker only when all lost jobs belong to that person", () => {
  for (const by of [owner, other]) {
    const scene = play([
      ...first,
      { command: send(), by },
      prepared(2),
      sent(2),
      job(2, "running"),
      ended(2),
      restart,
      fired("lost-work", "note", T0),
    ]);
    const replay = fold(initialState(scene.state.conversationId), scene.log);
    expect(replay.runs[r(3)]?.askedBy).toBe(by === owner ? "owner" : null);
  }
});

// witness: apps/server/src/engine/domain/askedBy.ts | if (cause.steered === cause.joins) return joined; → if (cause.steered !== cause.joins) return joined;
it("ED-ASKED-14: A turn that a steer opens keeps the asker of the steered run", () => {
  const handle = TurnHandle.make(itemId(r(1), 2));
  const scene = play([
    ...running,
    { command: steer, by: owner },
    ended(),
    signal({ kind: "turn-started", turn: handle, origin: "engine", providerTurnId: "next" }),
  ]);
  expect(asked(scene, 2)).toBe("owner");
});
