/**
 * A place's one list, Releases on Production and Deploys on a Stage: on top what comes next or is
 * wrong, each with its press (`top`); then what runs, its mark green and the app's buttons under it;
 * then what ran, three rows in all, and the rest behind *N earlier*, which unfolds. Each row is a
 * `PageRow`; the rows of what ran are built here, over what the place's work reads (`PlaceWork`).
 */
import {
  flowVerbKey,
  flowVerbLabel,
  RELEASE_DIDNT_GO_LIVE,
  releaseFailureIsOver,
  releaseMoment,
  type FlowPullRequest,
  type FlowReleaseRow,
} from "@t3tools/client-runtime/zerops";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { useState, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { ChangeSiteTiles } from "~/components/zerops/addresses/ChangeSiteTiles";
import { useGitLinkProps } from "~/components/zerops/gitBrowser/GitBrowserLink";
import { FaceStack } from "~/components/zerops/place/ReleaseSummary";
import { usePlaceSites } from "~/components/zerops/place/PlaceSites";
import { ChangeAge } from "~/components/zerops/system/ChangeFacts";
import { RELEASE_ROW_WORDS } from "~/components/zerops/ZeropsReleaseRows";
import { releaseRowTone } from "~/components/zerops/ZeropsProjectRow.logic";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import type { StageDeployRow } from "~/zerops/stage.logic";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import { PageRow, PageRows, RowOpens, RowSeat, RowUnfolds } from "../pageRows";

/** What ran, before its first rows are read and once they are. */
export type PlaceRunsRead =
  | { readonly kind: "reading" }
  | {
      readonly kind: "rows";
      /** Newest first, each keyed. */
      readonly rows: ReadonlyArray<ReactElement>;
      /** The one row a place with none of them says instead. */
      readonly empty?: ReactElement | undefined;
      /** After the last row, once the earlier ones show: where the rest of its history is read. */
      readonly tail?: ReactElement | undefined;
    };

/** Rows of what ran before *N earlier*; one more than that is listed too: a row to show one row is no shorter than the row. */
const RUNS_SHOWN = 3;

export function PlaceRuns({
  title,
  top,
  runs,
}: {
  readonly title: string;
  /** What comes next or is wrong, each a row with its press. */
  readonly top: ReadonlyArray<ReactElement>;
  readonly runs: PlaceRunsRead | undefined;
}) {
  const [all, setAll] = useState(false);
  const rows = runs?.kind === "rows" ? runs.rows : [];
  const earlier = rows.length > RUNS_SHOWN + 1 ? rows.length - RUNS_SHOWN : 0;
  const shown = all || earlier === 0 ? rows : rows.slice(0, RUNS_SHOWN);
  const empty = runs?.kind === "rows" && rows.length === 0 ? runs.empty : undefined;
  const tail = runs?.kind === "rows" && (all || earlier === 0) ? runs.tail : undefined;
  if (top.length === 0 && runs?.kind !== "reading" && shown.length === 0 && empty === undefined)
    return null;
  return (
    <Section data-place-runs="" title={title}>
      <PageRows>
        {top}
        {runs?.kind === "reading" ? (
          <Loading count={2} label={`Reading ${title.toLowerCase()}`} shape="rows" />
        ) : null}
        {shown}
        {empty}
        {earlier === 0 || all ? null : (
          <PageRow
            end={<RowUnfolds />}
            lead={<RowSeat />}
            onPress={() => setAll(true)}
            title={<span className="text-muted-foreground">{`${String(earlier)} earlier`}</span>}
          />
        )}
        {tail}
      </PageRows>
    </Section>
  );
}

/** A row's mark where nothing under it says how it stands: green while it runs, red where it failed, an empty seat for what ran. */
export function RunMark({
  tone,
}: {
  readonly tone?: "success" | "warning" | "danger" | "hollow" | undefined;
}) {
  return (
    <RowSeat>
      {tone === undefined ? null : tone === "hollow" ? <Dot hollow /> : <Dot tone={tone} />}
    </RowSeat>
  );
}

/** Why something failed: the one red line, on a release, a deploy or the place. */
export function FailedWords({ children }: { readonly children: ReactNode }) {
  return <span className="text-status-failed-text">{children}</span>;
}

/**
 * On a phone what a row says beside its title (who made it, when) stands under it, the title
 * taking the row's width, before what the row says besides.
 */
function UnderTitle({
  faces,
  when,
  line,
}: {
  readonly faces: ReactNode;
  readonly when: string | undefined;
  readonly line?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2">
      {faces}
      {when === undefined ? null : <span>{when}</span>}
      {line === undefined || line === null ? null : <span className="min-w-0">{line}</span>}
    </span>
  );
}

/** The time at a row's end, on one edge down the list. */
function RowWhen({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="min-w-12 text-end whitespace-nowrap" render={<span />} variant="meta">
      {children}
    </Text>
  );
}

/** What runs here opens from its own buttons, under the row of what runs: one line, the main part first. */
export function PlaceRunTiles({
  groupId,
  environmentId,
}: {
  readonly groupId: string;
  /** The place's HQ environment. */
  readonly environmentId: string;
}) {
  const sites = usePlaceSites(groupId, environmentId);
  // While they are read, a tile's room, so the list does not grow when they land.
  if (sites === undefined) return <span aria-hidden="true" className="flex h-8" />;
  return sites.changed.length === 0 ? null : (
    <ChangeSiteTiles oneLine parts={sites.changed} place={sites.place} />
  );
}

/** What a release's row says it held: the Mates who made its changes. */
export interface ReleaseRunSummary {
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}

/**
 * One release of Production's list: its version; under it a roll back's version and who asked, a
 * refused release's reason or one that did not go live, in red while nothing live came after it;
 * who made its changes and when at its end. The live one is marked green and holds the app's
 * buttons. The row opens the release's own sheet; an earlier one's way back stands at its end
 * under the pointer or focus, and while it runs.
 */
export function ReleaseRunRow({
  release,
  every,
  groupId,
  pending,
  summary,
  when,
  nameOf,
  onOpen,
  onRollBack,
  backTo,
  below,
}: {
  readonly release: FlowReleaseRow;
  /** Every release, newest first: a failure is over once a live one came after it. */
  readonly every: ReadonlyArray<FlowReleaseRow>;
  readonly groupId: string;
  /** The verbs under way (`flowVerbKey`): a release rolling back holds its press. */
  readonly pending: ReadonlySet<string>;
  readonly summary: ReleaseRunSummary;
  readonly when: (at: string | undefined) => string | undefined;
  readonly nameOf: ((by: string) => string | undefined) | undefined;
  readonly onOpen: (tag: string, from: HTMLElement) => void;
  readonly onRollBack: (tag: string, from: HTMLElement) => void;
  /** Production may go back to it (`rollBackTags`). */
  readonly backTo: boolean;
  /** The live release's: the app's buttons. */
  readonly below?: ReactNode;
}) {
  const live = release.standing === "live";
  const tone = releaseRowTone(release);
  const over = tone !== "ok" && releaseFailureIsOver(release, every);
  const rollingBack = pending.has(flowVerbKey({ kind: "roll-back", groupId, tag: release.tag }));
  const rolledBackBy =
    release.rollbackOf === undefined || release.by === undefined ? undefined : nameOf?.(release.by);
  const failedWord = tone === "failed" ? RELEASE_DIDNT_GO_LIVE : release.word;
  const phone = useIsMobile();
  const moment = when(releaseMoment(release));
  const line =
    release.verdict === "refused" && release.detail !== undefined ? (
      over ? (
        release.detail
      ) : (
        <FailedWords>{release.detail}</FailedWords>
      )
    ) : release.rollbackOf !== undefined ? (
      [
        `${RELEASE_ROW_WORDS.rolledBack} ${release.rollbackOf}`,
        rolledBackBy === undefined ? undefined : RELEASE_ROW_WORDS.by(rolledBackBy),
      ]
        .filter((part) => part !== undefined)
        .join(" ")
    ) : live || tone === "ok" ? (
      release.leftByHand
    ) : over ? (
      failedWord.toLocaleLowerCase()
    ) : (
      <FailedWords>{release.word}</FailedWords>
    );
  return (
    <div className="group/release" data-zerops-release={release.tag}>
      <PageRow
        below={below}
        end={
          // On a phone its way back is its sheet's, which the row opens: the row stays clean.
          phone ? (
            <RowOpens />
          ) : (
            <>
              <FaceStack faces={summary.faces} />
              <span className="relative flex items-center justify-end">
                <span
                  className={cn(
                    backTo &&
                      "transition-opacity duration-150 motion-reduce:transition-none pointer-fine:group-focus-within/release:opacity-0 pointer-fine:group-hover/release:opacity-0",
                    rollingBack && "opacity-0",
                  )}
                >
                  <RowWhen>{moment}</RowWhen>
                </span>
                {backTo ? (
                  <span
                    className={cn(
                      "absolute end-0 z-2 flex transition-opacity duration-150 motion-reduce:transition-none",
                      !rollingBack &&
                        "pointer-events-none opacity-0 group-focus-within/release:pointer-events-auto group-focus-within/release:opacity-100 group-hover/release:pointer-events-auto group-hover/release:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
                    )}
                    data-zerops-surface="release-roll-back"
                  >
                    <Button
                      disabled={rollingBack}
                      onClick={(event) => {
                        onRollBack(release.tag, event.currentTarget);
                      }}
                      size="sm"
                      variant="secondary"
                    >
                      {rollingBack
                        ? flowVerbLabel("roll-back", true)
                        : `Roll back to ${release.tag}`}
                    </Button>
                  </span>
                ) : null}
              </span>
              <RowOpens />
            </>
          )
        }
        lead={
          <RunMark
            // What runs is marked by its app's buttons under it; without one the row marks itself.
            tone={
              live && below === undefined
                ? "success"
                : tone === "failed" && !over
                  ? "danger"
                  : undefined
            }
          />
        }
        line={
          phone ? (
            <UnderTitle faces={<FaceStack faces={summary.faces} />} line={line} when={moment} />
          ) : (
            line
          )
        }
        render={
          <button
            onClick={(event) => {
              onOpen(release.tag, event.currentTarget);
            }}
            type="button"
          />
        }
        title={release.tag}
      />
    </div>
  );
}

/**
 * One change a Stage deployed: its title, who made it and when it merged; the newest marked as
 * what runs, with the app's buttons under it. The row opens the change.
 */
export function ChangeRunRow({
  change,
  face,
  when,
  onOpen,
  below,
}: {
  readonly change: FlowPullRequest;
  readonly face: ZeropsReviewMate | undefined;
  readonly when: (at: string | undefined) => string | undefined;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly below?: ReactNode;
}) {
  const phone = useIsMobile();
  const faces = <FaceStack faces={face === undefined ? [] : [face]} />;
  const row = {
    below,
    end: (
      <>
        {phone ? null : faces}
        {phone ? null : <RowWhen>{when(change.mergedAt)}</RowWhen>}
        {onOpen === undefined ? null : <RowOpens />}
      </>
    ),
    line: phone ? <UnderTitle faces={faces} when={when(change.mergedAt)} /> : undefined,
    lead: <RowSeat />,
    title: changeWorkTitle(change),
  };
  return onOpen === undefined ? (
    <PageRow {...row} />
  ) : (
    <PageRow
      {...row}
      render={
        <button
          onClick={(event) => {
            onOpen(event.currentTarget);
          }}
          type="button"
        />
      }
    />
  );
}

/** What a branch Stage runs of one repository, as HQ's selection records it: no row opens. */
export function StageDeployRunRow({
  row,
  below,
}: {
  readonly row: StageDeployRow;
  readonly below?: ReactNode;
}) {
  const phone = useIsMobile();
  const age = row.at === null ? undefined : <ChangeAge at={row.at} />;
  return (
    <PageRow
      below={below}
      end={phone ? undefined : age}
      lead={<RowSeat />}
      line={
        phone ? (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2">
            {age}
            <span className="min-w-0">{row.line}</span>
          </span>
        ) : (
          row.line
        )
      }
      title={row.title}
    />
  );
}

/** After a Stage's deploys, where every commit of its code is read: the Git browser's history. */
export function EveryCommitRow({ appId, repo }: { readonly appId: string; readonly repo: string }) {
  const link = useGitLinkProps({ appId, repo, view: "commits" });
  return (
    <PageRow
      end={<RowOpens />}
      lead={<RowSeat />}
      render={<a {...link} />}
      title={<span className="text-muted-foreground">Every commit</span>}
    />
  );
}
