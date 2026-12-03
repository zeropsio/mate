import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ComponentProps } from "react";

import { WorkPage } from "~/components/zerops/work/WorkPage";
import { WorkTabs } from "~/components/zerops/work/WorkTabs";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const holders = [
  { count: 12, projectId: "vira", owner: "theo", waits: true },
  { count: 9, projectId: "anya", owner: "work-reader" },
  { count: 31, projectId: "vira", owner: "theo" },
  { count: 22, projectId: "moss", owner: "rhea" },
  { count: 14, projectId: "sol", name: "Sol" },
  { count: 12, projectId: "pim", name: "Pim" },
].flatMap((holder) => Array.from({ length: holder.count }, () => holder));

const working = workFixture(
  { draft: holders.length, preview: 100, stage: 100, production: 100, queued: 40 },
  {
    shared: true,
    arriveAfterPaint: true,
    merge: { picture: new URL("./stage-preview.htm?no-inline", import.meta.url) },
    arrange: ({ changes, tasks }) => {
      const byChange = new Map<number, (typeof holders)[number]>();
      const arranged = tasks.map((task, index): HqAppTask => {
        const holder = holders[index];
        if (holder === undefined) return task;
        const { projectId, owner, name, waits } = holder;
        if (task.change !== null) byChange.set(task.change.number, holder);
        return {
          ...task,
          source: {
            kind: "board",
            title: task.title,
            putBy: waits ? "work-reader" : (owner ?? "theo"),
          },
          taker:
            owner === undefined
              ? { kind: "pool", mateProjectId: projectId }
              : { kind: "person", userId: owner, mateProjectId: projectId },
          mate: name === undefined ? null : { projectId, name },
          state: waits ? "waiting" : task.change === null ? "working" : "review",
          detail: waits ? "Where should this restore deleted items?" : null,
          change: waits ? null : task.change,
        };
      });
      return {
        tasks: arranged,
        changes: changes.flatMap((change) => {
          const holder = byChange.get(change.number);
          if (holder === undefined) return [change];
          if (holder.waits) return [];
          return [
            {
              ...change,
              ...standingLiterals.working,
              mateProjectId: holder.projectId,
              authorUserId: holder.owner ?? null,
            },
          ];
        }),
      };
    },
  },
);

const twelve = workFixture(
  { draft: 12, preview: 12, stage: 12, queued: 4 },
  { shared: true, arriveAfterPaint: true },
);
const checked = workFixture(
  { preview: 100 },
  {
    shared: true,
    arriveAfterPaint: true,
    arrange: ({ changes }) => ({
      tasks: [],
      changes: changes.map((change, index) => {
        const [owner, projectId]: readonly [string, string] =
          index < 45 ? ["work-reader", "anya"] : index < 75 ? ["theo", "vira"] : ["rhea", "moss"];
        return {
          ...change,
          ...(index < 40 ? standingLiterals.mergeableAuthor : standingLiterals.mergeableReader),
          authorUserId: owner,
          mateProjectId: projectId,
          acceptedVersion: { ...change.acceptedVersion!, acceptedBy: owner },
        };
      }),
    }),
  },
);

const panel = { kind: "work", mate: undefined } as const;
const environmentId = EnvironmentId.make("work-design");
const workingFlow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "scale-working-12", label: "scale-working-12" },
      { id: "scale-working-100", label: "scale-working-100" },
      { id: "scale-checked-100", label: "scale-checked-100" },
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    sheetWidth: 435,
    panel,
    states: {
      "scale-working-12": {
        kind: "evidence",
        props: {
          target: { groupId: twelve.app.id, tab: "draft" },
          threadRef: { environmentId, threadId: ThreadId.make("scale-working-12") },
        },
        evidence: { ...twelve.evidence, workMine: { groupId: twelve.app.id, mine: false } },
      },
      "scale-working-100": {
        kind: "evidence",
        props: {
          target: { groupId: working.app.id, tab: "draft" },
          threadRef: {
            environmentId,
            threadId: ThreadId.make("scale-working-100"),
          },
        },
        evidence: {
          ...working.evidence,
          workMine: { groupId: working.app.id, mine: false },
        },
      },
      "scale-checked-100": {
        kind: "evidence",
        props: {
          target: { groupId: checked.app.id, tab: "preview" },
          threadRef: { environmentId, threadId: ThreadId.make("scale-checked-100") },
        },
        evidence: { ...checked.evidence, workMine: { groupId: checked.app.id, mine: false } },
      },
    },
  },
);

type TabProps = ComponentProps<typeof WorkTabs>;
const empty = { count: 0, waits: 0 };
const hundred = { count: 100, waits: 0 };
const strip: TabProps = {
  active: "draft",
  phases: { draft: empty, preview: empty, stage: empty, production: empty },
  notLiveYet: false,
  onSelect: () => {},
};
const stripArrival = {
  kind: "arrival",
  initial: strip,
  props: {
    ...strip,
    phases: {
      draft: { ...hundred, waits: 12 },
      preview: { ...hundred, waits: 40 },
      stage: hundred,
      production: hundred,
    },
  },
} as const;

const stripFlow = defineFlow(
  { ...workStates, states: [{ id: "scale-strip-100", label: "scale-strip-100" }] },
  { view: WorkTabs, frame: "panel", panel, states: { "scale-strip-100": stripArrival } },
);

const narrowFlow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [{ id: "scale-strip-narrow", label: "scale-strip-narrow" }],
  },
  {
    view: WorkTabs,
    frame: "panel",
    panel,
    sheetWidth: 378,
    states: { "scale-strip-narrow": stripArrival },
  },
);

export default {
  "scale-working-12": stateElement(workingFlow, "scale-working-12"),
  "scale-working-100": stateElement(workingFlow, "scale-working-100"),
  "scale-checked-100": stateElement(workingFlow, "scale-checked-100"),
  "scale-strip-100": stateElement(stripFlow, "scale-strip-100"),
  "scale-strip-narrow": stateElement(narrowFlow, "scale-strip-narrow"),
};
