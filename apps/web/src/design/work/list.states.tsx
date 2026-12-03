import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { ConversationId, EnvironmentId, RunId, ThreadId, TurnId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, fixtureChangeMetadata, stateElement, type FlowEvidence } from "../mount";
import { minutesAgo } from "../time.fixtures";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const workingOn = workFixture(
  { draft: 3, preview: 3, queued: 2 },
  {
    arriveAfterPaint: true,
    arrange: ({ tasks, changes }) => ({
      tasks: tasks.map((task) => {
        if (task.id === "task-9") {
          return {
            ...task,
            state: "taken",
            detail: null,
            taker: { kind: "person", userId: "work-reader", mateProjectId: "anya" },
          };
        }
        if (task.id === "task-queued-1") {
          return { ...task, source: { kind: "board", title: task.title, putBy: "theo" } };
        }
        return task;
      }),
      changes: changes.map((change) => {
        if (change.number === 1)
          return {
            ...change,
            revision: { head: change.head, text: change.title, state: "ready" },
          };
        if (change.standing?.draft?.kind === "working")
          return {
            ...change,
            ...standingLiterals.newerWorkAuthorWorking,
            acceptedVersion: {
              ...overviewStandingLiterals.author[1].acceptedVersion,
              title: change.title,
            },
          };
        return change;
      }),
    }),
  },
);

const checked = workFixture(
  { preview: 3 },
  {
    arriveAfterPaint: true,
    arrange: ({ tasks, changes }) => ({
      tasks: tasks.map((task) =>
        task.id === "task-10"
          ? {
              ...task,
              source: { kind: "board", title: task.title, putBy: "theo" },
              taker: { kind: "person", userId: "theo", mateProjectId: "vira" },
            }
          : task,
      ),
      changes: changes.map((change) => {
        const version = change.acceptedVersion;
        if (version === undefined) return change;
        if (change.number === 10)
          return {
            ...change,
            authorUserId: "theo",
            mateProjectId: "vira",
            acceptedVersion: { ...version, acceptedBy: "theo", acceptedAt: "2026-11-28T09:05:00Z" },
          };
        return {
          ...change,
          ...standingLiterals.mergeableAuthor,
          acceptedVersion: { ...version, acceptedBy: "work-reader" },
        };
      }),
    }),
  },
);
const checkedAccount = checked.evidence.account!;
const checkedEvidence = {
  ...checked.evidence,
  account: {
    ...checkedAccount,
    arriving: [
      ...checkedAccount.arriving!,
      ...checked.changes.map((change) =>
        fixtureChangeMetadata(checkedAccount.orgId, {
          change,
          review: {
            files: [],
            commits: [],
            filesTruncated: false,
            commitsTruncated: false,
            conflictPaths: [],
            mergeBase: null,
          },
        }),
      ),
    ],
  },
};

const environmentId = EnvironmentId.make("work-design");
const empty = workFixture({}, { arriveAfterPaint: true });
const running = workFixture({}, { arriveAfterPaint: true });
const runningAccount = running.evidence.account!;
const runningMate = "anya";
const runningEnvironment = EnvironmentId.make(runningMate);
const runningThread = ThreadId.make("opening-hours");
const runningAt = minutesAgo(1);
const attention = {
  source: { environmentId: runningEnvironment, epoch: 1, incarnation: "fixture", revision: 1 },
  mainThreadId: runningThread,
  lastThreadId: runningThread,
  working: 1,
  waiting: 0,
  results: [],
  questions: [],
  truncated: false,
};
const runningRead = [
  {
    kind: "baseline-commit",
    scope: `hq:${runningAccount.orgId}:hq-mates:${runningMate}`,
    generation: 0,
    via: "hq-stream",
    members: [runningMate],
    rows: [
      {
        family: "hqMate",
        id: runningMate,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value: {
          presence: { online: true, since: runningAt, overview: "live" },
          attention,
          attentionState: "live",
          overview: {
            identity: {
              environmentId: runningEnvironment,
              serverVersion: "0.16.400",
              update: null,
            },
            main: null,
            logins: {},
            crew: { status: "off" },
            threads: {
              list: [
                {
                  id: runningThread,
                  title: "Opening hours",
                  kind: "working",
                  turnId: TurnId.make("hours"),
                  turnState: "running",
                  completedAt: null,
                },
              ],
              omitted: 0,
            },
            conversations: [
              {
                conversationId: ConversationId.make(runningThread),
                revision: { environmentId: runningEnvironment, epoch: 1, seq: 1 },
                agent: null,
                state: { kind: "working", since: Date.parse(runningAt), waitsOnHelpers: false },
                activeRunId: RunId.make("hours"),
                latestRun: null,
                subject: "Update today's footer",
                snippet: null,
                at: Date.parse(runningAt),
                askedAt: Date.parse(runningAt),
              },
            ],
          },
        },
      },
    ],
  },
  {
    kind: "baseline-commit",
    scope: `hq:${runningAccount.orgId}:mate-attention:${runningMate}`,
    generation: 0,
    via: "hq-stream",
    members: [runningMate],
    rows: [
      {
        family: "mateAttention",
        id: runningMate,
        revision: { kind: "mate-attention", ...attention.source, live: true },
        value: attention,
      },
    ],
  },
] as const satisfies NonNullable<FlowEvidence["account"]>["commits"];
const checkedEmpty = workFixture({ draft: 3, stage: 2 }, { arriveAfterPaint: true });
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "list-working-on", label: "list-working-on" },
      { id: "list-working-turn", label: "list-working-turn" },
      { id: "list-checked", label: "list-checked" },
      { id: "list-empty", label: "list-empty" },
      { id: "list-checked-empty", label: "list-checked-empty" },
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    sheetWidth: 435,
    panel: { kind: "work", mate: undefined },
    states: {
      "list-working-on": {
        kind: "evidence",
        props: {
          target: { groupId: workingOn.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("list-working-on") },
        },
        evidence: workingOn.evidence,
      },
      "list-working-turn": {
        kind: "evidence",
        props: {
          target: { groupId: running.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: runningThread },
        },
        evidence: {
          ...running.evidence,
          account: {
            ...runningAccount,
            arriving: [...runningAccount.arriving!, ...runningRead],
          },
        },
      },
      "list-checked": {
        kind: "evidence",
        props: {
          target: { groupId: checked.app.id, tab: "preview" },
          threadRef: { environmentId, threadId: ThreadId.make("list-checked") },
        },
        evidence: checkedEvidence,
      },
      "list-empty": {
        kind: "evidence",
        props: {
          target: { groupId: empty.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("list-empty") },
        },
        evidence: empty.evidence,
      },
      "list-checked-empty": {
        kind: "evidence",
        props: {
          target: { groupId: checkedEmpty.app.id, tab: "preview" },
          threadRef: { environmentId, threadId: ThreadId.make("list-checked-empty") },
        },
        evidence: checkedEmpty.evidence,
      },
    },
  },
);

export default {
  "list-working-on": stateElement(flow, "list-working-on"),
  "list-working-turn": stateElement(flow, "list-working-turn"),
  "list-checked": stateElement(flow, "list-checked"),
  "list-empty": stateElement(flow, "list-empty"),
  "list-checked-empty": stateElement(flow, "list-checked-empty"),
};
