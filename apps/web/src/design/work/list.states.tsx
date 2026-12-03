import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, fixtureChangeMetadata, stateElement } from "../mount";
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
      changes: changes.map((change) =>
        change.number === 1
          ? {
              ...change,
              revision: { head: change.head, text: change.title, state: "ready" },
            }
          : change,
      ),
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
const checkedEmpty = workFixture({ draft: 3, stage: 2 }, { arriveAfterPaint: true });
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "list-working-on", label: "list-working-on" },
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
  "list-checked": stateElement(flow, "list-checked"),
  "list-empty": stateElement(flow, "list-empty"),
  "list-checked-empty": stateElement(flow, "list-checked-empty"),
};
