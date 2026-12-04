import type { ComponentProps } from "react";

import { MergedStepView } from "~/components/zerops/work/MergedStep";
import type { PutLiveRun } from "~/zerops/putLive.logic";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const noAction = () => {};
const counts = { draft: 6, preview: 3, stage: 30 };
const { app, offered } = workFixture({ stage: counts.stage }, { production: false });
const latest = offered[0]!;
const tag = "v0.1.0";
const frame = {
  frame: "panel",
  panel: { kind: "work", mate: undefined },
  sheetWidth: 435,
} as const;
const proposal: ComponentProps<typeof MergedStepView> = {
  project: app.name,
  backLabel: `#${latest.number}`,
  changes: offered.map(({ repo, number, title }) => ({
    key: `${repo}#${number}`,
    title,
    change: { repository: repo, number },
    mateProjectId: undefined,
    mergedAt: undefined,
    stage: "none",
  })),
  excluded: [{ key: "c:tools:41", title: "Command-line output for imports" }],
  onBack: noAction,
  onPutLive: noAction,
  onShape: noAction,
  runActions: {},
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
      { id: "step-first-review", label: "First release needs review" },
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
      "step-first-review": {
        ...chosen,
        run: { kind: "stopped", standing: { kind: "review" } },
        runActions: { onReview: noAction },
      },
      "step-first-failed": { ...chosen, run: failed, runActions: { onAgain: noAction } },
    },
  },
);

export default {
  "step-first": stateElement(steps, "step-first"),
  "step-first-chosen": stateElement(steps, "step-first-chosen"),
  "step-first-going": stateElement(steps, "step-first-going"),
  "step-first-review": stateElement(steps, "step-first-review"),
  "step-first-failed": stateElement(steps, "step-first-failed"),
};
