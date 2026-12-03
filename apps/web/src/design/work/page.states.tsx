import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const empty = workFixture();
const one = workFixture({ draft: 1 }, { arriveAfterPaint: true });
const counts = workFixture({ draft: 6, preview: 3, stage: 2 });
const environmentId = EnvironmentId.make("work-design");
const frame = { view: WorkPage, frame: "panel", panel: { kind: "work", mate: undefined } } as const;
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "page-empty", label: "page-empty" },
      { id: "page-one", label: "page-one" },
      { id: "page-counts", label: "page-counts" },
    ],
  },
  {
    ...frame,
    states: {
      "page-empty": {
        kind: "evidence",
        props: {
          target: { groupId: empty.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("page-empty") },
        },
        evidence: empty.evidence,
      },
      "page-counts": {
        kind: "evidence",
        props: {
          target: { groupId: counts.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("page-counts") },
        },
        evidence: counts.evidence,
      },
      "page-one": {
        kind: "evidence",
        props: {
          target: { groupId: one.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("page-one") },
        },
        evidence: one.evidence,
      },
    },
  },
);

const narrow = defineFlow(
  { ...workStates, states: [{ id: "page-narrow", label: "page-narrow" }] },
  {
    ...frame,
    sheetWidth: 378,
    states: {
      "page-narrow": {
        kind: "evidence",
        props: {
          target: { groupId: counts.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("page-narrow") },
        },
        evidence: counts.evidence,
      },
    },
  },
);

export default {
  "page-empty": stateElement(flow, "page-empty"),
  "page-one": stateElement(flow, "page-one"),
  "page-counts": stateElement(flow, "page-counts"),
  "page-narrow": stateElement(narrow, "page-narrow"),
};
