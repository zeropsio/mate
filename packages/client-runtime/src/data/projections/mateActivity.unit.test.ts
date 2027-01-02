import { expect, it } from "vite-plus/test";
import {
  ConversationId,
  EnvironmentId,
  RunId,
  ThreadId,
  TurnId,
  type ConversationRow,
  type ConversationStands,
  type MateAttention,
  type OrchestrationThreadShell,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { readHqMateSummary, type HqWait } from "@t3tools/shared/hqStream";

import {
  mateFaceOf,
  rowAgentActivity,
  threadAgentActivity,
  type AgentActivityThread,
} from "./mate/agentActivity.ts";
import { mateStands } from "./mate/mateStands.ts";
import {
  mateConversation,
  projectMateActivity,
  type MateActivityInput,
} from "./mate/mateActivity.ts";
import { conversationsAtWork, overlayEngineRow } from "./mateEngine.ts";
import { projectMateLimit } from "./mateLimit.ts";

const environmentId = EnvironmentId.make("environment");
const threadId = ThreadId.make("conversation");
const startedAt = "2026-12-01T10:00:00.000Z";
const since = Date.parse(startedAt);
const attention: MateAttention = {
  source: { environmentId, epoch: 1, incarnation: "mate-start", revision: 42 },
  mainThreadId: threadId,
  lastThreadId: threadId,
  working: 1,
  waiting: 0,
  results: [],
  questions: [],
  truncated: false,
};
const chat = {
  id: threadId,
  title: "Project setup",
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  hasActionableProposedPlan: false,
  interactionMode: "default",
  backgroundLiveness: null,
  latestUserMessageAt: startedAt,
  updatedAt: startedAt,
  session: null,
  latestTurn: {
    turnId: TurnId.make("run"),
    state: "running",
    requestedAt: startedAt,
    startedAt,
    completedAt: null,
  },
} as const;
const shell: AgentActivityThread = {
  ...chat,
  environmentId,
  latestUserMessagePreview: { text: "Update the navigation" },
};
const engineRow: ConversationRow = {
  conversationId: ConversationId.make(threadId),
  agent: null,
  revision: { environmentId, epoch: 1, seq: 301 },
  state: { kind: "working", since, waitsOnHelpers: false },
  activeRunId: RunId.make("run"),
  latestRun: null,
  subject: "Fix the build",
  snippet: null,
  at: since,
  askedAt: since,
};
const overview = {
  presence: { online: true, since: startedAt, overview: "live" },
  mainConversation: threadId,
} satisfies MateLiveView;
const relayed = { ...overview, conversations: [engineRow] };
const input: MateActivityInput = {
  attention: { attention, live: true, unseen: 0 },
  shell,
  followed: true,
  overview: relayed,
  visitedAt: undefined,
  nowMs: since,
  liveStepWords: (step) => ({ words: step.kind }),
};

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | const shell = input.followed || engineRow === undefined ? input.shell : null; → const shell = engineRow === undefined ? input.shell : null;
it("PJ201: A Mate reads the named conversation's words from its followed shell, then from its engine row, and from the shell its page left only where HQ holds no row of it; breaks: a Mate's menu row says an ask older than the one its person just sent", () => {
  const subjects = [
    projectMateActivity(input)?.subject,
    projectMateActivity({ ...input, followed: false })?.subject,
    projectMateActivity({ ...input, followed: false, overview })?.subject,
  ];
  expect(subjects).toEqual(["Update the navigation", "Fix the build", "Update the navigation"]);
});

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts |     ...agentActivityLiveStep(row, kind, liveStepWords), →
it("PJ-ROWSTEP: A Mate's own conversation nobody follows reads as on the step its row names while its run is on, and keeps its dots where the row names none; breaks: the menu says only Working for a Mate whose report says what it does", () => {
  const step = (row: Partial<ConversationRow>) =>
    projectMateActivity({
      ...input,
      followed: false,
      overview: { ...overview, conversations: [{ ...engineRow, ...row }] },
    })?.liveStep;
  const liveStep = { kind: "thinking", since: startedAt } as const;
  expect([step({ liveStep }), step({}), step({ liveStep, state: { kind: "idle" } })]).toEqual([
    { words: "thinking" },
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | attention.working > 0 ? activityKind → attention.working > 0 || underWay(read.kind) ? activityKind
it("PJ202: When newer attention says a Mate has stopped, a running shell, engine row or overview from before that revision cannot keep its face working.", () => {
  const cooled = {
    ...input,
    attention: {
      ...input.attention,
      attention: { ...attention, working: 0, source: { ...attention.source, revision: 43 } },
    },
  };
  const sources: ReadonlyArray<MateActivityInput> = [
    cooled,
    { ...cooled, followed: false },
    { ...cooled, followed: false, overview },
    { ...cooled, followed: false, overview: null },
  ];
  for (const source of sources) {
    expect(projectMateActivity(source)).toMatchObject({ kind: "idle", face: "idle" });
  }
  expect(projectMateActivity(input)).toMatchObject({ kind: "working", face: "working" });
});

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | reviewWaits && face !== "working" ? "needs" : face → reviewWaits ? "needs" : face
it("PJ203: A working Mate keeps its working face while its change waits for the reader's review.", () => {
  const activity = projectMateActivity(input);
  expect(mateFaceOf({ connected: true, activity, reviewWaits: true, mine: true })).toBe("working");
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | unseen, → unseen: question?.kind === "failed" ? null : unseen,
it("PJ-FAILED-SEEN: Reading a failure on another device clears the unread dot and keeps the failure visible; breaks: the dot stays blue until both devices open the chat", () => {
  const completedAt = "2026-12-01T10:01:00.000Z";
  const { turnId } = chat.latestTurn;
  const failure: MateAttention = {
    ...attention,
    working: 0,
    waiting: 1,
    questions: [{ threadId, turnId, kind: "failed" }],
    results: [{ threadId, turnId, completedAt }],
  };
  const read = (unseen: number) =>
    projectMateActivity({
      ...input,
      visitedAt: startedAt,
      nowMs: Date.parse(completedAt),
      shell: {
        ...shell,
        updatedAt: completedAt,
        latestTurn: { ...chat.latestTurn, state: "error", completedAt },
      },
      attention: { attention: failure, live: true, unseen },
    });
  expect(read(1)).toMatchObject({ kind: "failed", unread: true });
  expect(read(0)).toMatchObject({ kind: "failed", unread: false });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | interruption: rowInterruption(row), → interruption: null,
it("PJ247: A Mate whose run a restart cut and left waiting for its person reads that restart and its error line alike from the engine row HQ relays and from the shell its socket follows; breaks: its card says its work stopped with no reason reported while HQ holds the restart (2026-12-08)", () => {
  const errorLine = "The Mate restarted. The run was cut and not continued.";
  const restart = { cause: "restarted", at: "2026-11-16T22:16:57.620Z" } as const;
  const cut: ConversationRow = {
    ...engineRow,
    state: { kind: "failed", errorLine },
    activeRunId: null,
    runStatus: "ready",
    latestRun: {
      id: RunId.make("conversation/r/2"),
      end: {
        kind: "cut-by-restart",
        continuedBy: null,
        restart,
        notContinued: "its question waits for your answer",
      },
      endedAt: since,
      turnState: "interrupted",
    },
    subject: null,
  };
  const v1 = { ...chat, latestTurn: null } as unknown as OrchestrationThreadShell;
  const stopped: MateActivityInput = {
    ...input,
    attention: {
      ...input.attention,
      attention: {
        ...attention,
        working: 0,
        waiting: 1,
        questions: [{ threadId, kind: "failed", turnId: TurnId.make("conversation/r/2") }],
      },
    },
    overview: { ...overview, conversations: [cut] },
    shell: { ...overlayEngineRow(v1, cut), environmentId },
  };
  const reads = [stopped, { ...stopped, followed: false }].map((each) => {
    const activity = projectMateActivity(each);
    return {
      kind: activity?.kind,
      errorLine: activity?.errorLine,
      restart: activity?.interruption?.restart,
    };
  });
  expect(reads).toEqual([
    { kind: "failed", errorLine, restart },
    { kind: "failed", errorLine, restart },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     ...(row.liveStep === undefined ? {} : { liveStep: row.liveStep }), →     ...(row.liveStep === undefined ? {} : {}),
it("PJ-CREWSTEP: A crewmate's conversation reads as on the step its engine row names while its run is on; breaks: the row of a crew's card that should say what a crewmate does says only that it works", () => {
  const row: ConversationRow = {
    ...engineRow,
    runStatus: "running",
    latestRun: { id: RunId.make("run"), end: null, endedAt: null, turnState: "running" },
    liveStep: { kind: "thinking", since: startedAt },
  };
  const thread = overlayEngineRow(chat as unknown as OrchestrationThreadShell, row);
  const activity = threadAgentActivity({ ...thread, environmentId }, undefined, {
    nowMs: since,
    liveStepWords: (step) => ({ words: step.kind }),
  });
  expect([activity.kind, activity.liveStep]).toEqual(["working", { words: "thinking" }]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |   if (turn.turnId === held.latestRunId) return ended(turn) > ended(held.latestTurn); →   if (turn.turnId === held.latestRunId) return false;
it("PJ-HELPERS-ROW-FIRST: A followed conversation whose engine row says its run ended and its helpers work on reads as waiting on them while its own records still say the run is on; breaks: between the row and the records the menu row read the Mate's reply again, its clock restarted (Lux 12-12, event order: row before records)", () => {
  const onItsOwn: ConversationRow = {
    ...engineRow,
    state: {
      kind: "working",
      since,
      waitsOnHelpers: true,
      work: { items: [{ title: "Wait 90 seconds", of: "helper", since }], count: 1 },
    },
    activeRunId: null,
    runStatus: "ready",
    latestRun: {
      id: RunId.make("run"),
      end: { kind: "completed" },
      endedAt: since,
      turnState: "completed",
    },
  };
  const recordsBehind = {
    latestTurn: { ...chat.latestTurn, assistantMessageId: null },
    latestRunId: "run",
    status: "running" as const,
    activeTurnId: "run",
    sessionAt: startedAt,
  };
  const v1 = chat as unknown as OrchestrationThreadShell;
  const overlaid = overlayEngineRow(v1, onItsOwn, recordsBehind);
  const activity = projectMateActivity({
    ...input,
    overview: { ...overview, conversations: [onItsOwn] },
    shell: {
      ...overlaid,
      environmentId,
      latestUserMessagePreview: { text: "Update the navigation" },
    },
  });
  expect([overlaid.latestTurn?.state, overlaid.session?.status, activity?.waitsOnHelpers]).toEqual([
    "completed",
    "ready",
    true,
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |   return ordinal(turn.turnId) > ordinal(held.latestRunId); →   return false;
it("PJ-WAKE-RUN-ROW-FIRST: A followed conversation whose engine row names the wake run on while its own records still hold the run before it ended reads that run on, its clock with it; breaks: between the helper's end and the records catching up the menu row read idle with the old reply (Lux 12-12, r/49 ended, r/50 on)", () => {
  const wakeRun: ConversationRow = {
    ...engineRow,
    state: { kind: "working", since, waitsOnHelpers: false },
    activeRunId: RunId.make("conversation/r/50"),
    runStatus: "running",
    latestRun: {
      id: RunId.make("conversation/r/50"),
      end: null,
      endedAt: null,
      turnState: "running",
    },
  };
  const lastEnded = {
    latestTurn: {
      ...chat.latestTurn,
      turnId: TurnId.make("conversation/r/49"),
      state: "completed" as const,
      completedAt: startedAt,
      assistantMessageId: null,
    },
    latestRunId: "conversation/r/49",
    status: "ready" as const,
    activeTurnId: null,
    sessionAt: startedAt,
  };
  const overlaid = overlayEngineRow(
    chat as unknown as OrchestrationThreadShell,
    wakeRun,
    lastEnded,
  );
  expect([
    overlaid.latestTurn?.turnId,
    overlaid.latestTurn?.state,
    overlaid.session?.status,
    overlaid.session?.activeTurnId,
  ]).toEqual(["conversation/r/50", "running", "running", "conversation/r/50"]);
  // The records caught up and moved on: they are the newer now, and decide.
  const recordsAhead = overlayEngineRow(chat as unknown as OrchestrationThreadShell, wakeRun, {
    ...lastEnded,
    latestTurn: { ...lastEnded.latestTurn, turnId: TurnId.make("conversation/r/51") },
    latestRunId: "conversation/r/51",
  });
  expect(recordsAhead.latestTurn?.turnId).toBe("conversation/r/51");
});

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | const turn = row.activeRunId ?? row.latestRun?.id; → const turn = row.latestRun?.id;
it("PJ-ROW-STOP-TURN: A conversation read from its engine row alone names the run at work as its turn, never one that waits behind it, so the Stop on its menu row speaks for the turn its person saw; breaks: a Stop pressed in the sidebar while a message waits, or while another device starts the next turn, ends the wrong turn or none", () => {
  const working: ConversationRow = {
    ...engineRow,
    activeRunId: RunId.make("conversation/r/7"),
    latestRun: {
      id: RunId.make("conversation/r/7"),
      end: null,
      endedAt: null,
      turnState: "running",
    },
  };
  const behind: ConversationRow = {
    ...working,
    latestRun: { ...working.latestRun!, id: RunId.make("conversation/r/8") },
  };
  const over: ConversationRow = { ...working, activeRunId: null, state: { kind: "idle" } };
  const none: ConversationRow = { ...engineRow, activeRunId: null };
  expect(
    [working, behind, over, none].map(
      (row) => rowAgentActivity(row, environmentId, undefined, input).turnId,
    ),
  ).toEqual(["conversation/r/7", "conversation/r/7", "conversation/r/7", undefined]);
});

// witness: packages/shared/src/hqMates.ts | agent: Schema.NullOr(Schema.Struct({ driver: ConversationAgent.fields.driver })), → agent: Schema.NullOr(ConversationAgent),
it("PJ-NAVROWSLIM: A Mate's conversation row navigation carries slim (no revision, run status, leases or mode, its agent only by its driver) reads as the whole row HQ sent before it, and its menu row works and names its coding agent alike; breaks: from HQ's wire 11 every engine Mate's rows go unread and its menu row falls back to its shell", () => {
  const { revision: _revision, ...rest } = engineRow;
  const slim = { ...rest, agent: { driver: "codex" } };
  const whole = {
    ...engineRow,
    agent: { instanceId: "a", driver: "codex", model: null, profile: "default" },
    runtimeMode: "full-access",
    leases: [],
  };
  const summary = (row: unknown) =>
    readHqMateSummary({
      presence: overview.presence,
      healthState: "live",
      attentionState: "live",
      conversations: [row],
    });
  for (const sent of [slim, whole]) {
    const read = summary(sent);
    expect(read?.unread).not.toContain("conversations");
    const [row] = read?.sections.conversations ?? [];
    expect(row?.agent).toEqual({ driver: "codex" });
    expect(
      row === undefined
        ? undefined
        : rowAgentActivity(row, environmentId, undefined, {
            nowMs: since,
            liveStepWords: () => ({ words: "" }),
          }).kind,
    ).toBe("working");
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | ...(asksPerson(kind) && asked !== undefined → ...(kind === "input" && asked !== undefined
it("PJ-ASK-WORDS: What a Mate asks, a question or an approval, reads the same from the engine row HQ relays and from the shell the page follows; breaks: pressing Answer turns the row's question into the Mate's last message, and an approval says only that the Mate asks", () => {
  const read = (on: "question" | "approval" | "origin", words: string) => {
    const waits: ConversationRow = {
      ...engineRow,
      state: { kind: "waiting", on, words },
      snippet: "#12 is merged",
    };
    const one: MateActivityInput = {
      ...input,
      attention: {
        ...input.attention,
        attention: {
          ...attention,
          working: 0,
          waiting: 1,
          questions: [
            {
              threadId,
              kind: on === "approval" ? "approval" : "input",
              turnId: TurnId.make("run"),
            },
          ],
        },
      },
      overview: { ...overview, conversations: [waits] },
      shell: {
        ...overlayEngineRow(chat as unknown as OrchestrationThreadShell, waits),
        environmentId,
      },
    };
    return [one, { ...one, followed: false }].map((each) => projectMateActivity(each)?.question);
  };
  expect([
    read("question", "Which region?"),
    read("approval", "May I run “date”?"),
    read("origin", "Keep the code of gitlab.com/a/b in Mate?"),
  ]).toEqual([
    ["Which region?", "Which region?"],
    ["May I run “date”?", "May I run “date”?"],
    ["Keep the code of gitlab.com/a/b in Mate?", "Keep the code of gitlab.com/a/b in Mate?"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateLimit.ts | limit.kind !== "none" && limit.underAsk === true ? NO_MATE_LIMIT : limit; → limit;
it("PJ-ASK-OVER-LIMIT: A Mate that asks its person something while a usage limit pauses it reads as asking, never as limited, from the engine row and from the followed shell; breaks: the menu says the plan is used up and hides that the Mate waits for an answer", () => {
  const waits: ConversationRow = {
    ...engineRow,
    state: { kind: "waiting", on: "board", words: "Add a health page" },
    activeRunId: null,
    pause: { about: [], resetsAt: since + 60_000 },
  };
  const limit = projectMateLimit({ engineRow: waits, latestTurn: null, session: null }, since);
  expect(limit.kind).toBe("limited");
  const one: MateActivityInput = {
    ...input,
    limit,
    attention: {
      ...input.attention,
      attention: {
        ...attention,
        working: 0,
        waiting: 1,
        questions: [{ threadId, kind: "input", turnId: TurnId.make("run") }],
      },
    },
    overview: { ...overview, conversations: [waits] },
    shell: {
      ...overlayEngineRow(chat as unknown as OrchestrationThreadShell, waits),
      environmentId,
    },
  };
  for (const each of [one, { ...one, followed: false }]) {
    expect(projectMateActivity(each)).toMatchObject({
      kind: "input",
      usageLimited: false,
      limit: { kind: "none" },
      question: "Add a health page",
    });
  }
});

/** What one conversation says of its Stop in the menu's row, and open. */
function stopReadings(row: ConversationRow) {
  const open = overlayEngineRow(chat as unknown as OrchestrationThreadShell, row);
  const of = ({ stopping, stoppable }: ReturnType<typeof rowAgentActivity>) => ({
    stopping: stopping === true,
    stoppable: stoppable === true,
  });
  return {
    menu: of(rowAgentActivity(row, environmentId, undefined, input)),
    open: of(threadAgentActivity({ ...open, environmentId }, undefined, input)),
  };
}
const runOn = {
  latestRun: { id: RunId.make("run"), end: null, endedAt: null, turnState: "running" as const },
  runStatus: "running" as const,
};

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | state.kind === "working" ? state.stopping : undefined, → undefined,
it("PJ-ROW-STOPPING: a row whose Stop is in force reads Stopping…, as the open conversation does", () => {
  const stopped: ConversationRow = {
    ...engineRow,
    ...runOn,
    state: { kind: "working", since, waitsOnHelpers: false, stopping: true },
  };
  const both = { stopping: true, stoppable: true };
  expect(stopReadings(stopped)).toEqual({ menu: both, open: both });
});

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | (asksPerson(kind) && runOn) → (kind === "input" && runOn)
it("PJ-STOP-AT-APPROVAL: a Mate waiting for an approval can be stopped from the menu; one at rest cannot", () => {
  const approval: ConversationRow = {
    ...engineRow,
    ...runOn,
    state: { kind: "waiting", on: "approval", words: "May I run date?" },
  };
  // It asks with a card on the Board, its run over: there is nothing to stop.
  const card: ConversationRow = {
    ...engineRow,
    activeRunId: null,
    runStatus: "ready",
    state: { kind: "waiting", on: "board", words: "Add a health page" },
  };
  const rest: ConversationRow = { ...card, state: { kind: "idle" } };
  const read = [approval, card, rest].map(stopReadings);
  expect(read.map(({ menu }) => menu.stoppable)).toEqual([true, false, false]);
  expect(read.map(({ open }) => open.stoppable)).toEqual([true, false, false]);
});

/** What the engine says of a conversation, as its row carries it (`read/stands.ts`). */
const stood = (
  word: string,
  label: string,
  turn: ConversationStands["turn"],
  now: boolean | null,
  acts: ReadonlyArray<string> = [],
): ConversationStands => ({
  says: { word, label, line: "", tone: "neutral", moving: now === true, since: null, seen: null },
  by: null,
  turn,
  may: acts.map((act) => ({ act, basis: "conversation/r/2" })),
  runsOn: now === null ? null : { now, until: null },
  about: [],
});
const later = since + 60_000;
const onRun = {
  activeRunId: RunId.make("conversation/r/2"),
  runStatus: "running" as const,
  latestRun: {
    id: RunId.make("conversation/r/2"),
    end: null,
    endedAt: null,
    turnState: "running" as const,
  },
};
const overRun = (
  end: NonNullable<ConversationRow["latestRun"]>["end"] = { kind: "completed" },
) => ({
  activeRunId: null,
  runStatus: "ready" as const,
  latestRun: {
    id: RunId.make("conversation/r/2"),
    end,
    endedAt: since,
    turnState: "completed" as const,
  },
});
const works = { kind: "working" as const, since, waitsOnHelpers: false };

// witness: packages/client-runtime/src/data/projections/mate/agentActivity.ts | const told = toldActivity(thread.stands, unread); → const told = toldActivity(undefined, unread);
it("PJ-STANDS: every answer the engine gives of where a conversation stands reads the same from its row, from the shell its socket follows and in the Mate's own activity: one kind, one label, one turn, and a Stop exactly where the engine offers one; breaks: two labels, different turns or a hidden eligible Stop", () => {
  const cut = {
    kind: "cut-by-restart" as const,
    continuedBy: null,
    notContinued: "its limit of restarts",
  };
  const table: ReadonlyArray<
    readonly [ConversationStands, Partial<ConversationRow>, ReadonlyArray<unknown>]
  > = [
    [
      stood("approval", "Needs approval", "person", null, ["approve", "stop"]),
      { ...onRun, state: { kind: "waiting", on: "approval", words: "Run date?" } },
      ["approval", "Needs approval", "stop", null],
    ],
    [
      stood("question", "Needs an answer", "person", null, ["answer"]),
      { ...overRun(), state: { kind: "waiting", on: "question", words: "Which?" } },
      ["input", "Needs an answer", null, null],
    ],
    [
      stood("ask", "Needs a value", "person", false, ["card"]),
      {
        ...overRun(),
        state: { kind: "waiting", on: "board", words: "Add a page" },
        pause: { about: [], resetsAt: later },
      },
      ["input", "Needs a value", null, null],
    ],
    [
      stood("stopping", "Stopping…", "nobody", null, ["stop-again"]),
      { ...onRun, state: { ...works, stopping: true } },
      ["working", "Stopping…", "stopping", null],
    ],
    [
      stood("working", "Working", "mate", true, ["stop"]),
      { ...onRun, state: works },
      ["working", "Working", "stop", null],
    ],
    [
      stood("silent", "No word for a while", "mate", true, ["stop"]),
      { ...onRun, state: works },
      ["working", "No word for a while", "stop", null],
    ],
    [
      stood("paused", "Paused until 2026-12-01T10:01:00.000Z", "nobody", false, ["continue"]),
      {
        ...overRun({ kind: "usage-limit", resetsAt: later }),
        state: { kind: "paused" },
        pause: { about: [], resetsAt: later },
      },
      ["idle", undefined, null, "2026-12-01T10:01:00.000Z"],
    ],
    [
      stood("paused", "Trying again", "mate", true),
      { ...onRun, state: works, pause: { about: [], resetsAt: later } },
      ["working", "Trying again", null, null],
    ],
    [
      stood("starting", "Starting…", "mate", true, ["withdraw"]),
      { ...onRun, state: { kind: "queued", since } },
      ["working", "Starting…", null, null],
    ],
    [
      stood("queued", "Queued", "mate", true, ["withdraw"]),
      { ...overRun(), state: { kind: "queued", since } },
      ["working", "Starting…", null, null],
    ],
    [
      stood("taking-up", "Working", "mate", true, ["stop"]),
      { ...overRun(), state: { ...works, waitsOnHelpers: true, turnDue: true } },
      ["working", "Working", "stop", null],
    ],
    [
      stood("helpers", "Working", "mate", true, ["stop"]),
      { ...overRun(), state: { ...works, waitsOnHelpers: true } },
      ["working", "Working", "stop", null],
    ],
    [
      stood("resuming", "Going on", "mate", true, ["stop"]),
      { ...overRun({ kind: "cut-by-restart", continuedBy: null }), state: works },
      ["working", "Going on", "stop", null],
    ],
    [
      stood("cut", "Work stopped", "person", null, ["continue"]),
      { ...overRun(cut), state: { kind: "idle" } },
      ["failed", "Work stopped", null, null],
    ],
    [
      stood("signed-out", "Agent signed out", "person", null),
      { ...overRun(), state: { kind: "failed", errorLine: "signed out" } },
      ["failed", "Agent signed out", null, null],
    ],
    [
      stood("stopped", "Stopped", "nobody", null),
      {
        ...overRun({ kind: "stopped", by: { kind: "person", subject: "someone" } }),
        state: { kind: "idle" },
      },
      ["idle", undefined, null, null],
    ],
    [
      stood("done", "Done", "nobody", null),
      { ...overRun(), state: { kind: "idle" } },
      ["idle", undefined, null, null],
    ],
  ] as never;
  for (const [stands, patch, expected] of table) {
    const row = { ...engineRow, ...patch, stands } as ConversationRow;
    const open = {
      ...overlayEngineRow(chat as unknown as OrchestrationThreadShell, row),
      environmentId,
    };
    // HQ's attention is a beat behind in both directions: it decides neither.
    const mates = [0, 1].flatMap((working) =>
      [true, false].map((followed) =>
        projectMateActivity({
          ...input,
          followed,
          shell: open,
          attention: { ...input.attention, attention: { ...attention, working } },
          overview: { ...overview, conversations: [row] },
          limit: { kind: "limited", turnId: "old", provider: "Codex", resetsAt: null },
        }),
      ),
    );
    const reads = [
      rowAgentActivity(row, environmentId, undefined, input),
      threadAgentActivity(open, undefined, input),
      ...mates,
    ];
    for (const read of reads)
      expect(
        [
          read?.kind,
          read?.status?.label,
          read?.stopping === true ? "stopping" : read?.stoppable === true ? "stop" : null,
          read?.pausedUntil ?? null,
          read?.turnId,
        ],
        stands.says.label,
      ).toEqual([...expected, "conversation/r/2"]);
  }
});

// witness: packages/shared/src/conversationKind.ts | if (stands === undefined || !isRefusedAttempt(row.latestRun?.end)) return stands; → if (stands !== undefined || true) return stands;
it("PJ-STANDS-REFUSED: a message refused over whose login the agent runs on leaves the Mate idle in every reader's row, while a sign-in that lapsed fails it; breaks: one colleague's refused message shows the Mate broken to everyone", () => {
  const read = (word: string, reason: string) => {
    const row = {
      ...engineRow,
      ...overRun({ kind: "failed", reason: "no", next: null, admission: { reason } } as never),
      state: { kind: "idle" as const },
      stands: stood(word, "Agent signed out", "person", null),
    } as ConversationRow;
    const open = {
      ...overlayEngineRow(chat as unknown as OrchestrationThreadShell, row),
      environmentId,
    };
    const mate = (shell: typeof open | null) =>
      projectMateActivity({
        ...input,
        followed: shell !== null,
        shell,
        overview: { ...overview, conversations: [row] },
      });
    return [
      rowAgentActivity(row, environmentId, undefined, input),
      threadAgentActivity(open, undefined, input),
      mate(open),
      mate(null),
    ].map((activity) => activity?.kind);
  };
  const all = (kind: string) => [kind, kind, kind, kind];
  expect(read("not-yours", "not-permitted")).toEqual(all("idle"));
  expect(read("signed-out", "unrecorded")).toEqual(all("idle"));
  expect(read("signed-out", "expired-login")).toEqual(all("failed"));
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | return othersWork(threadId, attention, rows) ? "working" : unread ? "done" : "idle"; → return unread ? "done" : "idle";
it("PJ-STANDS-BESIDE: a Mate whose own conversation is idle, one beside it running and an older one paused is at work, offers no Stop of the idle one, and only the pause that goes on holds its Draft; breaks: wrong jump destination or a false Accept hold", () => {
  const draft = { appId: "app", number: 7 };
  const idle = {
    ...engineRow,
    ...overRun(),
    state: { kind: "idle" as const },
    stands: stood("done", "Done", "nobody", null),
    pause: { about: [draft], resetsAt: later },
  } as ConversationRow;
  const running = {
    ...engineRow,
    ...onRun,
    conversationId: ConversationId.make("beside"),
    stands: stood("working", "Working", "mate", true, ["stop"]),
  } as ConversationRow;
  const older = {
    ...idle,
    conversationId: ConversationId.make("older"),
    state: { kind: "paused" as const },
    stands: stood("paused", "Paused", "nobody", false),
    pause: { about: [{ ...draft, number: 8 }], resetsAt: null },
  } as ConversationRow;
  const rows = [idle, running, older];
  const read = (conversations: ReadonlyArray<ConversationRow>) => {
    const activity = projectMateActivity({
      ...input,
      followed: false,
      overview: { ...overview, conversations },
    });
    return [activity?.threadId, activity?.kind, activity?.stoppable, activity?.usageLimited];
  };
  expect(read(rows)).toEqual([threadId, "working", undefined, false]);
  // Its own run over, attention still counting it: nothing beside it works.
  expect(read([idle, older])).toEqual([threadId, "idle", undefined, false]);
  expect(conversationsAtWork(rows)).toEqual([
    { conversationId: "beside", about: [], runsOn: true },
    { conversationId: "older", about: [{ ...draft, number: 8 }], runsOn: false, resumesAt: null },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | !(told !== null && item.threadId === read.threadId) && →
it("PJ-STANDS-HQ: HQ's word of a conversation that lags its own record brings back neither the run a Stop ended nor the ask it settled, and once the page follows no more HQ's row is read whole; breaks: the earlier run regains its control", () => {
  const done = {
    ...engineRow,
    ...overRun({ kind: "stopped", by: { kind: "person", subject: "someone" } }),
    state: { kind: "idle" as const },
    stands: stood("stopped", "Stopped", "nobody", null),
  } as ConversationRow;
  const late = {
    ...engineRow,
    ...onRun,
    state: { kind: "waiting" as const, on: "approval" as const, words: "Run date?" },
    stands: stood("approval", "Needs approval", "person", null, ["approve", "stop"]),
  } as ConversationRow;
  const open = {
    ...overlayEngineRow(chat as unknown as OrchestrationThreadShell, done),
    environmentId,
  };
  const asks = { threadId, kind: "approval", id: "a", text: "Run date?", at: "" };
  const cut = { ...asks, kind: "failed", interruption: { restart: { at: "" } } };
  const read = (followed: boolean, hq: ConversationRow, question: object = asks) => {
    const activity = projectMateActivity({
      ...input,
      followed,
      shell: open,
      attention: {
        ...input.attention,
        attention: { ...attention, working: 1, questions: [question] } as never,
      },
      overview: { ...overview, conversations: [hq] },
    });
    return [activity?.kind, activity?.stoppable, activity?.interruption];
  };
  const over = ["idle", undefined, undefined];
  expect([read(true, late), read(false, late), read(false, done), read(true, late, cut)]).toEqual([
    over,
    ["approval", true, undefined],
    over,
    over,
  ]);
  // The row still says it works, its Stop reached the page first.
  expect(
    read(true, { ...late, stands: stood("working", "Working", "mate", true, ["stop"]) }),
  ).toEqual(over);
});

function standingFor(source: MateActivityInput, waits: readonly HqWait[] = []) {
  return mateStands({
    name: "Mate",
    act: null,
    link: "up",
    current: true,
    computer: "not known",
    fresh: false,
    allowed: ["answer"],
    conversation: mateConversation(source, { kind: "unknown" }, waits, (iso) => iso),
  });
}

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | asks.find((item) => item.forViewer) → asks[0]
it("PJ-ASK-RECIPIENT: A known question for the reader wins across conversations even on an incomplete report.", () => {
  const other = ThreadId.make("other");
  const source = {
    ...input,
    attention: {
      ...input.attention,
      attention: {
        ...attention,
        truncated: true,
        waiting: 51,
        questions: [
          { threadId, kind: "approval", turnId: null },
          { threadId: other, kind: "input", turnId: null, id: "request" },
        ] as const,
      },
    },
  };
  expect(standingFor(source, [{ kind: "mate", key: other, need: "input" }])).toMatchObject({
    word: "needs_you",
    ask: { threadId: other, requestId: "request" },
  });
  expect(standingFor(source)).toMatchObject({ word: "waits_on", label: "Waiting for an answer" });
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | question.threadId === threadId && question.kind === "failed" → question.kind === "failed"
it("PJ-MAIN-WORK: A secondary failure replaces none of the main conversation's pause, failure, work or rest, and another conversation at work is the Mate at work; breaks: a Mate that works beside its main conversation is offered as free", () => {
  const other = ThreadId.make("other");
  const read = (row: ConversationRow, failed = other, working = 0) =>
    standingFor({
      ...input,
      followed: false,
      overview: { ...overview, conversations: [row] },
      attention: {
        ...input.attention,
        attention: {
          ...attention,
          working,
          waiting: 1,
          questions: [{ threadId: failed, kind: "failed", turnId: null }],
        },
      },
    });
  expect(read(engineRow, other, 1)).toMatchObject({ word: "working", line: expect.any(String) });
  const told = { ...engineRow, stands: stood("working", "Working", "mate", true, ["stop"]) };
  expect(read(told, other, 1)?.word).toBe("working");
  const idle: ConversationRow = { ...engineRow, activeRunId: null, state: { kind: "idle" } };
  expect(read(idle)?.word).toBe("free");
  expect(read(idle, other, 1)).toMatchObject({ word: "working", line: null });
  expect(
    read({ ...idle, state: { kind: "paused" }, pause: { about: [], resetsAt: since + 60000 } })
      ?.word,
  ).toBe("paused");
  expect(read(idle, threadId)?.word).toBe("work_stopped");
  expect(read({ ...idle, state: { kind: "unknown" } })?.word).toBe("unknown");
  expect(standingFor({ ...input, followed: false, overview: null }).word).toBe("unknown");
  const empty = {
    ...input,
    followed: false,
    attention: { ...input.attention, attention: { ...attention, mainThreadId: null, working: 0 } },
    overview: { presence: overview.presence },
  };
  expect(standingFor(empty).word).toBe("free");
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | q.threadId !== threadId || q.kind === told → true
it("PJ-STANDS-STANDING: A conversation's own record settles on every screen what attention still holds of it, and an ask attention has not heard of yet is already said; breaks: a stopped Mate keeps Waiting for an answer on its card after its chat has rested", () => {
  const ask = { threadId, kind: "approval" as const, turnId: null };
  const read = (stands: ConversationRow["stands"], questions: readonly object[], working = 1) =>
    standingFor({
      ...input,
      followed: false,
      overview: { ...overview, conversations: [{ ...engineRow, stands } as ConversationRow] },
      attention: {
        ...input.attention,
        attention: { ...attention, working, waiting: questions.length, questions } as never,
      },
    }).word;
  const rests = stood("stopped", "Stopped", "nobody", null);
  const asks = stood("approval", "Needs approval", "person", null, ["approve", "stop"]);
  expect([read(rests, [ask]), read(rests, [{ ...ask, kind: "failed" }]), read(asks, [])]).toEqual([
    "free",
    "free",
    "waits_on",
  ]);
  expect(read(rests, [{ ...ask, threadId: ThreadId.make("other") }])).toBe("waits_on");
});
