/**
 * The project as a Mate's top-bar track reads it, from the reads the project's pages and the
 * Mate's Code page already hold: its places, its changes and its next release
 * (`useApplicationPlaces`, `pageChanges`), the line drawn for this Mate (`mateLineInput`,
 * `projectLine`), and the Mate's Previews as Sites says them (`useMatePreviews`).
 */
import type { MateStandingLine } from "@t3tools/client-runtime/zerops";
import type { MateTintId } from "@t3tools/shared/brand";
import { useCallback, useMemo } from "react";

import { mateLineInput } from "../matePanels.logic";
import { pageChanges } from "../project/projectPage.logic";
import { nextReleaseView } from "../system/NextRelease.logic";
import { lineStage, projectLine } from "../system/projectLine.logic";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { isPreviewOf } from "../SidebarProjectSites.logic";
import { useMatePreviews } from "../useYourAppHas";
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
  const { places, next, groupFlow, flow } = useApplicationPlaces(mate?.groupId ?? "");
  const previews = useMatePreviews(mate);
  const projectId = mate?.projectId;
  const tint = mate?.tint;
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
    return {
      line: projectLine(line),
      project: {
        mine: projectId,
        stage: lineStage(line).line,
        production:
          groupFlow.production.kind === "absent"
            ? undefined
            : places.find((place) => place.kind === "production"),
        changes,
        release: next === null ? ({ kind: "none" } as const) : nextReleaseView(next),
      },
    };
  }, [flow, groupFlow, next, places, projectId, tint, waits]);
  const previewOf = useCallback(
    (row: Pick<MateStandingLine, "repository" | "number">) => {
      const runs = previews.find(
        (preview) =>
          isPreviewOf(preview, row.repository, row.number, preview.observation?.version) &&
          preview.url !== undefined,
      );
      return runs?.url === undefined || runs.host === undefined
        ? undefined
        : { host: runs.host, url: runs.url };
    },
    [previews],
  );
  const workOnPreview = useCallback(
    (row: MateStandingLine) =>
      row.kind === "draft" &&
      previews.some((preview) => isPreviewOf(preview, row.repository, row.number)),
    [previews],
  );
  const onRelease = next?.release.onReview;
  return useMemo(
    () => ({
      project: read?.project,
      line: read?.line,
      previewOf,
      workOnPreview,
      onRelease,
    }),
    [onRelease, previewOf, read, workOnPreview],
  );
}
