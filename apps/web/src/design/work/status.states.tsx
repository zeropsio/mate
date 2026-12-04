import type { ComponentProps } from "react";

import { WorkReceiptLine } from "~/components/zerops/work/StatusPanel";
import type { WorkReceipt } from "~/zerops/workReceipts";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { StatusExample } from "./status.fixtures";

function StatusState({
  receipt,
  ...props
}: ComponentProps<typeof StatusExample> & {
  readonly receipt?: WorkReceipt;
}) {
  return (
    <div className="mx-auto mt-12 w-full max-w-3xl overflow-hidden rounded-sheet border border-rule bg-card">
      <StatusExample {...props} />
      {receipt === undefined ? null : <WorkReceiptLine groupId="guestbook" receipt={receipt} />}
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
      { id: "status-pair", label: "Two ready works" },
      { id: "status-many", label: "Five works and an expansion" },
      { id: "status-twenty", label: "Twenty works with six waiting" },
      { id: "status-release", label: "A release carries your work" },
      { id: "status-dropped", label: "A dropped work leaves a receipt" },
      { id: "status-removed", label: "A removed task leaves a receipt" },
    ],
  },
  {
    view: StatusState,
    frame: "page",
    states: {
      "status-empty": { count: 0 },
      "status-waiting": { count: 1 },
      "status-pair": { count: 2 },
      "status-many": { count: 5 },
      "status-twenty": { count: 20 },
      "status-release": { count: 3, release: true },
      "status-dropped": { count: 0, receipt: { kind: "dropped", title: "Three-day forecast" } },
      "status-removed": {
        count: 0,
        receipt: { kind: "removed", title: "Restore from the keyboard" },
      },
    },
  },
);

export default {
  "status-empty": stateElement(flow, "status-empty"),
  "status-waiting": stateElement(flow, "status-waiting"),
  "status-pair": stateElement(flow, "status-pair"),
  "status-many": stateElement(flow, "status-many"),
  "status-twenty": stateElement(flow, "status-twenty"),
  "status-release": stateElement(flow, "status-release"),
  "status-dropped": stateElement(flow, "status-dropped"),
  "status-removed": stateElement(flow, "status-removed"),
};
