/**
 * What waits for the reader before it reaches a Stage, as the first row of its list: the changes,
 * by how many and who made them, unfolding to each one. Production's next release is its list's
 * own row (`NextReleaseRow`).
 */
import { SquareKanbanIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { useIsMobile } from "~/hooks/useMediaQuery";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { PageRow, RowUnfolds } from "~/components/settingsNext/pageRows";

import { FaceStack } from "./ReleaseSummary";

/**
 * The changes that wait for the reader before they reach a Stage: how many and who made them, its
 * press opening the first; the row unfolds to each one, each opening its own review.
 */
export function PlaceChangesWait({
  title,
  faces,
  onReview,
  children,
}: {
  /** "6 changes wait for you" (`stageNextTitle`). */
  readonly title: string;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
  /** Opens the first one's review, from the press. */
  readonly onReview: (from: HTMLElement) => void;
  /** Each change's own row. */
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const phone = useIsMobile();
  const review = (
    <Button
      onClick={(event) => {
        onReview(event.currentTarget);
      }}
      size="sm"
    >
      Review
    </Button>
  );
  return (
    <>
      <PageRow
        end={
          <>
            {phone ? null : <FaceStack faces={faces} />}
            {phone ? null : review}
            <span className={open ? "rotate-180" : undefined}>
              <RowUnfolds />
            </span>
          </>
        }
        fix={phone ? review : undefined}
        line={phone && faces.length > 0 ? <FaceStack faces={faces} /> : undefined}
        lead={
          <LogoTile>
            <SquareKanbanIcon />
          </LogoTile>
        }
        onPress={() => setOpen(!open)}
        title={title}
      />
      {open ? children : null}
    </>
  );
}
