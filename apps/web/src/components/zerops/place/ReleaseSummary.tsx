/**
 * A release summed up where it stands (a place row, Production's page, its list of releases): how
 * many changes, and the faces of the Mates who made them (`FaceStack`), never one of its titles.
 */
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace } from "../primitives/MateFace";
import { changesWords, faceFold } from "./releaseSummary.logic";

/**
 * Who made a release's changes: at most three faces, overlapping, then "+N"; their names are its
 * label. Nothing where no Mate made one.
 */
export function FaceStack({ faces }: { readonly faces: ReadonlyArray<ZeropsReviewMate> }) {
  if (faces.length === 0) return null;
  const { shown, more } = faceFold(faces);
  const names = faces.map(({ name }) => name).join(", ");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={names}
            className="flex shrink-0 items-center gap-1"
            data-zerops-face-stack=""
            role="img"
          />
        }
      >
        <span aria-hidden="true" className="flex items-center -space-x-1">
          {shown.map((face) => (
            <MateFace
              key={face.mateProjectId}
              shape={face.shape}
              size={16}
              state="idle"
              tint={face.tint}
            />
          ))}
        </span>
        {more === 0 ? null : (
          <Text aria-hidden="true" variant="meta">
            +{more}
          </Text>
        )}
      </TooltipTrigger>
      <TooltipPopup>{names}</TooltipPopup>
    </Tooltip>
  );
}

/** "15 changes" and who made them; `count` none where HQ does not count them. */
export function ReleaseCount({
  count,
  faces,
}: {
  readonly count: number | undefined;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}) {
  return (
    // One line tall: on a line too narrow for both the count stays whole and the faces fall out of sight.
    <span
      className="flex max-h-[1lh] min-w-0 flex-wrap items-center gap-x-1.5 overflow-hidden"
      data-zerops-release-count=""
    >
      {count === undefined ? null : (
        <span className="min-w-0 truncate text-muted-foreground">{changesWords(count)}</span>
      )}
      <FaceStack faces={faces} />
    </span>
  );
}
