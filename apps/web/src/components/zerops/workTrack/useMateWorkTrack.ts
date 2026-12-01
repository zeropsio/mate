/**
 * The project as a Mate's top-bar track reads it, from the reads the project's pages and the
 * Mate's Code page already hold: its places, its changes and its next release
 * (`useApplicationPlaces`, `pageChanges`), the line drawn for this Mate (`mateLineInput`,
 * `projectLine`), and Preview addresses from the shared address projection.
 */
import type { MateTintId } from "@t3tools/shared/brand";
import { useMemo } from "react";

import { useStopPreviewBuild } from "~/zerops/useStopPreviewBuild";
import { mateLineInput } from "../matePanels.logic";
import { pageChanges } from "../project/projectPage.logic";
import { nextReleaseView } from "../system/NextRelease.logic";
import { projectLine } from "../system/projectLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import type { MateWorkTrack } from "./WorkTrack";

export function useMateWorkTrack(
  mate:
    | {
        readonly projectId: string;
        readonly groupId: string;
        readonly tint: MateTintId | undefined;
      }
    | undefined,
  /** Some of its changes wait on the reader: their beads wear the ring. */
  waits: boolean,
): MateWorkTrack {
  const groupId = mate?.groupId;
  const application = useApplicationPlaces(groupId ?? "");
  const { places, next, groupFlow, flow } = application;
  const { addresses, previewSitesByMate } = useApplicationAddresses(groupId ?? "", application);
  const projectId = mate?.projectId;
  const previews = projectId === undefined ? undefined : previewSitesByMate.get(projectId);
  const tint = mate?.tint;
  const stop = useStopPreviewBuild();
  const onStop = useMemo<MateWorkTrack["onStop"]>(() => {
    if (groupId === undefined || stop === undefined) return undefined;
    return ({ repository: repo, number }, pin) => stop({ appId: groupId, repo, number }, pin);
  }, [groupId, stop]);
  const read = useMemo(() => {
    if (projectId === undefined || groupFlow === undefined || flow?.changesKnown !== true)
      return undefined;
    const changes = pageChanges({ flow: groupFlow, read: flow });
    const line = mateLineInput({
      flow: groupFlow,
      places,
      changes,
      next,
      mate: { projectId, tint },
      waits,
    });
    const mainStage = flow.ladder.mainStages.find((stage) => stage.target?.kind === "zerops");
    const deploys = flow.stageEnvironments.find(({ id }) => id === mainStage?.id);
    return {
      line: projectLine(line),
      project: {
        mine: projectId,
        stage:
          mainStage === undefined
            ? undefined
            : {
                place: places.find((place) => place.projectId === mainStage.id),
                deploys:
                  deploys === undefined ? undefined : { merged: flow.merged, jobs: deploys.jobs },
              },
        production:
          groupFlow.production.kind === "absent"
            ? undefined
            : places.find((place) => place.kind === "production"),
        changes,
        release: next === null ? ({ kind: "none" } as const) : nextReleaseView(next),
      },
    };
  }, [flow, groupFlow, next, places, projectId, tint, waits]);
  const onRelease = next?.release.onReview;
  return useMemo(
    () => ({
      project: read?.project,
      line: read?.line,
      previews,
      previewAddresses: addresses.filter(
        (address) => address.kind === "preview" && address.mate?.projectId === projectId,
      ),
      onStop,
      onRelease,
    }),
    [addresses, onRelease, onStop, previews, projectId, read],
  );
}
