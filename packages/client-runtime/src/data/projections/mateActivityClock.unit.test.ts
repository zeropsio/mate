import {
  ConversationId,
  EnvironmentId,
  RunId,
  ThreadId,
  TurnId,
  type ConversationRow,
  type MateAttention,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { expect, it } from "vite-plus/test";
import { projectMateActivity, type MateActivityInput } from "./mate/mateActivity.ts";

const ENVIRONMENT = EnvironmentId.make("env-mate");
const THREAD = ThreadId.make("main");
const OLD = "2026-11-21T15:24:00.000Z";
const START = "2026-11-29T15:40:09.000Z";
const NOW = Date.parse("2026-11-29T15:40:15.000Z");
const RUN = RunId.make("run-current");
const SUBJECT = "Change the greeting";

const idleRow: ConversationRow = {
  conversationId: ConversationId.make(THREAD),
  agent: null,
  revision: { environmentId: ENVIRONMENT, epoch: 1, seq: 1 },
  state: { kind: "idle" },
  activeRunId: null,
  latestRun: {
    id: RunId.make("run-previous"),
    end: { kind: "completed" },
    endedAt: Date.parse(OLD),
  },
  subject: "Add a status page",
  snippet: null,
  at: Date.parse(OLD),
  askedAt: null,
};

const workingRow: ConversationRow = {
  ...idleRow,
  state: { kind: "working", since: Date.parse(START), waitsOnHelpers: false },
  activeRunId: RUN,
  latestRun: { id: RUN, end: null, endedAt: null },
  subject: SUBJECT,
  at: NOW,
};

const turn = {
  turnId: TurnId.make(RUN),
  state: "running",
  requestedAt: START,
  startedAt: null,
  completedAt: null,
} as const;

const main: NonNullable<MateLiveView["main"]> = {
  id: THREAD,
  title: "Greeting",
  interactionMode: "default",
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  hasActionableProposedPlan: false,
  backgroundLiveness: null,
  session: null,
  latestTurn: turn,
  latestUserMessageAt: START,
  updatedAt: START,
  latestUserMessagePreview: { text: SUBJECT },
  latestMessagePreview: null,
  planProgress: null,
  pendingQuestion: null,
  usagePause: null,
  liveStep: null,
};

function report(
  working: number,
  overview: Pick<MateLiveView, "conversations" | "main">,
  previous?: MateActivityInput["previous"],
  questions: MateAttention["questions"] = [],
) {
  return projectMateActivity({
    attention: {
      live: true,
      unseen: 0,
      attention: {
        source: { environmentId: ENVIRONMENT, epoch: 1, incarnation: "mate", revision: 1 },
        mainThreadId: THREAD,
        lastThreadId: THREAD,
        working,
        waiting: questions.length,
        results: [],
        questions,
        truncated: false,
      },
    },
    overview: { presence: { online: true, since: START, overview: "live" }, ...overview },
    shell: null,
    followed: false,
    visitedAt: undefined,
    previous,
    nowMs: NOW,
    liveStepWords: (step) => ({ words: step.kind }),
  });
}

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | if (runId == null) return {}; → if (runId == null) return { runSince: activity.at };
it("PJ214: Working attention with an old result or a queued run has no clock until the displayed conversation reports its run start", () => {
  const previous = report(0, { conversations: [idleRow] });
  expect(previous).toMatchObject({ kind: "idle", at: OLD });

  const newWords = { ...idleRow, subject: SUBJECT, at: Date.parse(START) };
  const attentionFirst = report(1, { conversations: [newWords] }, previous);
  expect(attentionFirst).toMatchObject({ kind: "working", at: OLD, task: SUBJECT });
  expect(attentionFirst?.runSince).toBeUndefined();
  expect(report(1, { main })?.runSince).toBeUndefined();

  const queued: ConversationRow = {
    ...workingRow,
    state: { kind: "queued", since: Date.parse(START) - 1_000 },
  };
  const inQueue = report(1, { conversations: [queued] }, attentionFirst);
  expect(inQueue?.runSince).toBeUndefined();
  expect(report(1, { conversations: [workingRow] }, inQueue)?.runSince).toBe(START);
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts | return { runSince: previous.runSince, clockRunId: runId }; → return { runSince: activity.at, clockRunId: runId };
it("PJ215: Later readings of the same run keep its first reported start and a different run uses its own start", () => {
  const running = report(1, { conversations: [workingRow] });
  const newer = "2026-11-29T15:41:00.000Z";
  const revised: ConversationRow = {
    ...workingRow,
    state: { kind: "working", since: Date.parse(newer), waitsOnHelpers: false },
  };
  const continuing = report(1, { conversations: [revised] }, running);
  expect(continuing?.runSince).toBe(START);

  const waiting: ConversationRow = {
    ...revised,
    state: { kind: "waiting", on: "approval", words: null },
  };
  const awaitingApproval = report(0, { conversations: [waiting] }, continuing, [
    { threadId: THREAD, turnId: TurnId.make(RUN), kind: "approval" },
  ]);
  const next = report(1, { conversations: [revised] }, awaitingApproval);
  expect(next?.runSince).toBe(START);

  const newRun = RunId.make("run-next");
  const replacement: ConversationRow = {
    ...revised,
    activeRunId: newRun,
    latestRun: { id: newRun, end: null, endedAt: null },
  };
  expect(report(1, { conversations: [replacement] }, next)?.runSince).toBe(newer);

  const mainTurn = { ...main, latestTurn: { ...turn, startedAt: newer } };
  expect(report(1, { main: mainTurn }, continuing)?.runSince).toBe(START);
  expect(report(1, { main: mainTurn })?.runSince).toBe(newer);
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts |       : row.state.kind === "working" →       : row.state.kind === "working" && !row.state.waitsOnHelpers
it("PJ-HELPERS-CLOCK: A Mate whose turn ended while its helpers work on keeps a clock, dated from when the engine says that work went on alone; breaks: a Mate working for minutes on its helpers shows no clock", () => {
  const running = report(1, { conversations: [workingRow] });
  const alone = "2026-11-29T15:40:30.000Z";
  const helpersRow: ConversationRow = {
    ...workingRow,
    state: { kind: "working", since: Date.parse(alone), waitsOnHelpers: true },
    activeRunId: null,
    latestRun: { id: RUN, end: { kind: "completed" }, endedAt: Date.parse(alone) },
  };
  expect(report(1, { conversations: [helpersRow] }, running)?.runSince).toBe(alone);
});

// witness: packages/client-runtime/src/data/projections/mate/mateActivity.ts |     row === undefined ? activity.waitsOnHelpers === true && turn?.state !== "running" : rowOnItsOwn; →     row === undefined ? false : rowOnItsOwn;
it("PJ-HELPERS-CLOCK-OPEN: A Mate whose conversation is open keeps its helpers' clock from when its turn completed, as the closed row's does; breaks: the open conversation's menu row loses its clock while a helper works (Lux 12-12)", () => {
  const alone = "2026-11-29T15:40:30.000Z";
  const shell = {
    ...main,
    environmentId: ENVIRONMENT,
    backgroundLiveness: "working" as const,
    latestTurn: { ...turn, state: "completed" as const, startedAt: START, completedAt: alone },
  };
  const read = projectMateActivity({
    attention: {
      live: true,
      unseen: 0,
      attention: {
        source: { environmentId: ENVIRONMENT, epoch: 1, incarnation: "mate", revision: 1 },
        mainThreadId: THREAD,
        lastThreadId: THREAD,
        working: 1,
        waiting: 0,
        results: [],
        questions: [],
        truncated: false,
      },
    },
    overview: { presence: { online: true, since: START, overview: "live" }, main: shell },
    shell,
    followed: true,
    visitedAt: undefined,
    nowMs: NOW,
    liveStepWords: (step) => ({ words: step.kind }),
  });
  expect([read?.waitsOnHelpers, read?.runSince]).toEqual([true, alone]);
});
