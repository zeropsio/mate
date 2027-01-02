/**
 * A place's one list, Releases on Production and Deploys on a Stage: on top what comes next or is
 * wrong, each with its press (`top`); then what ran, three rows in all, and the rest behind *N
 * earlier*, which unfolds. On a wide screen what ran stands in columns (`PageColumns`: its version
 * or title, what it held, who made it, when, its sign), what is on top across them; on a phone each
 * is a `PageRow` of two lines. The rows of what ran are built here, over what the place's work
 * reads (`PlaceWork`).
 */
import { LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  flowVerbKey,
  flowVerbLabel,
  releaseMoment,
  type FlowPullRequest,
  type FlowReleaseRow,
} from "@t3tools/client-runtime/zerops";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { useState, type MouseEvent, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useGitLinkProps } from "~/components/zerops/gitBrowser/GitBrowserLink";
import { FaceStack } from "~/components/zerops/place/ReleaseSummary";
import { changesWords } from "~/components/zerops/place/releaseSummary.logic";
import type { CardReady } from "~/components/zerops/projects/projectCard.logic";
import { failureSpeaks, nextReleaseView } from "~/components/zerops/system";
import { ChangeAge } from "~/components/zerops/system/ChangeFacts";
import type { ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import type { StageDeployRow } from "~/zerops/stage.logic";
import type { PlaceRunsOlder } from "~/zerops/useOlderReleases";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import {
  Cell,
  ColumnRow,
  ColumnRowsLoading,
  PageColumns,
  PageRow,
  PageRows,
  RowOpens,
  RowSeat,
  RowUnfolds,
} from "../pageRows";
import { releaseRunSays, saidFacts } from "./places.logic";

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
      /** Under the list, once the earlier ones show: the press for those not read yet. */
      readonly older?: PlaceRunsOlder | undefined;
    };

/** Rows of what ran before *N earlier*; one more than that is listed too: a row to show one row is no shorter than the row. */
const RUNS_SHOWN = 3;

/**
 * The list's columns on a wide screen: the version (as wide as the longest, from 152 px), what it
 * held, who made it, when (a press over it may widen it), its sign.
 */
const RUN_COLUMNS = "minmax(9.5rem, max-content) minmax(0, 1fr) 4.5rem minmax(5rem, auto) 3.25rem";

export function PlaceRuns({
  title,
  help,
  top,
  runs,
}: {
  readonly title: string;
  readonly help: ReactElement;
  /** What comes next or is wrong, each a row with its press. */
  readonly top: ReadonlyArray<ReactElement>;
  readonly runs: PlaceRunsRead | undefined;
}) {
  const [all, setAll] = useState(false);
  const phone = useIsMobile();
  const rows = runs?.kind === "rows" ? runs.rows : [];
  const earlier = rows.length > RUNS_SHOWN + 1 ? rows.length - RUNS_SHOWN : 0;
  const shown = all || earlier === 0 ? rows : rows.slice(0, RUNS_SHOWN);
  const empty = runs?.kind === "rows" && rows.length === 0 ? runs.empty : undefined;
  const tail = runs?.kind === "rows" && (all || earlier === 0) ? runs.tail : undefined;
  const older = runs?.kind === "rows" && (all || earlier === 0) ? runs.older : undefined;
  if (top.length === 0 && runs?.kind !== "reading" && shown.length === 0 && empty === undefined)
    return null;
  const label = `Reading ${title.toLowerCase()}`;
  const more = `${String(earlier)} earlier`;
  const unfold = () => setAll(true);
  return (
    <Section data-place-runs="" help={help} title={title}>
      {phone ? (
        <PageRows>
          {top}
          {runs?.kind === "reading" ? <Loading count={2} label={label} shape="rows" /> : null}
          {shown}
          {empty}
          {earlier === 0 || all ? null : (
            <PageRow
              end={<RowUnfolds />}
              onPress={unfold}
              title={<span className="font-normal text-muted-foreground">{more}</span>}
            />
          )}
          {tail}
        </PageRows>
      ) : (
        <PageColumns columns={RUN_COLUMNS}>
          {top}
          {runs?.kind === "reading" ? <ColumnRowsLoading count={2} label={label} /> : null}
          {shown}
          {empty}
          {earlier === 0 || all ? null : (
            <ColumnRow
              render={<button onClick={unfold} type="button" />}
              sign="unfolds"
              title={<span className="font-normal text-muted-foreground">{more}</span>}
            />
          )}
          {tail}
        </PageColumns>
      )}
      {older === undefined ? null : <OlderRuns older={older} title={title.toLowerCase()} />}
    </Section>
  );
}

