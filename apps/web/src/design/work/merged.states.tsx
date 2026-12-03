import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const picture = new URL("./stage-preview.htm?no-inline", import.meta.url);
const threadRef = {
  environmentId: EnvironmentId.make("fixture-merged-work"),
  threadId: ThreadId.make("fixture-merged-work"),
};
interface MergedState {
  readonly count: number;
  readonly production?: boolean;
  readonly stage?: boolean;
  readonly building?: boolean;
  readonly mineCount?: number;
}

const cases: Readonly<Record<string, MergedState>> = {
  "merged-none": { count: 0, stage: false },
  "merged-2": { count: 2 },
  "merged-30": { count: 30 },
  "merged-100": { count: 100 },
  "merged-prod-2": { count: 2, production: true },
  "merged-prod-30": { count: 30, production: true },
  "merged-prod-100": { count: 100, production: true },
  "merged-building": { count: 2, building: true },
  "merged-mine-100": { count: 100, production: true, mineCount: 9 },
};
const entries = Object.entries(cases);
const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "merged-none", label: "merged-none" },
      ...entries.flatMap(([id]) => (id === "merged-none" ? [] : [{ id, label: id }])),
    ],
  },
  {
    view: WorkPage,
    frame: "panel",
    panel: { kind: "work", mate: undefined },
    states: Object.fromEntries(
      entries.map(([id, { count, production = false, stage = true, ...merge }]) => {
        const { app, evidence } = workFixture(
          { stage: count, production: production ? 1 : 0 },
          { production, stage, merge: { picture, ...merge } },
        );
        return [
          id,
          {
            kind: "evidence",
            props: {
              target: { groupId: app.id, tab: "stage" },
              threadRef,
            },
            evidence: {
              ...evidence,
              workMine: { groupId: app.id, mine: merge.mineCount !== undefined },
            },
          } as const,
        ];
      }),
    ),
  },
);

export default Object.fromEntries(entries.map(([id]) => [id, stateElement(flow, id)]));
