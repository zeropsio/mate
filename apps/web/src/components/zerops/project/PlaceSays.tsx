/**
 * What a calm place row says on the project page, in the words every release surface uses:
 * Production's Live and its version, or the roll back it runs and who made it, and when; Stage's
 * next release, how many changes and who made them; with no Stage, the next release's own row,
 * whose press opens its sheet. No change's title stands on any of them: the release's sheet lists
 * them.
 */
import { LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronRightIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { InlineButton } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { cn } from "~/lib/utils";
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
  /** The next release's dot where no Stage runs it. */
  notRunning: "Nothing runs it before it goes live",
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
        <span className="min-w-0 shrink-2 truncate text-muted-foreground tabular-nums">
          {live.when}
        </span>
      )}
    </>
  );
}

/**
 * Stage's words: *Next release* (the press that opens its sheet), how many changes and who made
 * them; Same as Live where it runs what Production runs. Nothing while unread.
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
  return (
    <>
      <InlineButton
        data-next-release-door=""
        onClick={(event) => {
          openNextRelease(event.currentTarget);
        }}
        tone="muted"
      >
        {summary.kind === "waits" ? summary.name : LINK_WORDS.next}
      </InlineButton>
      {summary.kind === "idle" ? (
        <span className="min-w-0 truncate text-muted-foreground">{summary.words}</span>
      ) : (
        <ReleaseCount count={summary.count} faces={faces} />
      )}
    </>
  );
}

/**
 * The next release where the application has no Stage to run it: one row, its name, how many
 * changes and who made them, the whole row the press that opens its sheet. No tile: nothing runs
 * the release before it goes live. With nothing waiting it says so and opens nothing.
 */
export function NextReleaseRow({
  groupId,
  summary,
  faces,
}: {
  readonly groupId: string;
  readonly summary: Exclude<NextReleaseSummary, { kind: "reading" }>;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}) {
  const openNextRelease = useOpenNextRelease(groupId);
  const waits = summary.kind === "waits";
  const name = waits ? summary.name : LINK_WORDS.next;
  return (
    <div
      className={cn(
        "relative flex min-h-8 min-w-0 items-center gap-x-2 rounded-control text-body",
        // Its name's press covers the row, which answers the pointer as a list's row does.
        waits &&
          "-mx-2 px-2 transition-colors duration-150 has-[[data-next-release-door]:focus-visible]:bg-item-hover has-[[data-next-release-door]:hover]:bg-item-hover motion-reduce:transition-none",
      )}
      data-zerops-next-release-row={summary.kind}
    >
      {/* Nothing runs it: its dot is hollow. */}
      <Badge aria-label={PLACE_SAYS_WORDS.notRunning} dot hollow tone="neutral" />
      {waits ? (
        <InlineButton
          className="after:absolute after:inset-0"
          data-next-release-door=""
          onClick={(event) => {
            openNextRelease(event.currentTarget);
          }}
          tone="plain"
        >
          {name}
        </InlineButton>
      ) : (
        <span className="shrink-0 font-medium text-foreground">{name}</span>
      )}
      {summary.kind === "idle" ? (
        <span className="min-w-0 truncate text-muted-foreground">{summary.words}</span>
      ) : (
        <ReleaseCount count={summary.count} faces={faces} />
      )}
      {waits ? (
        <ChevronRightIcon
          aria-hidden="true"
          className="ms-auto size-4 shrink-0 text-muted-foreground"
        />
      ) : null}
    </div>
  );
}
