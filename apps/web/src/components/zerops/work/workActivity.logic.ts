import type { AppWorkRow } from "@t3tools/client-runtime/data";
import type { StandingReader } from "@t3tools/client-runtime/zerops";
import { workStep } from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import type { WorkActivity } from "./ActivityLine";
import { workMoment } from "./workTime";

interface WorkStandingEvidence {
  readonly row?: AppWorkRow | undefined;
  readonly reading?: boolean | undefined;
  readonly activity?: WorkActivity | undefined;
}

/** A named read supplies the same standing for the chat result and the Work detail. */
export function workChangeStanding(
  change: HqChange | HqNavigationChange,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
  { row, reading, activity }: WorkStandingEvidence = {},
) {
  const missingVerdict =
    row === undefined && change.work == null && change.standing?.change?.kind === "merged";
  const step = workStep(
    {
      ...row,
      ...(missingVerdict ? { state: "unknown" } : {}),
      changeEvidence: change,
      acceptedMoment: workMoment(row?.acceptedAt ?? change.acceptedVersion?.acceptedAt),
    },
    {},
    reader,
  );
  const words = step.word || (reading ? "Reading work status…" : "");
  return {
    words,
    ...(step.tone === "quiet"
      ? {}
      : {
          activity: {
            ...activity,
            tone: step.tone,
            words,
            failure: row?.failed[0],
            reason: activity?.reason,
          },
        }),
  };
}
