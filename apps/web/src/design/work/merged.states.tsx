import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import { WorkPage } from "~/components/zerops/work/WorkPage";

import { defineFlow, stateElement } from "../mount";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const picture = new URL("./stage-preview.htm?no-inline", import.meta.url);
const environmentId = EnvironmentId.make("work-design");

function MergedWork({
  groupId,
  state,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly state: string;
  readonly mateProjectId?: string | undefined;
}) {
  const threadRef = { environmentId, threadId: ThreadId.make(state) };
  return (
    <ZeropsReviewProvider conversation={{ groupId, threadRef }}>
      <WorkPage
        mateProjectId={mateProjectId}
        target={{ groupId, tab: "stage" }}
        threadRef={threadRef}
      />
    </ZeropsReviewProvider>
  );
}

interface MergedState {
  readonly count: number;
  readonly production?: boolean;
  readonly stage?: boolean;
  readonly building?: boolean;
  readonly offerCount?: number;
  readonly mateScoped?: boolean;
  readonly releaseUnrecorded?: boolean;
}

const cases: Readonly<Record<string, MergedState>> = {
  "merged-none": { count: 0, production: true },
  "merged-other-mates": { count: 1, production: true, mateScoped: true },
  "merged-2": { count: 2 },
  "merged-30": { count: 30 },
  "merged-100": { count: 100 },
  "merged-prod-2": { count: 3, production: true, offerCount: 2 },
  "merged-prod-30": { count: 30, production: true },
  "merged-prod-100": { count: 100, production: true },
  "merged-building": { count: 2, building: true },
  "merged-stage-different": { count: 1, production: true, offerCount: 0 },
  "merged-stage-unknown": { count: 1, production: true, offerCount: 0, releaseUnrecorded: true },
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
      entries.map(
        ([id, { count, production = false, stage = true, mateScoped = false, ...merge }]) => {
          const { app, evidence, mates } = workFixture(
            { stage: count, production: production ? 1 : 0 },
            {
              production,
              stage,
              arriveAfterPaint: id === "merged-prod-2" || id === "merged-none" || mateScoped,
              merge: { picture, ...merge, ...(mateScoped ? { mineCount: 0 } : {}) },
            },
          );
          return [
            id,
            {
              kind: "evidence",
              props: {
                groupId: app.id,
                state: id,
                mateProjectId: mateScoped ? mates[0]?.projectId : undefined,
              },
              evidence,
            } as const,
          ];
        },
      ),
    ),
  },
);

export default Object.fromEntries(entries.map(([id]) => [id, stateElement(flow, id)]));
