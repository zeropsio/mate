import type { ComponentProps } from "react";

import { MergedStepView } from "~/components/zerops/work/MergedStep";
import { WorkPageView } from "~/components/zerops/work/WorkPage";
import type { PutLiveRun } from "~/zerops/putLive.logic";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const noAction = () => {};
const counts = { draft: 6, preview: 3, stage: 30 };
const production = new URL("./stage-preview.htm?no-inline", import.meta.url);
const { app, offered } = workFixture({ stage: counts.stage }, { production: false });
const latest = offered[0]!;
const tag = "v0.1.0";
const frame = {
  frame: "panel",
  panel: { kind: "work", mate: undefined },
  sheetWidth: 435,
} as const;
const phase = (count: number, waits = 0) => ({ count, waits, items: { length: count } });

const proposal: ComponentProps<typeof MergedStepView> = {
  project: app.name,
  changes: offered.map(({ repo, number, title }) => ({
    key: `${repo}#${number}`,
    title,
    change: { repository: repo, number },
    mateProjectId: undefined,
    mergedAt: undefined,
    stage: "none",
  })),
  onBack: noAction,
  onPutLive: noAction,
  onShape: noAction,
  runActions: {},
  tabs: {
    active: "stage",
    phases: {
      draft: phase(counts.draft, 1),
      preview: phase(counts.preview, 1),
      stage: phase(counts.stage),
      production: phase(0),
    },
    notLiveYet: true,
    onSelect: noAction,
  },
  model: {
    title: `Put ${app.name} live`,
    what: { title: `${offered.length} changes`, lines: [latest.title] },
    where: {
      name: "Production",
      line: "Its own public address, ready in a few minutes.",
      creates: [
        { hostname: "web", kind: "Bun 1.4" },
        { hostname: "db", kind: "PostgreSQL 18" },
      ],
      shapes: [
        {
          shape: "small",
          title: "Trying it out",
          line: "One copy of each part, at the smallest size.",
          meta: "2 running copies · free Lightweight package",
        },
        {
          shape: "available",
          title: "For real customers",
          line: "PostgreSQL 18 keeps running if a server fails; the app runs on at least two copies that scale with traffic.",
          meta: "5 running copies · paid Serious package",
        },
      ],
      shape: undefined,
    },
    later: undefined,
    button: "Put it live",
    hold: "Choose who it's for",
  },
};

const chosen: typeof proposal = {
  ...proposal,
  model: { ...proposal.model, where: { ...proposal.model.where, shape: "small" }, hold: undefined },
};

const arriving = (props: typeof proposal) => ({
  kind: "arrival" as const,
  initial: {
    ...proposal,
    changes: undefined,
    model: {
      ...proposal.model,
      what: undefined,
      where: { ...proposal.model.where, creates: undefined, shapes: undefined },
      hold: "Reading how the project runs…",
    },
  },
  props,
});

const failed: PutLiveRun = {
  kind: "stopped",
  standing: {
    kind: "failed",
    failure: {
      step: "create",
      code: "projectLimitReached",
      at: "2026-12-01T10:00:00Z",
      origin: "zerops",
    },
  },
};

const steps = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "step-first", label: "step-first" },
      { id: "step-first-chosen", label: "step-first-chosen" },
      { id: "step-first-going", label: "step-first-going" },
      { id: "step-first-failed", label: "step-first-failed" },
    ],
  },
  {
    ...frame,
    view: MergedStepView,
    states: {
      "step-first": arriving(proposal),
      "step-first-chosen": arriving(chosen),
      "step-first-going": { ...chosen, run: { kind: "going", tag, step: 2 } },
      "step-first-failed": { ...chosen, run: failed, runActions: { onAgain: noAction } },
    },
  },
);

const released = workFixture(
  { draft: counts.draft, preview: counts.preview, production: counts.stage },
  { shared: true, arriveAfterPaint: true, merge: { picture: production } },
);
const live = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [{ id: "step-first-live", label: "step-first-live" }],
  },
  {
    ...frame,
    view: WorkPageView,
    states: {
      "step-first-live": {
        kind: "evidence",
        props: { groupId: released.app.id, tab: "production", show: noAction },
        evidence: released.evidence,
      },
    },
  },
);

export default {
  "step-first": stateElement(steps, "step-first"),
  "step-first-chosen": stateElement(steps, "step-first-chosen"),
  "step-first-going": stateElement(steps, "step-first-going"),
  "step-first-failed": stateElement(steps, "step-first-failed"),
  "step-first-live": stateElement(live, "step-first-live"),
};
