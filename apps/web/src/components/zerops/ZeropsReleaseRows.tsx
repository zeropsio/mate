import {
  flowVerbKey,
  flowVerbLabel,
  releaseFailureIsOver,
  type FlowReleaseRow,
} from "@t3tools/client-runtime/zerops";
import { RELEASE_DIDNT_GO_LIVE } from "@t3tools/client-runtime/zerops/flow";
import {
  PRODUCTION_RELEASING,
  productionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import { PLACE_STOP } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { OpensSign } from "~/components/ui/opens";
import { Chip } from "~/components/ui/chip";
import { stopInk } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Version } from "~/components/ui/version";
import { cn } from "~/lib/utils";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import { ReleaseCount } from "./place/ReleaseSummary";
import { STATUS_BADGE_TONE } from "./primitives";
import { releaseRowTone } from "./ZeropsProjectRow.logic";

/** What a release's row says it held: how many changes, and the Mates who made them. */
export interface ReleaseRowSummary {
  /** None where its changes were not recorded. */
  readonly count: number | undefined;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}

interface ReleaseRowsProps {
  readonly releases: ReadonlyArray<FlowReleaseRow>;
  /**
   * Every release of the production, newest first, where `releases` lists only the first few: a
   * row reads beside the ones before it (`releaseFailureIsOver`). `releases` where absent.
   */
  readonly every?: ReadonlyArray<FlowReleaseRow> | undefined;
  /** The verbs under way (`flowVerbKey`): a release rolling back holds its verb. */
  readonly pending: ReadonlySet<string>;
  readonly groupId: string;
  /**
   * Opens the roll back's review from the verb pressed, naming the version it goes back to:
   * nothing rolls back from a row (pass 16, R1).
   */
  readonly onRollBack: (tag: string, from: HTMLElement) => void;
  /** Opens a release's own sheet, the one list of what it carried: the row's press. */
  readonly onOpen: (tag: string, from: HTMLElement) => void;
  /** What each release held (`ReleaseRowSummary`). */
  readonly summaryOf: (release: FlowReleaseRow) => ReleaseRowSummary;
  /** The release on its way to production, by its tag: its row says so, as the page's header does. */
  readonly releasing?: string | undefined;
  /**
   * The releases HQ refused before anything of them deployed (`releasesNotDeployed`): their rows
   * say they didn't go live, where one whose build failed says its deploy failed.
   */
  readonly notDeployed?: ReadonlySet<string> | undefined;
  /** When a release was made: the one form every release says its moment in. */
  readonly when: (at: string | undefined) => string | undefined;
  /** Who asked for a release, by their Zerops user id (`FlowReleaseRow.by`); none: unnamed. */
  readonly nameOf?: ((by: string) => string | undefined) | undefined;
}

export const RELEASE_ROW_WORDS = {
  rolledBack: "Rolled back to",
  /** Who asked for a roll back, after the version it went back to. */
  by: (name: string) => `by ${name}`,
} as const;

/**
 * The list the rows stand in: one grid they all share, so the version column is exactly as wide
 * as the longest version and what each held starts on one edge down the list, with the ages in a
 * column of their own at the end. Its container (`@container/releases`) is the caller's card.
 */
export function ReleaseList({ children }: { readonly children: ReactNode }) {
  return <ul className={RELEASE_LIST_CLASS}>{children}</ul>;
}

/**
 * What stands under the rows, on their grid: a quiet verb whose words start where the versions do.
 */
export function ReleaseListFoot({ children }: { readonly children: ReactNode }) {
  return (
    <li className="col-span-full grid min-w-0 grid-cols-subgrid px-3.5 pb-0.5">
      {/* A ghost button's own inset is taken back, so its words keep the column's edge. */}
      <span className="col-span-full -ms-2.5 flex min-w-0 pt-1">{children}</span>
    </li>
  );
}

/**
 * A production's releases, newest first, as its page lists them: one row each — its version, the
 * live one's pill, how many changes it held and who made them (never a title: its sheet lists
 * them), and when; a roll back says what it went back to. A calm release says no word; one that
 * is not calm says its own (Deploy failed, Refused), as a pill while nothing live came after it
 * and quietly once one did. The whole row opens the release's own sheet; the way back to an
 * earlier one shows on the row's hover or focus, and its review asks before anything moves. The
 * rows only: the card around them is the caller's.
 */
export function ZeropsReleaseRows(props: ReleaseRowsProps) {
  return (
    <>
      {props.releases.map((release) => (
        <ReleaseRow {...props} key={`release-${props.groupId}-${release.tag}`} release={release} />
      ))}
    </>
  );
}

