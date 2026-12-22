/**
 * The Files fold of work no Draft holds yet, where a Draft's sheet lists its files: what its
 * Mate's copy holds so far, as HQ counts it, and the way to its lines, the Code page, which reads
 * the copy live. It lists no file of its own: the copy changes under it, and a list that lagged
 * the Mate would be wrong while it works.
 */
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

import { ReviewSection, type ReviewFoldState } from "./ZeropsReviewSurface";

/** What a Mate's copy holds that no Draft does: its changed files and its commits (HQ's work line). */
export interface CopyHeld {
  readonly files: number;
  readonly commits: number;
}

export function CopyFilesFold({
  held,
  mate,
  fold,
  onOpenCode,
}: {
  readonly held: CopyHeld;
  /** The Mate whose copy it is, by name. */
  readonly mate: string;
  readonly fold: ReviewFoldState;
  /** Opens the Code page at what changed; absent where no conversation of its Mate's can show it. */
  readonly onOpenCode?: (() => void) | undefined;
}) {
  return (
    <ReviewSection fold={fold} title="Files">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Text className="min-w-0" render={<p />} variant="description">
          <span className="text-foreground">
            {WORK_CARD_WORDS.leftHeld(held.files, held.commits)}
          </span>
          {WORK_CARD_WORDS.leftWhere(mate)}
        </Text>
        {onOpenCode === undefined ? null : (
          <Button onClick={onOpenCode} size="sm" variant="secondary">
            Open in Code
          </Button>
        )}
      </div>
    </ReviewSection>
  );
}
