import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement, type FlowEvidence } from "../mount";
import { boardStageEvidence } from "../project-board.fixtures";
import { projectFixtureOrg } from "../project-page.fixtures";
import { minutesAgo } from "../time.fixtures";
import workStates from "../work.states";
import { workFixture, workFixtureAppId } from "./fixtures";

const reader = "work-reader";
const title = "Restore from the keyboard";
const restore = "Bulk restore";
const brief = "Select several items in the trash and restore them in one press.";
const question = "Should Restore also bring back the item’s tags, or only the item?";
const queued = {
  ...boardStageEvidence.stageTask,
  id: "keyboard-restore",
  title,
  source: { kind: "board", title, putBy: "theo" },
  brief: "Let people restore selected items without using a mouse.",
  createdAt: minutesAgo(4),
  state: "queued",
  position: 1,
  endedAt: null,
  change: null,
} as const satisfies HqAppTask;
const taken = {
  ...queued,
  id: "bulk-restore",
  title: restore,
  source: { kind: "board", title: restore, putBy: reader },
  brief,
  createdAt: minutesAgo(40),
  takenAt: minutesAgo(20),
  // Its brief reached Anya, which answered it: Mark done is the reader's move.
  startedAt: minutesAgo(20),
  state: "taken",
  taker: { kind: "person", userId: reader, mateProjectId: "anya" },
  link: "https://mate.zerops.io/mate/anya",
} as const satisfies HqAppTask;
const waiting = {
  ...taken,
  state: "waiting",
  detail: question,
  source: {
    kind: "conversation",
    title: restore,
    putBy: reader,
    mateProjectId: "anya",
    conversationId: "restore-plan",
  },
} as const satisfies HqAppTask;

export const taskRecords = {
  "task-not-started": queued,
  "task-removable": {
    ...queued,
    source: {
      kind: "conversation",
      title,
      putBy: reader,
      mateProjectId: "anya",
      conversationId: "task-removable",
    },
  },
  "task-reader-has-it": taken,
  "task-asks": {
    ...waiting,
    takenAt: null,
    startedAt: minutesAgo(20),
    mate: { projectId: "pool-vira", name: "Vira" },
    taker: { kind: "pool", mateProjectId: "pool-vira" },
    link: null,
  },
  "task-colleague-asks": {
    ...waiting,
    source: {
      kind: "github-issue",
      repo: "example/app",
      number: 42,
      url: "https://github.com/example/app/issues/42",
      title: restore,
      author: null,
    },
    taker: { kind: "person", userId: "theo", mateProjectId: "vira" },
    link: "https://mate.zerops.io/mate/vira",
  },
  "task-own-mate-asks": waiting,
  "task-board-asks": {
    ...taken,
    state: "waiting",
    detail: question,
    takenAt: null,
    startedAt: minutesAgo(20),
    mate: { projectId: "sol", name: "Sol" },
    taker: { kind: "pool", mateProjectId: "sol" },
    link: null,
  },
} as const satisfies Readonly<Record<string, HqAppTask>>;

const environmentId = EnvironmentId.make("work-design");

export const taskAskedAt = minutesAgo(12);

export function workTaskFixture(id: keyof typeof taskRecords) {
  const task = taskRecords[id];
  const answer = id === "task-asks" || id === "task-board-asks";
  const { app, evidence, mates } = workFixture(
    {},
    {
      arrange: () => ({ tasks: [task], changes: [] }),
      ...(id === "task-asks"
        ? { members: [{ projectId: "pool-vira", name: "Theo’s Vira", owner: null }] }
        : {}),
      ...(answer
        ? {
            asksYou: [
              { appId: workFixtureAppId, taskId: task.id, title: task.title, askedAt: taskAskedAt },
            ],
          }
        : {}),
    },
  );
  const account = evidence.account;
  const protocols = mates
    .filter(({ owner }) => owner === reader)
    .map(
      ({ projectId }) =>
        ({
          kind: "baseline-commit",
          scope: `hq:${projectFixtureOrg}:hq-mates:${projectId}`,
          generation: 0,
          via: "hq-stream",
          members: [projectId],
          rows: [
            {
              family: "hqMate",
              id: projectId,
              revision: { kind: "hq", incarnation: "fixture", revision: 1 },
              value: {
                presence: { online: true, since: task.createdAt, overview: "live" },
                overview: {
                  identity: {
                    environmentId: EnvironmentId.make(projectId),
                    serverVersion: "0.16.400",
                    update: null,
                    board: { protocol: 2 },
                  },
                  main: null,
                  threads: { list: [], omitted: 0 },
                  crew: { status: "off" },
                  logins: {},
                },
                attention: null,
                attentionState: "none",
              },
            },
          ],
        }) as const satisfies NonNullable<FlowEvidence["account"]>["commits"][number],
    );
  return {
    app,
    props: {
      target: { groupId: app.id, work: { taskId: task.id } },
      threadRef: { environmentId, threadId: ThreadId.make(id) },
    },
    evidence:
      account === undefined
        ? evidence
        : { ...evidence, account: { ...account, commits: [...account.commits, ...protocols] } },
  } as const;
}

function arrivingTask(id: keyof typeof taskRecords) {
  const { props, evidence } = workTaskFixture(id);
  const account = evidence.account;
  return {
    kind: "evidence",
    props,
    evidence:
      account === undefined
        ? evidence
        : { ...evidence, account: { ...account, commits: [], arriving: account.commits } },
  } as const;
}

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "task-not-started", label: "task-not-started" },
      { id: "task-removable", label: "task-removable" },
      { id: "task-reader-has-it", label: "task-reader-has-it" },
      { id: "task-asks", label: "task-asks" },
      { id: "task-colleague-asks", label: "task-colleague-asks" },
      { id: "task-own-mate-asks", label: "task-own-mate-asks" },
      { id: "task-board-asks", label: "task-board-asks" },
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    sheetWidth: 435,
    states: {
      "task-not-started": arrivingTask("task-not-started"),
      "task-removable": arrivingTask("task-removable"),
      "task-reader-has-it": arrivingTask("task-reader-has-it"),
      "task-asks": arrivingTask("task-asks"),
      "task-colleague-asks": arrivingTask("task-colleague-asks"),
      "task-own-mate-asks": arrivingTask("task-own-mate-asks"),
      "task-board-asks": arrivingTask("task-board-asks"),
    },
  },
);

export default {
  "task-not-started": stateElement(flow, "task-not-started"),
  "task-removable": stateElement(flow, "task-removable"),
  "task-reader-has-it": stateElement(flow, "task-reader-has-it"),
  "task-asks": stateElement(flow, "task-asks"),
  "task-colleague-asks": stateElement(flow, "task-colleague-asks"),
  "task-own-mate-asks": stateElement(flow, "task-own-mate-asks"),
  "task-board-asks": stateElement(flow, "task-board-asks"),
};
