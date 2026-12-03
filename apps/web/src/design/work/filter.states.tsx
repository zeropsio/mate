import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { mineWorkFixture } from "./fixtures";

const groupId = mineWorkFixture.app.id;
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [{ id: "filter-mine", label: "filter-mine" }],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: {
      "filter-mine": {
        kind: "evidence",
        props: {
          target: { groupId, tab: "draft" },
          threadRef: {
            environmentId: EnvironmentId.make("work-design"),
            threadId: ThreadId.make("filter-mine"),
          },
        },
        evidence: { ...mineWorkFixture.evidence, workMine: { groupId, mine: true } },
      },
    },
  },
);

export default { "filter-mine": stateElement(flow, "filter-mine") };
