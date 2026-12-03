import { WorkPageView } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const { app, evidence } = workFixture({ draft: 3, queued: 2 });
const account = evidence.account;
const arriving = {
  ...evidence,
  ...(account === undefined
    ? {}
    : { account: { ...account, commits: [], arriving: account.commits } }),
};
const props = { groupId: app.id, tab: "draft", show: () => {} } as const;

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "newtask-bar", label: "newtask-bar" },
      { id: "newtask-form", label: "newtask-form" },
    ],
  },
  {
    view: WorkPageView,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    sheetWidth: 435,
    states: {
      "newtask-bar": { kind: "evidence", props, evidence: arriving },
      "newtask-form": {
        kind: "evidence",
        props: { ...props, defaultNewTaskOpen: true },
        evidence: arriving,
      },
    },
  },
);

export default {
  "newtask-bar": stateElement(flow, "newtask-bar"),
  "newtask-form": stateElement(flow, "newtask-form"),
};
