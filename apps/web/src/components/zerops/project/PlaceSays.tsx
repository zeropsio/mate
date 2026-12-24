/**
 * What a calm place row says on the project page, in the words every release surface uses:
 * Production's Live and its version, or the roll back it runs and who made it, and when; Stage's
 * next release, how many changes and who made them. No change's title stands on either: the
 * release's sheet lists them.
 */

import { Badge } from "~/components/ui/badge";
import { InlineButton } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { useOpenNextRelease } from "~/zerops/putLive";
import { useOpenReview } from "~/zerops/review";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import { RELEASE_ROW_WORDS } from "../ZeropsReleaseRows";
import { ReleaseCount } from "../place/ReleaseSummary";
import type { NextReleaseSummary } from "../place/releaseSummary.logic";

/** What production runs, as its row says it: its tag, when, and the release a roll back went to. */
export interface LiveRelease {
  readonly tag: string;
  /** When it went out, in the page's one form (`formatReleaseMoment`). */
  readonly when: string | undefined;
  /** The release a roll back went back to. */
  readonly backTo: string | undefined;
  /** Who made it, as the reader knows them ("you" for themselves). */
  readonly by: string | undefined;
}

export const PLACE_SAYS_WORDS = {
  live: "Live",
  rolledBack: RELEASE_ROW_WORDS.rolledBack,
  by: RELEASE_ROW_WORDS.by,
} as const;

/**
 * Production's words: *Live* (the press that opens the live release's sheet), its version and
 * when; a roll back says what it went back to and who did it, in the row.
 */
export function LiveSays({
  groupId,
  live,
}: {
  readonly groupId: string;
  readonly live: LiveRelease;
}) {
  const openReview = useOpenReview();
  return (
    <>
      <InlineButton
        data-live-door=""
        onClick={(event) => {
          openReview({ kind: "release", groupId, tag: live.tag }, { from: event.currentTarget });
        }}
        tone="muted"
      >
        {PLACE_SAYS_WORDS.live}
      </InlineButton>
      {live.backTo === undefined ? (
        <Chip>{live.tag}</Chip>
      ) : (
        <>
          <Badge tone="warning">{PLACE_SAYS_WORDS.rolledBack}</Badge>
          <Chip>{live.backTo}</Chip>
          {live.by === undefined ? null : (
            <span className="min-w-0 truncate text-muted-foreground">
              {PLACE_SAYS_WORDS.by(live.by)}
            </span>
          )}
        </>
      )}
      {live.when === undefined ? null : (
        // Whole or not at all: beside the strut a time that does not fit wraps below the one line
        // its box shows. The release's sheet, which Live opens, says it too.
        <span className="flex h-lh min-w-0 shrink-10000 flex-wrap overflow-hidden text-muted-foreground tabular-nums">
          <span aria-hidden="true" className="h-lh w-0" />
          <span>{live.when}</span>
        </span>
      )}
    </>
  );
}

/**
 * Stage's words: the release that waits by its name (the press that opens its sheet), how many
 * changes and who made them; Same as Live, with no press, where it runs what Production runs.
 * Nothing while unread.
 */
export function NextReleaseSays({
  groupId,
  summary,
  faces,
}: {
  readonly groupId: string;
  readonly summary: NextReleaseSummary;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}) {
  const openNextRelease = useOpenNextRelease(groupId);
  if (summary.kind === "reading") return null;
  // Nothing waits: its words alone, no door to a release with nothing in it.
  if (summary.kind === "idle")
    return <span className="min-w-0 truncate text-muted-foreground">{summary.words}</span>;
  return (
    <>
      <InlineButton
        data-next-release-door=""
        onClick={(event) => {
          openNextRelease(event.currentTarget);
        }}
        tone="muted"
      >
        {summary.name}
      </InlineButton>
      <ReleaseCount count={summary.count} faces={faces} />
    </>
  );
}
