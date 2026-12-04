import { FirstReleaseLiveView } from "~/components/zerops/work/MergedStep";
import { WorkDomainStep } from "~/components/zerops/work/WorkDomainStep";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { domainStates, liveStates } from "./domain.fixtures";

const page = { frame: "panel", panel: { kind: "work", mate: undefined }, sheetWidth: 435 } as const;
const { area, title } = workStates;
const liveFlow = defineFlow(
  {
    area,
    title,
    states: [
      { id: "L5", label: "L5" },
      { id: "L1", label: "L1" },
      { id: "L1-domain-pending", label: "L1-domain-pending" },
    ],
  },
  { ...page, view: FirstReleaseLiveView, states: liveStates },
);
const domainFlow = defineFlow(
  {
    area,
    title,
    states: [
      { id: "LD-add", label: "LD-add" },
      { id: "LD-adding", label: "LD-adding" },
      { id: "LD-dns", label: "LD-dns" },
      { id: "LD-else", label: "LD-else" },
      { id: "LD-cert", label: "LD-cert" },
      { id: "LD-certfail", label: "LD-certfail" },
      { id: "LD-live", label: "LD-live" },
      { id: "LD-removing", label: "LD-removing" },
    ],
  },
  { ...page, view: WorkDomainStep, states: domainStates },
);

export default Object.fromEntries([
  ...Object.keys(liveStates).map((id) => [id, stateElement(liveFlow, id)]),
  ...Object.keys(domainStates).map((id) => [id, stateElement(domainFlow, id)]),
]);