/** *Show older* under the list, its place held while they are read; a failure with *Try again*. */
function OlderRuns({ older, title }: { readonly older: PlaceRunsOlder; readonly title: string }) {
  if (older.kind === "failed")
    return (
      <Failure
        action={
          <Button onClick={older.onAgain} size="sm" variant="secondary">
            Try again
          </Button>
        }
        cause={`Couldn't load older ${title}`}
      />
    );
  const reading = older.kind === "reading";
  return (
    <Button
      aria-busy={reading || undefined}
      className="self-start"
      disabled={reading}
      onClick={reading ? undefined : older.onShow}
      size="sm"
      variant="secondary"
    >
      {reading ? <Spinner /> : null}
      Show older
    </Button>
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

/** On a phone what a row says under its title: what it held, then when, one line of two. */
function PhoneLine({
  what,
  when,
}: {
  readonly what?: ReactNode;
  readonly when?: ReactNode;
}): ReactNode {
  if (what === undefined || what === null) return when;
  if (when === undefined || when === null) return what;
  return (
    <>
      {what}, {when}
    </>
  );
}

/** What a row held, in its column: muted, and in two lines where a reason needs them (a row's height holds two). */
function What({ children }: { readonly children: ReactNode }) {
  return (
    <Cell>
      <span className="line-clamp-2 text-body text-muted-foreground">{children}</span>
    </Cell>
  );
}

/** The time in its column. */
function RowWhen({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="whitespace-nowrap" render={<span />} variant="meta">
      {children}
    </Text>
  );
}

/**
 * A version or a title in the list's first column, which is as wide as its longest: past 240 px it
 * is cut, so one long name does not take the room of what each row held.
 */
function First({ children }: { readonly children: ReactNode }) {
  return <span className="block max-w-60 truncate">{children}</span>;
}

/** *Live* after the version Production runs: said once, on its row. */
const LIVE = <Badge tone="success">Live</Badge>;

/**
 * Production's next release as its list's first row; nothing where nothing waits. Named by the
 * version its slide makes: how many changes and who made them, never their titles (the release's
 * sheet lists them), and its one press, *Review release*, at the row's end. One on its way says so,
 * its press its progress; one that did not go live says it in red, its press why. Waiting and not
 * this person's to release, why it is not offered, and no press.
 */
export function NextReleaseRow({
  release,
  ready,
  count,
  faces,
  creates,
  later,
}: {
  readonly release: ReleaseOffer;
  readonly ready: CardReady | undefined;
  /** How many changes it carries; none where HQ does not count them. */
  readonly count: number | undefined;
  /** The Mates who made them (`FaceStack`). */
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
  /** What it does before it deploys: "creates db in production first" (`createsFirstLine`). */
  readonly creates?: string | undefined;
  /** While one is on its way, what merged after it waits for the next (`laterChangesLine`). */
  readonly later?: string | undefined;
}) {
  const phone = useIsMobile();
  const counted = count === undefined ? undefined : changesWords(count);
  const view =
    !release.offered && !release.releasing && !failureSpeaks(release)
      ? undefined
      : nextReleaseView({ release, ready });
  if (view?.kind === "none") return null;
  // On its way, its row says what goes live (or where Production rolls back to), and its clock.
  const title =
    view?.kind === "releasing" ? view.title : (release.tag ?? LINK_WORDS.release(undefined));
  const what: ReactNode =
    view === undefined ? (
      // Its key's trouble is said above it on this page, with what mends it.
      saidFacts([counted, release.keyless ? undefined : release.reason, creates])
    ) : view.kind === "releasing" ? (
      later
    ) : view.kind === "failed" ? (
      <>
        <FailedWords>{view.pill}</FailedWords>
        {saidFacts([...view.facts, creates]) === undefined
          ? null
          : ` · ${saidFacts([...view.facts, creates])}`}
      </>
    ) : (
      saidFacts([counted, creates])
    );
  const shownFaces = view?.kind === "releasing" ? [] : faces;
  const press =
    view === undefined ? undefined : (
      <Button
        data-zerops-primary-action={REVIEW_RELEASE_LABEL}
        onClick={(event) => {
          release.onReview(event.currentTarget, view.kind === "failed" ? view.tag : undefined);
        }}
        size="sm"
        variant={view.kind === "releasing" ? "secondary" : "primary"}
      >
        {view.verb}
      </Button>
    );
  if (phone)
    return (
      <PageRow
        end={
          <>
            <FaceStack faces={shownFaces} />
            {press}
          </>
        }
        line={what}
        title={title}
      />
    );
  const end = (
    <Cell end span={2}>
      {press}
    </Cell>
  );
  // Its sentence on its way takes the version's column and the next, what merged after it beside.
  if (view?.kind === "releasing")
    return (
      <ColumnRow
        badges={
          later === undefined ? undefined : (
            <Text render={<span />} truncate variant="description">
              {later}
            </Text>
          )
        }
        title={title}
        titleSpan={2}
      >
        <Cell />
        {end}
      </ColumnRow>
    );
  return (
    <ColumnRow title={<First>{title}</First>}>
      <What>{what}</What>
      <Cell>
        <FaceStack faces={shownFaces} />
      </Cell>
      {end}
    </ColumnRow>
  );
}

/** What a release's row says it held: how many changes, and the Mates who made them. */
export interface ReleaseRunSummary {
  /** None where its history recorded none. */
  readonly count: number | undefined;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}

/**
 * One release of Production's list: its version, *Live* on the one that runs; what is known of it
 * (`releaseRunSays`), in red only where it failed; who made its changes and when. The row opens
 * the release's own sheet; an earlier one's way back stands over its time under the pointer or
 * focus, and while it runs (on a phone, in the sheet the row opens).
 */
export function ReleaseRunRow({
  release,
  groupId,
  pending,
  summary,
  when,
  nameOf,
  onOpen,
  onRollBack,
  backTo,
}: {
  readonly release: FlowReleaseRow;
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
}) {
  const live = release.standing === "live";
  const rollingBack = pending.has(flowVerbKey({ kind: "roll-back", groupId, tag: release.tag }));
  const rolledBackBy =
    release.rollbackOf === undefined || release.by === undefined ? undefined : nameOf?.(release.by);
  const phone = useIsMobile();
  const moment = when(releaseMoment(release));
  const held =
    summary.count === undefined || summary.count === 0 ? undefined : changesWords(summary.count);
  const says = releaseRunSays(release, { held, by: rolledBackBy });
  const what: ReactNode = says.failed ? <FailedWords>{says.words}</FailedWords> : says.words;
  const open = (event: MouseEvent<HTMLElement>) => {
    onOpen(release.tag, event.currentTarget);
  };
  const faces = <FaceStack faces={summary.faces} />;
  if (phone)
    return (
      <div data-zerops-release={release.tag}>
        <PageRow
          badges={live ? LIVE : undefined}
          end={
            <>
              {faces}
              <RowOpens />
            </>
          }
          line={<PhoneLine what={what} when={moment} />}
          render={<button onClick={open} type="button" />}
          title={release.tag}
        />
      </div>
    );
  return (
    <ColumnRow
      badges={live ? LIVE : undefined}
      data-zerops-release={release.tag}
      render={<button onClick={open} type="button" />}
      sign="opens"
      title={<First>{release.tag}</First>}
    >
      <What>{what}</What>
      <Cell>{faces}</Cell>
      <Cell>
        <span className="relative flex w-full items-center">
          <span
            className={cn(
              backTo &&
                "transition-opacity duration-150 motion-reduce:transition-none pointer-fine:group-focus-within/page-row:opacity-0 pointer-fine:group-hover/page-row:opacity-0",
              rollingBack && "opacity-0",
            )}
          >
            <RowWhen>{moment}</RowWhen>
          </span>
          {backTo ? (
            <span
              className={cn(
                "absolute end-0 flex transition-opacity duration-150 motion-reduce:transition-none",
                !rollingBack &&
                  "pointer-events-none opacity-0 group-focus-within/page-row:pointer-events-auto group-focus-within/page-row:opacity-100 group-hover/page-row:pointer-events-auto group-hover/page-row:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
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
                {rollingBack ? flowVerbLabel("roll-back", true) : `Roll back to ${release.tag}`}
              </Button>
            </span>
          ) : null}
        </span>
      </Cell>
    </ColumnRow>
  );
}

/** One change a Stage deployed: its title, who made it and when it merged. The row opens the change. */
export function ChangeRunRow({
  change,
  face,
  when,
  onOpen,
}: {
  readonly change: FlowPullRequest;
  readonly face: ZeropsReviewMate | undefined;
  readonly when: (at: string | undefined) => string | undefined;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
}) {
  const phone = useIsMobile();
  const faces = <FaceStack faces={face === undefined ? [] : [face]} />;
  const merged = when(change.mergedAt);
  const title = changeWorkTitle(change);
  if (phone) {
    const row = { line: merged, title };
    return onOpen === undefined ? (
      <PageRow {...row} end={faces} />
    ) : (
      <PageRow
        {...row}
        end={
          <>
            {faces}
            <RowOpens />
          </>
        }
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
  const cells = (
    <>
      <Cell>{faces}</Cell>
      <Cell>
        <RowWhen>{merged}</RowWhen>
      </Cell>
    </>
  );
  return onOpen === undefined ? (
    <ColumnRow title={title} titleSpan={2}>
      {cells}
    </ColumnRow>
  ) : (
    <ColumnRow
      render={
        <button
          onClick={(event) => {
            onOpen(event.currentTarget);
          }}
          type="button"
        />
      }
      sign="opens"
      title={title}
      titleSpan={2}
    >
      {cells}
    </ColumnRow>
  );
}

/** What a branch Stage runs of one repository, as HQ's selection records it: no row opens. */
export function StageDeployRunRow({ row }: { readonly row: StageDeployRow }) {
  const phone = useIsMobile();
  const age = row.at === null ? undefined : <ChangeAge at={row.at} />;
  if (phone) return <PageRow line={<PhoneLine what={row.line} when={age} />} title={row.title} />;
  return (
    <ColumnRow title={<First>{row.title}</First>}>
      <What>{row.line}</What>
      <Cell />
      <Cell>{age}</Cell>
    </ColumnRow>
  );
}

/** After a Stage's deploys, where every commit of its code is read: the Git browser's history. */
export function EveryCommitRow({ appId, repo }: { readonly appId: string; readonly repo: string }) {
  const link = useGitLinkProps({ appId, repo, view: "commits" });
  const phone = useIsMobile();
  const title = <span className="font-normal text-muted-foreground">Every commit</span>;
  return phone ? (
    <PageRow end={<RowOpens />} render={<a {...link} />} title={title} />
  ) : (
    <ColumnRow render={<a {...link} />} sign="opens" title={title} titleSpan={2} />
  );
}
