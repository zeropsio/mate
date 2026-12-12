import { expect, it } from "vite-plus/test";
import {
  ConversationId,
  EnvironmentId,
  RunId,
  ThreadId,
  TurnId,
  type ConversationRow,
  type MateAttention,
  type OrchestrationThreadShell,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";

import { mateFaceOf, type AgentActivityThread } from "./mate/agentActivity.ts";
import { projectMateActivity, type MateActivityInput } from "./mate/mateActivity.ts";
import { overlayEngineRow } from "./mateEngine.ts";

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
  main: {
    ...chat,
    latestUserMessagePreview: { text: "Publish the release notes" },
    latestMessagePreview: null,
    planProgress: null,
    pendingQuestion: null,
    usagePause: null,
    liveStep: null,
  },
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

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | input.followed || (engineRow === undefined && main?.id !== threadId) → (engineRow === undefined && main?.id !== threadId)
it("PJ201: A Mate reads the named conversation's words from its followed shell, then its engine row, then HQ's matching overview, then its held shell. A shell the page left gives way to HQ's words of that conversation.", () => {
  const held = { ...shell, latestUserMessagePreview: { text: "Review the logs" } };
  const other = { ...overview, main: { ...overview.main, id: ThreadId.make("other") } };
  const subjects = [
    projectMateActivity(input)?.subject,
    projectMateActivity({ ...input, followed: false })?.subject,
    projectMateActivity({ ...input, followed: false, overview })?.subject,
    projectMateActivity({ ...input, followed: false, overview: other, shell: held })?.subject,
  ];
  expect(subjects).toEqual([
    "Update the navigation",
    "Fix the build",
    "Publish the release notes",
    "Review the logs",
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

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     held?.latestTurn?.state === "running"; →     held?.latestTurn?.state === "never";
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
