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

const panel = { kind: "work", mate: undefined } as const;
const { account, ...workingEvidence } = working.evidence;
const workingFlow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [{ id: "scale-working-100", label: "scale-working-100" }],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel,
    states: {
      "scale-working-100": {
        kind: "evidence",
        props: {
          target: { groupId: working.app.id, tab: "draft" },
          threadRef: {
            environmentId: EnvironmentId.make("work-design"),
            threadId: ThreadId.make("scale-working-100"),
          },
        },
        evidence: {
          ...workingEvidence,
          workMine: { groupId: working.app.id, mine: false },
          ...(account === undefined
            ? {}
            : { account: { ...account, commits: [], arriving: account.commits } }),
        },
      },
    },
  },
);

type TabProps = ComponentProps<typeof WorkTabs>;
const empty = { count: 0, waits: 0, items: { length: 0 } };
const hundred = { count: 100, waits: 0, items: { length: 100 } };
const strip: TabProps = {
  active: "draft",
  phases: { draft: empty, preview: empty, stage: empty, production: empty },
  notLiveYet: false,
  onSelect: () => {},
};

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
    states: {
      "scale-strip-narrow": {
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
      },
    },
  },
);

export default {
  "scale-working-100": stateElement(workingFlow, "scale-working-100"),
  "scale-strip-narrow": stateElement(narrowFlow, "scale-strip-narrow"),
};
