import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const empty = workFixture();
const counts = workFixture({ draft: 6, preview: 3, stage: 2 });
const environmentId = EnvironmentId.make("work-design");
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "page-empty", label: "page-empty" },
      { id: "page-counts", label: "page-counts" },
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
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
    },
  },
);

export default {
  "page-empty": stateElement(flow, "page-empty"),
  "page-counts": stateElement(flow, "page-counts"),
};
