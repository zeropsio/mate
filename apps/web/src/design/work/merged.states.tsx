import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const picture = new URL("./stage-preview.htm?no-inline", import.meta.url);
const environmentId = EnvironmentId.make("work-design");

function MergedWork({ groupId, state }: { readonly groupId: string; readonly state: string }) {
  const threadRef = { environmentId, threadId: ThreadId.make(state) };
  return (
    <ZeropsReviewProvider conversation={{ groupId, threadRef }}>
      <WorkPage target={{ groupId, tab: "stage" }} threadRef={threadRef} />
    </ZeropsReviewProvider>
  );
}

interface MergedState {
  readonly count: number;
  readonly production?: boolean;
  readonly stage?: boolean;
  readonly building?: boolean;
  readonly mineCount?: number;
  readonly offerCount?: number;
}

const cases: Readonly<Record<string, MergedState>> = {
  "merged-none": { count: 0, stage: false },
  "merged-2": { count: 2 },
  "merged-30": { count: 30 },
  "merged-100": { count: 100 },
  "merged-prod-2": { count: 3, production: true, offerCount: 2 },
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
    view: MergedWork,
    frame: "panel",
    sheetWidth: 435,
    panel: { kind: "work", mate: undefined },
    states: Object.fromEntries(
      entries.map(([id, { count, production = false, stage = true, ...merge }]) => {
        const { app, evidence } = workFixture(
          { stage: count, production: production ? 1 : 0 },
          {
            production,
            stage,
            arriveAfterPaint: id === "merged-prod-2",
            merge: { picture, ...merge },
          },
        );
        return [
          id,
          {
            kind: "evidence",
            props: {
              groupId: app.id,
              state: id,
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