function ReleaseRow({
  release,
  releases,
  every = releases,
  groupId,
  pending,
  onRollBack,
  onOpen,
  summaryOf,
  releasing,
  notDeployed,
  when,
  nameOf,
}: ReleaseRowsProps & { readonly release: FlowReleaseRow }) {
  const live = release.standing === "live";
  const tone = releaseRowTone(release);
  const rollingBack = pending.has(flowVerbKey({ kind: "roll-back", groupId, tag: release.tag }));
  const rolledBackBy =
    release.rollbackOf === undefined || release.by === undefined ? undefined : nameOf?.(release.by);
  // What it held: a refused release's reason, a roll back's target and who asked, else how many
  // and who made them.
  const held: ReactNode =
    release.verdict === "refused" && release.detail !== undefined ? (
      <span className="line-clamp-2 min-w-0 text-body pointer-coarse:line-clamp-none text-foreground">
        {release.detail}
      </span>
    ) : release.rollbackOf !== undefined ? (
      <Text className="flex min-w-0 items-center gap-1.5" variant="description">
        {RELEASE_ROW_WORDS.rolledBack}
        <Chip>{release.rollbackOf}</Chip>
        {rolledBackBy === undefined ? null : (
          <span className="truncate">{RELEASE_ROW_WORDS.by(rolledBackBy)}</span>
        )}
      </Text>
    ) : (
      <span className="flex min-w-0 text-body">
        <ReleaseCount {...summaryOf(release)} />
      </span>
    );
  // Only a state that is not calm says its word: Live, Releasing, Didn't go live, Deploy failed,
  // Refused. A failure with a live release after it is history: no pill, its words quiet.
  const pill = live ? (
    <Badge>
      <span className={stopInk(PLACE_STOP.production)}>{release.word}</span>
    </Badge>
  ) : releasing === release.tag && tone === "ok" ? (
    <Badge tone="info">
      {productionStanding({ inFlight: release.tag, rollsBackTo: release.rollbackOf }).label ??
        PRODUCTION_RELEASING}
    </Badge>
  ) : tone === "ok" ? null : releaseFailureIsOver(release, every) ? (
    <Text className="shrink-0 whitespace-nowrap" variant="meta" data-zerops-surface="release-over">
      {RELEASE_DIDNT_GO_LIVE.toLocaleLowerCase()}
    </Text>
  ) : (
    <Badge tone={STATUS_BADGE_TONE[tone]}>
      {notDeployed?.has(release.tag) === true ? RELEASE_DIDNT_GO_LIVE : release.word}
    </Badge>
  );
  return (
    <li
      className="group/release col-span-full grid min-w-0 grid-cols-subgrid rounded-control"
      data-zerops-environment-row="true"
      data-zerops-release={release.tag}
    >
      <div className={cn(RELEASE_ROW_CLASS, "group-hover/release:bg-item-hover")}>
        {/* The whole row opens its release's sheet (`after`); its way back stands over its end. */}
        <InlineButton
          className="after:absolute after:inset-0"
          data-zerops-surface="environment-name"
          onClick={(event) => {
            onOpen(release.tag, event.currentTarget);
          }}
          tone="plain"
        >
          <Version>{release.tag}</Version>
        </InlineButton>
        {/* Under a finger the way back always stands, so these words take the line under it. */}
        <span className="flex min-w-0 items-center gap-2.5 pointer-coarse:order-last pointer-coarse:col-span-full pointer-coarse:flex-wrap pointer-coarse:gap-y-1">
          {pill}
          {held}
        </span>
        {/* Under a finger: the age, the way back, the sign, side by side. */}
        <span className="flex items-center justify-end gap-2 pointer-coarse:col-span-2">
          <span
            className={cn(
              "text-caption whitespace-nowrap text-muted-foreground/80 tabular-nums",
              release.rollBack &&
                "transition-opacity duration-150 motion-reduce:transition-none pointer-fine:group-focus-within/release:opacity-0 pointer-fine:group-hover/release:opacity-0",
              rollingBack && "opacity-0",
            )}
          >
            {when(release.taggedAt)}
          </span>
          {release.rollBack ? (
            // The way back takes the age's place where the row is pointed at or focused, and stays
            // while it runs. It stands before the row's sign on the row's own ground; reached by
            // Tab like any button.
            <span
              className={cn(
                "absolute inset-y-0 end-9 z-10 flex items-center bg-card transition-opacity duration-150 motion-reduce:transition-none pointer-coarse:static pointer-coarse:bg-transparent",
                !rollingBack &&
                  // A touch screen points at nothing and an iPhone's tap focuses no row: there it
                  // always stands.
                  "pointer-events-none opacity-0 group-focus-within/release:pointer-events-auto group-focus-within/release:opacity-100 group-hover/release:pointer-events-auto group-hover/release:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
              )}
              data-zerops-surface="release-roll-back"
            >
              <span className="flex h-full items-center bg-item-hover ps-3 pointer-coarse:bg-transparent pointer-coarse:p-0">
                <Button
                  disabled={rollingBack}
                  onClick={(event) => {
                    onRollBack(release.tag, event.currentTarget);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {rollingBack ? flowVerbLabel("roll-back", true) : `Roll back to ${release.tag}`}
                </Button>
              </span>
            </span>
          ) : null}
          <OpensSign />
        </span>
      </div>
    </li>
  );
}

/**
 * The rows' shared grid: the version in a column as wide as the longest of them, its state and
 * what it held, then when.
 */
const RELEASE_LIST_CLASS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1 p-0";

/**
 * A release row on the list's columns; its way back stands over its end (`relative`). One size
 * for the whole row, so its version reads at the size of what it held, never the larger.
 */
const RELEASE_ROW_CLASS =
  "relative col-span-full grid min-w-0 grid-cols-subgrid items-center rounded-control px-3.5 py-2 text-body";
