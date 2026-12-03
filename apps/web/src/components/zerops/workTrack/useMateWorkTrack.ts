import { useMemo } from "react";

import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useZeropsMateStanding } from "~/zerops/useZeropsMateNextStep";

import { pageChanges } from "../project/projectPage.logic";
import { nextReleaseView } from "../system/NextRelease.logic";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { workTrack } from "./workTrack.logic";

/** The build and failure marks that the Work bubble takes from the Mate's track. */
export function useMateWorkTrack(mate: ZeropsMateIdentity, groupId: string) {
  const { rows, inventory } = useZeropsMateStanding(mate, "pill");
  const { places, next, groupFlow, flow } = useApplicationPlaces(groupId);
  const projectId = mate.projectId;

  return useMemo(() => {
    const mainStage = flow?.ladder.mainStages.find((stage) => stage.target?.kind === "zerops");
    const deploys = flow?.stageEnvironments.find(({ id }) => id === mainStage?.id);
    return workTrack({
      rows,
      notDraftYet: inventory !== undefined,
      project:
        projectId === undefined || groupFlow === undefined || flow?.changesKnown !== true
          ? undefined
          : {
              mine: projectId,
              ladder: flow.ladder,
              stage:
                mainStage === undefined
                  ? undefined
                  : {
                      place: places.find((place) => place.projectId === mainStage.id),
                      deploys:
                        deploys === undefined
                          ? undefined
                          : { merged: flow.merged, environment: deploys },
                    },
              production:
                groupFlow.production.kind === "absent"
                  ? undefined
                  : places.find((place) => place.kind === "production"),
              changes: pageChanges({ flow: groupFlow, read: flow }),
              release: next === null ? { kind: "none" } : nextReleaseView(next),
            },
    });
  }, [flow, groupFlow, inventory, next, places, projectId, rows]);
}
