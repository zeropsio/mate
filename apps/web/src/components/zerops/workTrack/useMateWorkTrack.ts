/**
 * The project as a Mate's top-bar track reads it, from the reads the project's pages and the
 * Mate's Code page already hold: its places, its changes and its next release
 * (`useApplicationPlaces`, `pageChanges`), the line drawn for this Mate (`mateLineInput`,
 * `projectLine`), and Preview addresses from the shared address projection.
 */
import type { MateTintId } from "@t3tools/shared/brand";
import { useMemo } from "react";

import { toastManager } from "~/lib/toasts";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import type { useZeropsMateStanding } from "~/zerops/useZeropsMateNextStep";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { mateLineInput } from "../matePanels.logic";
import { pageChanges } from "../project/projectPage.logic";
import { nextReleaseView } from "../system/NextRelease.logic";
import { lineStage, projectLine } from "../system/projectLine.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import type { MateWorkTrack } from "./WorkTrack";

export function useMateWorkTrack(
  mate:
    | {
        readonly projectId: string;
        readonly groupId: string;
        readonly tint: MateTintId | undefined;
        readonly name: string;
      }
    | undefined,
  /** Some of its changes wait on the reader: their beads wear the ring. */
  waits: boolean,
  {
    changes: previewChanges,
    hqLive,
    orgId,
  }: Pick<ReturnType<typeof useZeropsMateStanding>, "changes" | "hqLive" | "orgId">,
): MateWorkTrack {
  const groupId = mate?.groupId;
  const application = useApplicationPlaces(groupId ?? "");
  const { places, next, groupFlow, flow } = application;
  const { addresses, previewSitesByMate } = useApplicationAddresses(groupId ?? "", application);
  const projectId = mate?.projectId;
  const previews = projectId === undefined ? undefined : previewSitesByMate.get(projectId);
  const tint = mate?.tint;
  const mateName = mate?.name;
  const operations = useAccountOperationsOptional();
  const onStop = useMemo<MateWorkTrack["onStop"]>(() => {
    if (groupId === undefined || operations === null || orgId === null || !hqLive) return undefined;
    return async ({ repository: repo, number }, pin) => {
      const title = "Could not stop";
      try {
        const { progress, evidence } = await operations.submit({
          kind: "stop-preview-build",
          link: { appId: groupId, repo, number },
          orgId,
          ...pin,
        });
        const trouble = writeTrouble(progress, evidence);
        if (trouble !== null) toastManager.add({ type: "error", title, description: trouble });
      } catch {
        toastManager.add({ type: "error", title });
      }
    };
  }, [groupId, hqLive, operations, orgId]);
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
    const stage = lineStage(line);
    const environment = flow.environmentInputs.find(
      ({ target }) => target.kind === "zerops" && target.projectId === stage.stop?.id,
    );
    return {
      line: projectLine(line),
      project: {
        mine: projectId,
        stage: stage.line,
        stageDeploys:
          environment === undefined
            ? undefined
            : {
                merged: flow.merged,
                jobs: environment.services.flatMap(({ deploy }) =>
                  deploy === undefined ? [] : [deploy.latest],
                ),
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
      previewRead: mateName === undefined ? undefined : { mateName, changes: previewChanges },
      onStop,
      onRelease,
    }),
    [addresses, mateName, onRelease, onStop, previewChanges, previews, projectId, read],
  );
}
