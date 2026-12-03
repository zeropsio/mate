import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, fixtureChangeMetadata, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const workingOn = workFixture(
  { draft: 6, preview: 3, queued: 2 },
  {
    arriveAfterPaint: true,
    arrange: ({ changes, tasks }) => ({
      tasks,
      changes: changes.map((change) => {
        if (change.number === 5) return { ...change, ...standingLiterals.acceptingBuilding };
        if (change.number === 1 || change.number === 13)
          return {
            ...change,
            ...standingLiterals.ready,
            revision: { head: change.head, text: change.title, state: "ready" },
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
            asked: { userId: "theo", at: change.updatedAt },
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
const mateScope = "anya";
const pinnedQueue = workFixture(
  { queued: 2 },
  {
    arriveAfterPaint: true,
    arrange: ({ changes, tasks }) => ({
      changes,
      tasks: tasks.map((task) =>
        task.position !== 1
          ? task
          : {
              ...task,
              source: {
                kind: "conversation",
                putBy: "work-reader",
                mateProjectId: mateScope,
                conversationId: "list-mate-scope",
                title: task.title,
              },
            },
      ),
    }),
  },
);
const empty = workFixture({}, { arriveAfterPaint: true });
const checkedEmpty = workFixture({ draft: 3, stage: 2 }, { arriveAfterPaint: true });
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "list-working-on", label: "list-working-on" },
      { id: "list-mate-scope", label: "list-mate-scope" },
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
      "list-mate-scope": {
        kind: "evidence",
        props: {
          target: { groupId: pinnedQueue.app.id, tab: "draft" },
          mateProjectId: mateScope,
          threadRef: { environmentId, threadId: ThreadId.make("list-mate-scope") },
        },
        evidence: pinnedQueue.evidence,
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
  "list-mate-scope": stateElement(flow, "list-mate-scope"),
  "list-checked": stateElement(flow, "list-checked"),
  "list-empty": stateElement(flow, "list-empty"),
  "list-checked-empty": stateElement(flow, "list-checked-empty"),
};
