import type { ComponentProps } from "react";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { StatusExample } from "./status.fixtures";

function StatusState(props: ComponentProps<typeof StatusExample>) {
  return (
    <div className="mx-auto mt-12 w-full max-w-3xl overflow-hidden rounded-sheet border border-rule bg-card">
      <StatusExample {...props} />
      <p className="px-4 pt-3 pb-12 text-body text-placeholder">Ask anything...</p>
    </div>
  );
}

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "status-empty", label: "No Work status" },
      { id: "status-waiting", label: "A work waits for you" },
      { id: "status-many", label: "Four works and an expansion" },
      { id: "status-release", label: "A release carries your work" },
    ],
  },
  {
    view: StatusState,
    frame: "page",
    states: {
      "status-empty": { count: 0 },
      "status-waiting": { count: 2 },
      "status-many": { count: 6 },
      "status-release": { count: 3, release: true },
    },
  },
);

export default {
  "status-empty": stateElement(flow, "status-empty"),
  "status-waiting": stateElement(flow, "status-waiting"),
  "status-many": stateElement(flow, "status-many"),
  "status-release": stateElement(flow, "status-release"),
};
