import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import type { ComponentProps } from "react";

import { WorkBatchStepView } from "~/components/zerops/work/WorkBatchStep";
import type { WorkBatchOffer, WorkBatchState } from "~/components/zerops/work/workBatch.logic";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { batchIdle, statusWorkRows } from "./status.fixtures";

const items = statusWorkRows(3).flatMap((work) => {
  const { key, title, batch } = work;
  return batch === undefined ? [] : [{ key, title, write: batch.write, work }];
});
const [first, second, third] = items.map(({ write }) => write.link);
const accepted = { kind: "succeeded" } as const;
const offer = { action: "accept", items, label: "Accept all 3…" } satisfies WorkBatchOffer;
const noop = () => {};
const step = {
  back: "Your work",
  onClose: noop,
  onOpenWork: noop,
  onStart: noop,
  onStop: noop,
  offer,
};
const mergeItems = statusWorkRows(20).flatMap((work) => {
  const { key, title, batch } = work;
  if (batch?.write.kind !== "merge-reviewed-change") return [];
  return [
    {
      key,
      title,
      write: batch.write,
      work: { ...work, holderName: "Wren", changeEvidence: { may: ["merge"] as const } },
    },
  ];
});
const mergeStep = {
  ...step,
  offer: { action: "merge", items: mergeItems, label: "Merge all 2…" },
  draftModes: {
    draftMode: draftModeLiterals.all.draftMode,
    save: async () => {},
    recordMerge: noop,
  },
  state: batchIdle,
} satisfies ComponentProps<typeof WorkBatchStepView>;
const running = {
  kind: "running",
  current: second!,
  position: 2,
  total: 3,
  results: [{ link: first!, outcome: accepted }],
} satisfies WorkBatchState;
const done = {
  kind: "done",
  results: [
    { link: first!, outcome: accepted },
    { link: second!, outcome: accepted },
    { link: third!, outcome: { kind: "refused", reason: "Main moved. Review the current draft." } },
  ],
} satisfies WorkBatchState;

const states = [
  { id: "B1", label: "Choose works to accept", shows: "idle" },
  { id: "batch-first-checked", label: "Merge batch offers the mode choice", shows: "idle" },
  { id: "B2", label: "Sending the batch", shows: "running" },
  { id: "batch-stopping", label: "Stop after the current work", shows: "stopping" },
  { id: "B3", label: "Batch done with a refusal", shows: "done" },
] as const;

const flow = defineFlow<
  (typeof states)[number],
  ComponentProps<typeof WorkBatchStepView>,
  WorkBatchState["kind"]
>(
  {
    title: workStates.title,
    area: workStates.area,
    states,
  },
  {
    view: WorkBatchStepView,
    frame: "page",
    states: {
      B1: { ...step, state: batchIdle },
      "batch-first-checked": mergeStep,
      B2: { ...step, state: running },
      "batch-stopping": { ...step, state: { ...running, kind: "stopping" } },
      B3: { ...step, state: done },
    },
  },
);

export default {
  B1: stateElement(flow, "B1"),
  "batch-first-checked": stateElement(flow, "batch-first-checked"),
  B2: stateElement(flow, "B2"),
  "batch-stopping": stateElement(flow, "batch-stopping"),
  B3: stateElement(flow, "B3"),
};
