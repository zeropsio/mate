import { FoldButton, OpensSign } from "~/components/ui/opens";
import { HqProblems } from "./HqProblems";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
/**
 * A release's review, and a roll back's (R5, R6), in the work card's anatomy (`WorkCardSheet`).
 *
 * Its title names the version; its card is the release's steps (`ProcessLine`), the one timeline:
 * the reader's own block first, holding the values production's vault lacks, a row each, and
 * their press with Change version number beside it, or whom the step waits on; then build, deploy,
 * `v0.1.8 → v0.1.9` at its end, the check and production answering. Pressed, the slide's track says
 * the step it is at and holds the same steps folded, the first saying under it what it added to
 * production's vault, and it ends live, or stopped on the step that stopped with the way out of that
 * failure (S6). A verdict or why is one line under them. While it reads, its places stand in the ready sheet's size.
 *
 * Under the rule, What goes out: one row per change, its number, title and maker. Each opens that
 * change's review in place (`ZeropsReleaseSteps`), with "← Release" back to where the release was.
 *
 * A roll back is the same sheet, naming the version production goes back to: what leaves
 * production and what comes back, as HQ compares them from what production runs (`rollbackReads`),
 * each change opening its review in place with "← Roll back"; then Where, the commit each service
 * goes back to.
 *
 * In every state, its project stands over its title, a press to its page, and its Board with the
 * tasks nobody has taken at its foot; what Production runs leads the title.
 *
 * The views take every read handed in, so the harness shows each state.
 */
import {
  PUSH_TAG_AGAIN_PRESS,
  gitWhereLine,
  type GroupFlowAddress,
  releaseReview,
  releaseVersionField,
  rollbackReview,
  GIT_MISS_WORDS,
  RELEASE_CHECKING,
  RELEASE_READING,
  RELEASE_READING_WORKING,
  type ReleaseGate,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReleaseVersionSuggestion,
  type ReviewPress,
} from "@t3tools/client-runtime/zerops";
import { Fragment, use, useEffect, useId, useState, type ReactNode } from "react";
import { Chip } from "~/components/ui/chip";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Input } from "~/components/ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type {
  ProcessPerson,
  ProcessPress,
  ProcessReader,
  ReleaseProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  RELEASE_STEPS_AHEAD,
  type RolloutStep,
} from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { RELEASE_HELD } from "@t3tools/client-runtime/zerops/appOffers";
import { releasingLine } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { ProcessLine, StepPress } from "../process/ProcessLine";
import { MateFace } from "../primitives";
import { GitHubIcon } from "~/components/Icons";
import { cn } from "~/lib/utils";
import {
  PROCESS_PRESS_WORDS as PROCESS_PRESS,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  UNTOLD_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { DeployLogDetails } from "../ZeropsDeployLog";
import { formatElapsed } from "~/components/ui/progress.logic";
import { Skeleton } from "~/components/ui/skeleton";

import { keyRenewPress, NOT_RENEWING } from "~/zerops/renewDeployKey.logic";
import { useOpenReview } from "~/zerops/review";
import { ZeropsReadFailure } from "../ZeropsReadFailure";
import { ReleaseChangeChip } from "../place/NextReleaseLinks";

import {
  RELEASE_CARD_WORDS,
  ReleaseCardAll,
  ReleaseCardBody,
  ReleaseCardFoot,
  ReleaseCardFrame,
  ReleaseCardLineText,
  RELEASE_ROW,
  RELEASE_ROWS,
  RELEASE_TITLE,
  ReleaseCardRows,
  ReleaseRowsSkeleton,
  ReleasersWhere,
  ReleaseSlide,
  type ReleaseConfirmation,
  ReleaseTrayContext,
  ReleaseVersionMenu,
  useReleaseLook,
} from "./ReleaseCard";
import { ReleaseAsk } from "./ReleaseAsk";
import { ReleaseSeat } from "./ReleaseSeat";
import { ReleaseValueRows, type ReleaseStepLog } from "./ZeropsReleasePlan";
import {
  inProductionWords,
  releaseNoteSaid,
  releaseEffectsSaid,
  releaseTagsSaid,
  type rollbackEffectsSaid,
  type ReleaseSheetEffects,
  type ReleaseSheetTags,
  type ReleaseTagLine,
  releasePlanned,
  releaseProcessOf,
  releaseRun,
  RELEASE_SHEET_WORDS,
  releaseSheetOffers,
  stoppedPressOf,
  releaseStopReason,
  releaseStoppedWords,
  releaseFailureFix,
  releaseSupportDetails,
  wayOutStepPresses,
  SUPPORT_DETAILS_WORDS,
  untoldSaid,
  valuesAdded,
  valuesHoldWords,
  valuesLacking,
  type ReleasePressState,
  type KeyRenewal,
  releaseSheetFix,
  servicePlanUnanswered,
  type ReleaseProgress,
  type ReleaseSheetFix,
  type ReleaseSheetProblem,
  type ReleaseSeatView,
  type ReleaseSheetServicePlan,
  type ReleaseValueStep,
} from "~/zerops/releaseSheet.logic";
import { ReleaseEffectsSaid } from "./ReleaseEffects";
import {
  OUTSIDE_COMMIT_WORDS,
  outsideCommitsWords,
  rollbackListNote,
  type RollbackSide,
} from "./ZeropsReview.logic";
import type { ReleaseWayOut } from "~/zerops/useReleaseWayOut";
import { failedDeployWayOut, wayOutInputOf } from "@t3tools/client-runtime/zerops/flow";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import {
  ReviewSection,
  ReviewWhere,
  useReviewFold,
  type ReviewReleaseRow,
} from "./ZeropsReviewSurface";
import { NOBODY_RELEASES, NOBODY_ROLLS_BACK, problemSaid } from "@t3tools/client-runtime/zerops/hq";
import type { ReleaseOthers } from "@t3tools/client-runtime/zerops/appOffers";
import { Button, InlineButton } from "~/components/ui/button";
import { Spinner, SpinnerOver } from "~/components/ui/spinner";
import {
  GitBrowserLink,
  gitCodeLink,
  gitCommitLink,
  useGitLinkProps,
  type GitLink,
} from "../gitBrowser/GitBrowserLink";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import {
  useReleaseDeployAnswer,
  useReleaseSeat,
  useReleaseSheetData,
  useRollbackSheetData,
  type OutsideCommits,
  type ReleaseSheetDataProps,
  type ReleaseSheetGit,
  type ReleaseSheetPlanWait,
  type ReleaseSheetProject,
  type ReleaseSheetValues,
  type RollbackList,
  type RollbackSheetDataProps,
} from "~/zerops/useReleaseSheet";

export type { ReleaseSheetProject, RollbackList } from "~/zerops/useReleaseSheet";

export function ReleaseData({
  project,
  ...props
}: ReleaseSheetDataProps & { readonly project: ReleaseSheetProject }) {
  const openReview = useOpenReview();
  const data = useReleaseSheetData(props);
  const seat = useReleaseSeat(
    props.flow.groupId,
    // Production runs it only once it is live: until then, where it can be looked at is Stage.
    data.outcome.kind !== "offered" && data.outcome.kind !== "releasing",
    data.tag,
    // The card goes before what its seat opens.
    props.onClose,
  );
  return (
    <ReleaseReviewView
      {...data}
      onRollBack={(tag) => {
        // The card goes as its change rows do, and the roll back's card opens in its place.
        props.onClose();
        openReview({ kind: "rollback", groupId: props.flow.groupId, tag });
      }}
      project={project}
      seat={seat}
    />
  );
}
/** The count of commits outside changes, with Show commits to list them. */
function OutsideCommitsList({
  outside,
  appId,
  onOpen,
}: {
  readonly outside: OutsideCommits;
  readonly appId: string | undefined;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
}) {
  const { list } = outside;
  // Not counted yet: its line's place, never a sentence the count takes back.
  if (list.state === "pending") {
    return (
      <span className="flex h-10 items-center px-2.5">
        <Skeleton aria-hidden="true" className="h-2.5 w-44" shape="pill" surface="card" />
      </span>
    );
  }
  return (
    <>
      <div className="flex min-h-10 flex-wrap items-center gap-x-3 px-2.5">
        <Text render={<p />} variant="description">
          {outsideCommitsWords(outside.count, outside.atLeast)}
        </Text>
        {list.state === "closed" || list.state === "reading" ? (
          <FoldButton
            className="-me-2.5 ms-auto"
            disabled={list.state === "reading"}
            onClick={list.state === "closed" ? list.onShow : undefined}
            size="sm"
          >
            <SpinnerOver waitsFor={list.state === "reading" ? "Comparing" : undefined}>
              Show commits
            </SpinnerOver>
          </FoldButton>
        ) : null}
      </div>
      {list.state === "failed" ? (
        <ZeropsReadFailure action="Compare again" reason={list.reason} again={list.again} />
      ) : null}
      {list.state === "known" ? (
        <ReleaseChangeRows appId={appId} onOpen={onOpen} rows={list.rows} />
      ) : null}
      {list.state === "known" && list.rows.length < outside.count ? (
        <Text
          className="px-2.5 py-1.5"
          render={<p />}
          variant="description"
        >{`The newest ${String(list.rows.length)} are shown.`}</Text>
      ) : null}
    </>
  );
}

export interface ReleaseReviewViewProps {
  /** The project it is of: over its title, and its Board at its foot. */
  readonly project: ReleaseSheetProject;
  readonly problems?: ReadonlyArray<ReleaseSheetProblem> | undefined;
  /**
   * What the release reads that production's vault lacks: `reading` while its code and
   * production's vault are read (the plan stays, the button waits), then each value a row of the
   * reader's step over its press, the button waiting on them; `unread` where HQ could not read what
   * tells it: said there, and nobody is asked.
   */
  readonly values?: ReleaseSheetValues;
  /** Read from HQ for these exact immutable release inputs, never reconstructed in the browser. */
  readonly servicePlan?: ReleaseSheetServicePlan | undefined;
  /**
   * What the release does to Production besides its deploys once pressed, each as HQ says it went
   * (`Release.effects`); none where that is not known.
   */
  readonly effects?: ReleaseSheetEffects;
  /**
   * Its tags on GitHub once pressed, each as HQ records it, with Push tag again
   * (`Release.tags`); before the press its review's `servicePlan.tags` say them.
   */
  readonly tags?: ReleaseSheetTags | undefined;
  readonly servicePlanPending?: boolean | undefined;
  /** How long that read has been waited for, as the person saw it wait; just begun where unsaid. */
  readonly servicePlanWait?: ReleaseSheetPlanWait | undefined;
  readonly servicePlanFailure?: string | undefined;
  readonly servicePlanProblems?: ReadonlyArray<ReleaseSheetProblem> | undefined;
  readonly onRetryServicePlan?: () => void;
  /** What HQ does in production for the release, as its jobs there stand. */
  readonly progress?: ReleaseProgress | undefined;
  /** What its failed step's way out is read from, as production's Work page reads it. */
  readonly wayOut?: ReleaseWayOut | undefined;
  /** Production's Zerops project, by its id, for support. */
  readonly zeropsProject?: string | undefined;
  /** HQ's id of its rollout in production, for support; none before production's rollout is its. */
  readonly rollout?: string | null | undefined;
  /**
   * HQ's steps of the release in production (`ReleaseRollout.steps`), once production's rollout
   * is this release's; none before.
   */
  readonly steps?: ReadonlyArray<RolloutStep> | undefined;
  /** When the release on its way was made, and who asked for it: "you", or the person. */
  readonly started?:
    | { readonly at: string | undefined; readonly by: "you" | ProcessPerson | undefined }
    | undefined;
  /** A service's deploy log, once its job has one. */
  readonly logOf?: ((service: string) => ReleaseStepLog | undefined) | undefined;
  /** How many changes the offer counts, known before they are listed. */
  readonly expected?: number | undefined;
  /** Production as HQ names it: where HQ's words lead with that name, the sheet says Production. */
  readonly environmentName?: string | undefined;
  /** Whose a release HQ does not let the reader make is (`releaseOthersOf`): where to go about it. */
  readonly others?: ReleaseOthers | undefined;
  /** The services the release lists, known before HQ's plan: the steps it names while it is read. */
  readonly listed?: ReadonlyArray<string> | undefined;
  /**
   * The renewal of production's deploy key, for a release HQ stopped because it will not use the
   * one it keeps: where the sheet's own run of it stands, and its press — absent for a person
   * HQ does not offer the renewal.
   */
  readonly keyRenewal?:
    | { readonly run: KeyRenewal; readonly onRenew: (() => void) | undefined }
    | undefined;
  /** Back to the offer, after a release that stopped: the next version's review. */
  readonly onReviewNew?: (() => void) | undefined;
  /**
   * The release HQ offers this reader next, where it does (the Merged gate's `next`), and whether
   * it carries more than this stopped one did (`offersMoreThan`): its press (`stoppedPressOf`).
   */
  readonly next?: { readonly tag: string; readonly more: boolean } | undefined;
  readonly git?: ReleaseSheetGit;
  /** HQ has not said what the release carries: its rows hold their places. */
  readonly changesPending?: boolean | undefined;
  /** The commits no change landed, once the offer counts them. */
  readonly outside?: OutsideCommits | undefined;
  readonly comparisonFailure?:
    | { readonly reason: string; readonly again?: (() => void) | undefined }
    | undefined;
  /**
   * Under its title, where it can be looked at (`ReleaseSeat`): Stage, or the missing Stage, while
   * it is offered; Production from the press on.
   */
  readonly seat?: ReleaseSeatView | undefined;
  /** Who reads the sheet: the release's steps are theirs or another's. */
  readonly reader: ProcessReader;
  readonly tag: string;
  /** The person's editable name, shown only while this review offers a release. */
  readonly version?:
    | {
        readonly value: string;
        readonly onChange: (value: string) => void;
        readonly tags: ReadonlyArray<string>;
        readonly suggestions: ReadonlyArray<ReleaseVersionSuggestion>;
        readonly nextPatch: string;
      }
    | undefined;
  readonly gate: ReleaseGate;
  /**
   * HQ's open gate's words on each change the release carries merged in only some of its
   * repositories ("#5 merged in web, not in api"), said under an offered release's steps.
   */
  readonly halves?: string | undefined;
  /** HQ's rule for this person, its refusal in words; `undefined` while it cannot be asked. */
  readonly permission: ReleaseGate | undefined;
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  /** Production's services whose commit cannot be told: what goes live on them is not said. */
  readonly untold: ReadonlyArray<string>;
  /** The project's application in the Git browser; without it nothing links there. */
  readonly appId?: string | undefined;
  readonly hasStage: boolean;
  /** Production: its parts and what each runs, and the addresses it answers at. */
  readonly production?:
    | {
        readonly at: string | undefined;
        /** Where production is opened (`frontDoorOf`), open or not yet. */
        readonly frontDoor?: Pick<GroupFlowAddress, "service" | "host" | "open" | "ownDomain">;
        readonly parts: ReadonlyArray<{
          readonly hostname: string;
          readonly version: string | undefined;
        }>;
      }
    | undefined;
  readonly services: ReadonlyArray<string>;
  /** What production ran as this one was offered. */
  readonly replaces: ReleaseReplaces;
  /** After a failure, whether production no longer runs what it replaced. */
  readonly productionMoved?: boolean | undefined;
  readonly outcome: ReleaseOutcome;
  readonly press: ReviewPress;
  /** The person's own Mate a failure is handed to, the one they used last. */
  readonly fixer: string | undefined;
  /** The clock every age and elapsed time here is read against: seconds while it is on its way. */
  readonly now: number;
  readonly titleId?: string | undefined;
  /** Whether it may release now (`releasePressState`): its slide and its press read this one answer. */
  readonly releasePress: ReleasePressState;
  readonly reviewOwner?: string | null | undefined;
  readonly reviewSelection?: readonly string[] | undefined;
  readonly onRelease: () => void;
  /** A held Release pressed: it says why (`releaseSaid`). */
  readonly onReleaseHeld?: (() => void) | undefined;
  /** Why a held Release did not go, once pressed. */
  readonly releaseSaid?: string | undefined;
  readonly onFix: (problem: ReleaseSheetFix) => void;
  /** The earlier release a live one may go back to (`rollBackTarget`), where there is one. */
  readonly rollBackTo?: string | undefined;
  /** Roll back… pressed: the sheet of the roll back to that release. */
  readonly onRollBack?: ((tag: string) => void) | undefined;
  /** A change row pressed: its review, in place. */
  readonly onOpenChange?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly onClose: () => void;
}

/** How many changes stand before "Show N more". */
/** The fold of what goes out, open, with its count. */
export function WhatGoesOut({
  outcome,
  count,
  said,
  filter,
  reading,
  children,
}: {
  readonly outcome: ReleaseOutcome;
  /** Over the card's rows, where the reader's changes go out beside the team's: all or only theirs. */
  readonly filter?: ReactNode;
  /** How much goes out in one line, as the release's card says it over the rows. */
  readonly said?: string | undefined;
  readonly count?: string | undefined;
  /** How much goes out is still read: its line keeps its place over the rows'. */
  readonly reading?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const fold = useReviewFold(true);
  if (useReleaseLook().kind === "card")
    return (
      <ReleaseCardRows filter={filter} reading={reading} words={said}>
        {children}
      </ReleaseCardRows>
    );
  return (
    <ReviewSection count={count} fold={fold} title={RELEASE_SHEET_WORDS.whatGoesOut(outcome)}>
      {children}
    </ReviewSection>
  );
}

/** Where its code comes from, folded: the repositories, the commits a roll back goes back to. */
function WhereFold({ count, children }: { readonly count: number; readonly children: ReactNode }) {
  const fold = useReviewFold(false);
  return (
    <ReviewSection
      count={count === 0 ? undefined : String(count)}
      fold={fold}
      title={RELEASE_SHEET_WORDS.where}
    >
      {children}
    </ReviewSection>
  );
}
/** All the changes a release carries, or only the reader's own, as the card's two counts. */
function YoursFilter({
  all,
  yours,
  onlyYours,
  onChange,
}: {
  readonly all: number;
  readonly yours: number;
  readonly onlyYours: boolean;
  readonly onChange: (onlyYours: boolean) => void;
}) {
  return (
    <ToggleGroup
      aria-label={RELEASE_CARD_WORDS.whose}
      className="shrink-0"
      onValueChange={(next) => {
        if (next[0] !== undefined) onChange(next[0] === "yours");
      }}
      value={[onlyYours ? "yours" : "all"]}
      variant="segmented"
    >
      <Toggle value="all">{RELEASE_CARD_WORDS.allOf(all)}</Toggle>
      <Toggle value="yours">{RELEASE_CARD_WORDS.yoursOf(yours)}</Toggle>
    </ToggleGroup>
  );
}

/**
 * What goes out, each change once, in the one row every release surface lists it by: its `#N` in
 * Merged's ink, who made it (its Mate's face and name; GitHub's mark for what no Mate made), then
 * its title, cut to one line. A Mate makes every change, so no row says "you"; the parts a change
 * moves are its own sheet's to say. When it merged is its maker's tooltip. A change opens its
 * sheet in place; a commit no change landed opens its page in the Git browser.
 */
export function ReleaseChangeRows({
  rows,
  onOpen,
  appId,
}: {
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  readonly onOpen?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId?: string | undefined;
}) {
  return (
    <ul className={RELEASE_ROWS}>
      {rows.map((row) => (
        <li className="col-span-full grid grid-cols-subgrid" key={row.key}>
          <ReleaseChangeRow appId={appId} onOpen={onOpen} row={row} />
        </li>
      ))}
    </ul>
  );
}

/** Who made a change: its Mate's face and name, or GitHub's mark for what no Mate made. */
function ReleaseRowMaker({ row }: { readonly row: ReviewReleaseRow }) {
  const card = useReleaseLook().kind === "card";
  const maker = (
    <span className="flex min-w-0 items-center gap-1.5">
      {row.face !== undefined ? null : row.commit !== undefined && row.change === undefined ? (
        // A commit no change landed: its author as git names it; where it came from is not known.
        <Text render={<span />} truncate variant="description">
          {row.commit.author === "" ? OUTSIDE_COMMIT_WORDS.noAuthor : row.commit.author}
        </Text>
      ) : (
        <GitHubIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      )}
      {row.face === undefined ? null : (
        <MateFace
          shape={row.face.shape}
          size={card ? 20 : 16}
          state={row.face.state ?? "idle"}
          tint={row.face.tint}
        />
      )}
      {row.mate === undefined ? null : (
        <Text render={<span />} truncate variant="description">
          {row.mate}
        </Text>
      )}
    </span>
  );
  return row.sub === "" ? (
    maker
  ) : (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>{maker}</TooltipTrigger>
      <TooltipPopup>{row.sub}</TooltipPopup>
    </Tooltip>
  );
}

function ReleaseChangeRow({
  row,
  onOpen,
  appId,
}: {
  readonly row: ReviewReleaseRow;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId: string | undefined;
}) {
  const card = useReleaseLook().kind === "card";
  const opens =
    onOpen !== undefined &&
    (row.change !== undefined || (appId !== undefined && row.commit !== undefined));
  const parts = (
    <span className={cn(RELEASE_ROW, "pointer-fine:group-hover/row:bg-item-hover")}>
      {row.change !== undefined ? (
        <ReleaseChangeChip number={row.change.number} />
      ) : row.commit === undefined ? (
        <span />
      ) : (
        <Chip form="version" muted>
          {row.commit.sha.slice(0, 7)}
        </Chip>
      )}
      <ReleaseRowMaker row={row} />
      <Text
        className={cn(
          RELEASE_TITLE,
          // No tooltip under a finger: what it cannot hold on one line stands on the next.
          "truncate phone:line-clamp-3 phone:whitespace-normal",
          card && "font-normal",
          !opens && "sm:col-span-2",
        )}
        render={<span />}
        variant="heading"
      >
        {row.title}
      </Text>
      {opens ? (
        <OpensSign className="max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1" />
      ) : null}
    </span>
  );
  if (onOpen === undefined) return parts;
  if (row.change === undefined)
    return appId === undefined || row.commit === undefined ? (
      parts
    ) : (
      <ReleaseCommitRow
        rowKey={row.key}
        to={gitCommitLink({ appId, repo: row.commit.repository }, row.commit.sha)}
      >
        {parts}
      </ReleaseCommitRow>
    );
  return (
    <Button
      className="group/row col-span-full grid grid-cols-subgrid text-start"
      data-release-row={row.key}
      onClick={() => onOpen(row)}
      variant="bare"
    >
      {parts}
    </Button>
  );
}

/** A commit nobody reviewed, the whole row a link to its page in the Git browser. */
function ReleaseCommitRow({
  rowKey,
  to,
  children,
}: {
  readonly rowKey: string;
  readonly to: GitLink;
  readonly children: ReactNode;
}) {
  return (
    <Button
      className="group/row col-span-full grid grid-cols-subgrid text-start"
      data-release-row={rowKey}
      render={<a {...useGitLinkProps(to)} />}
      variant="bare"
    >
      {children}
    </Button>
  );
}

/** HQ's plan read, in the press itself: a spinner, and these words to a screen reader. */
const WAIT_WORDS: Record<ReleaseSheetPlanWait, string> = {
  started: RELEASE_READING,
  working: RELEASE_READING_WORKING,
};
/** Asks HQ now, where it has not answered; where it answered that it could not, it reviews again. */
const TRY_AGAIN = "Try again";
const REVIEW_AGAIN = "Review again";

/** One line under the steps: why the press is held, or what stopped; its press after its words. */
function SheetLine({
  words,
  tone = "quiet",
  again,
}: {
  readonly words: string;
  readonly tone?: "quiet" | "failed" | undefined;
  readonly again?: { readonly label: string; readonly onPress: () => void } | undefined;
}) {
  return (
    <Text render={<p />} variant={tone === "failed" ? "error" : "remark"}>
      {words}
      {again === undefined ? null : (
        <>
          {" "}
          <InlineButton data-release-plan-again="" onClick={again.onPress}>
            {again.label}
          </InlineButton>
        </>
      )}
    </Text>
  );
}

const NO_REPOS: ReadonlySet<string> = new Set();

/**
 * A release's tags on GitHub, a line each (`releaseTagsSaid`): one GitHub refused, deleted or
 * moved since offers Push tag again to a reader who may release, and HQ's refusal of that press
 * follows its line.
 */
function ReleaseTagLines({
  lines,
  tags,
}: {
  readonly lines: ReadonlyArray<ReleaseTagLine>;
  readonly tags: ReleaseSheetTags | undefined;
}) {
  return lines.map(({ key, words, failed, again: repo }) => (
    <Fragment key={key}>
      <SheetLine
        words={words}
        tone={failed ? "failed" : "quiet"}
        again={
          repo === undefined || tags === undefined || !tags.mayPush
            ? undefined
            : { label: PUSH_TAG_AGAIN_PRESS.label, onPress: () => tags.onPushAgain(repo) }
        }
      />
      {tags?.refused !== undefined && tags.refused.repo === repo ? (
        <SheetLine tone="failed" words={tags.refused.reason} />
      ) : null}
    </Fragment>
  ));
}

/**
 * Under an offered release or a roll back a reader HQ does not let make: that nobody can now, where
 * nobody may, and where who releases is chosen. Who can is the line's or HQ's refusal's own;
 * nobody is asked from here.
 */
function ReleaseOthersFoot({
  others,
  nobody,
  onAccess,
}: {
  readonly others: ReleaseOthers | undefined;
  /**
   * Who still can where nobody named may, in the act's words: a release's unless given, and then
   * only where no line of the card says it.
   */
  readonly nobody?: string;
  /** Only for a reader who sets who releases (an Owner or Admin). */
  readonly onAccess: (() => void) | undefined;
}) {
  const look = useReleaseLook();
  if (others === undefined || others.kind === "none") return null;
  const lineSaid = look.kind === "card" && look.line != null;
  const words = nobody ?? (lineSaid ? null : NOBODY_RELEASES);
  return (
    <>
      {others.kind === "nobody" && words !== null ? <SheetLine words={words} /> : null}
      {onAccess === undefined ? null : <ReleasersWhere onAccess={onAccess} />}
    </>
  );
}

export function ReleaseReviewView(props: ReleaseReviewViewProps) {
  return props.git === undefined ? (
    <ProductionReleaseView {...props} />
  ) : (
    <GitReleaseView {...props} git={props.git} />
  );
}

/** The version's field with its rules and what the code declares: shown once asked for. */
function ReleaseVersionField({
  version,
  error,
  disabled,
}: {
  readonly version: NonNullable<ReleaseReviewViewProps["version"]>;
  readonly error: string | undefined;
  readonly disabled: boolean;
}) {
  const versionId = useId();
  return (
    // The version to tag: its field, its help, and the versions it suggests.
    <div className="grid gap-1.5" data-zerops-surface="release-version">
      <div className="w-44">
        <Input
          aria-label="Version"
          aria-describedby={`${versionId}-help`}
          aria-invalid={error !== undefined}
          autoComplete="off"
          disabled={disabled}
          font="mono"
          id={versionId}
          nativeInput
          onChange={(event) => version.onChange(event.target.value)}
          spellCheck={false}
          value={version.value}
        />
      </div>
      <Text render={<p />} variant="description" id={`${versionId}-help`}>
        {error ??
          // The next patch, said only while the field holds something else.
          (`v${version.value}` === version.nextPatch
            ? "Must be newer than every release."
            : `Must be newer than every release. Next patch is ${version.nextPatch}.`)}
      </Text>
      {version.suggestions.map((suggestion) => (
        <Text
          className="flex flex-wrap items-center gap-2"
          render={<p />}
          variant="description"
          key={suggestion.source}
        >
          Your code names {suggestion.tag}.
          <Button
            disabled={disabled}
            onClick={() => version.onChange(suggestion.tag.slice(1))}
            size="sm"
            variant="link"
          >
            Use it
          </Button>
        </Text>
      ))}
    </div>
  );
}
/** No way out: a sheet that reads none (`ReleaseReviewViewProps.wayOut`). */
const NO_WAY_OUT = { presses: [], heldBy: undefined } as const;

/**
 * The quiet press on a stopped release that copies its details for support
 * (`releaseSupportDetails`), read only when pressed; it says Copied in place for a moment, or that
 * the copy failed.
 */
function CopyDetails({ details }: { readonly details: () => string }) {
  const [failed, setFailed] = useState(false);
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>({
    target: "release details",
    onError: () => setFailed(true),
  });
  return (
    <div className="flex">
      <Button
        data-release-copy-details=""
        onClick={() => {
          setFailed(false);
          copyToClipboard(details(), undefined);
        }}
        size="sm"
        variant="ghost-muted"
      >
        {isCopied
          ? SUPPORT_DETAILS_WORDS.copied
          : failed
            ? SUPPORT_DETAILS_WORDS.failed
            : SUPPORT_DETAILS_WORDS.copy}
      </Button>
    </div>
  );
}

/** The step a release stopped on, as HQ says it failed, with the service and reason its job recorded. */
interface StoppedStep {
  readonly name: RolloutStep["name"];
  readonly service: string | undefined;
  readonly reason: string | undefined;
}

/**
 * A release's sheet, a roll back's alike, in the work card's anatomy: its title names the version;
 * its card is the release's steps (`ProcessLine`), the reader's own presses on their step with
 * what the press waits on beside them, or whom the step waits on; under them one line of why; under
 * the rule its folds. What the sheet offers and says once it stopped is given the step it stopped
 * on.
 */
/**
 * Whether the sheet's one press is *Ask ‹Mate› to fix it*: HQ's findings stop the release and
 * their fix is the Mate's (`problemSaid`'s `asksMate`), and the reader has their own Mate here to
 * ask. The press stands on the reader's step; the findings hold only their words.
 */
function mateFixes(
  problems: ReadonlyArray<ReleaseSheetProblem> | undefined,
  fixer: string | undefined,
): boolean {
  return (
    fixer !== undefined && fixer !== "" && (problems ?? []).some((p) => problemSaid(p).asksMate)
  );
}

/** The reader's step's press where the fix is the Mate's (`mateFixes`). */
const askPress = (fixer: string | undefined): ProcessPress => ({
  act: "ask-to-fix",
  ...PROCESS_PRESS.askToFix(fixer ?? ""),
  look: "primary",
});

const NO_PRESSES: ReadonlyArray<ProcessPress> = [];

const NO_CARD = { kind: "card", onAll: undefined, line: null, ask: undefined } as const;

function ReleaseSheet(props: {
  readonly project: ReleaseSheetProject;
  /** Under its title, where it can be looked at (`ReleaseSeat`). */
  readonly seat?: ReleaseSeatView | undefined;
  readonly tag: string;
  readonly outcome: ReleaseOutcome;
  readonly replaces: ReleaseReplaces;
  /** HQ's steps of it in production (`ReleaseRollout.steps`). */
  readonly steps: ReadonlyArray<RolloutStep>;
  /** Where production is opened (`ReleaseProcess.frontDoor`). */
  readonly frontDoor?: ReleaseProcess["frontDoor"];
  /** The service whose job failed it, where HQ recorded one. */
  readonly failedService?: string | undefined;
  readonly creation?: ReleaseProgress["creation"];
  readonly released: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /** Whom its first step waits on, where the reader may not release (`PROCESS_STEP.releaser`). */
  readonly releaser: string | undefined;
  readonly rollback?: true;
  /** Why it stopped, where no step says it. */
  readonly why: string | undefined;
  /** HQ's cause of the failed job its steps draw, which heads the failed step. */
  readonly finding?: string | undefined;
  readonly reader: ProcessReader;
  /** A write of its own on its way, or the press held: its presses stand disabled. */
  readonly writing: boolean;
  /** Something holds the offered release: its title says so, never that it is ready. */
  readonly held?: boolean;
  /** Production is a Git repository: a release is a push, and nothing says what runs there. */
  readonly pushes?: true;
  /** Its Release pressed and not yet answered. */
  readonly pressing?: boolean | undefined;
  /** The held slide pressed. */
  readonly onReleaseHeld?: (() => void) | undefined;
  readonly confirmation?: ReleaseConfirmation | undefined;
  readonly presses: (stopped: StoppedStep | undefined) => ReadonlyArray<ProcessPress>;
  readonly beside?: ReactNode;
  /** What is still read before the press can go (`WAIT_WORDS`): the press spins, nothing beside it. */
  readonly reading?: string | undefined;
  readonly onPress: (press: ProcessPress, stopped: StoppedStep | undefined) => void;
  /** What the reader's step needs before its press: the values production's vault lacks. */
  readonly needs?: ReactNode;
  /** The keys added to production's vault for it: its first step says them once pressed. */
  readonly added?: ReadonlyArray<string> | undefined;
  /** What else comes of it, under what goes out: the same from the offer until it is live. */
  readonly also?: ReactNode;
  /** Under its press, or its steps; given where it stopped where it says that. */
  readonly foot: ReactNode | ((stopped: StoppedStep | undefined) => ReactNode);
  /**
   * No steps, its one line alone: nothing to release, or a roll back the reader may not make
   * (`releaseSheetOffers`), where none of its steps would run.
   */
  readonly alone?: string | undefined;
  /** Under its one line alone: whose it is, and where that is chosen (`ReleaseOthersFoot`). */
  readonly aloneFoot?: ReactNode;
  /** Live: back to the release before it, where there is one; its sheet asks first. */
  readonly goBack?: (() => void) | undefined;
  /** The card's version field, behind its settings press beside the title (the sheet keeps it under). */
  readonly version?: ReactNode;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  const { reader } = props;
  // Drawn as the card in every opening: its line and its foot's way to every release, where given.
  const look = useReleaseLook();
  const card = look.kind === "card" ? look : NO_CARD;
  const failedStep = props.steps.find((step) => step.state === "failed");
  const stopped: StoppedStep | undefined =
    failedStep === undefined
      ? undefined
      : { name: failedStep.name, service: props.failedService, reason: props.why };
  const presses = props.presses(stopped);
  const process = releaseProcessOf({
    tag: props.tag,
    outcome: props.outcome,
    replaces: props.replaces,
    steps: props.steps,
    frontDoor: props.frontDoor,
    released: props.released,
    mayRelease: props.releaser === undefined && props.alone === undefined,
    releaser: props.releaser,
    rollback: props.rollback,
    failedPresses: stopped === undefined ? NO_PRESSES : presses,
    creation: props.creation,
    why: props.why,
    finding: props.finding,
    added: props.added,
  });
  const onPress = (press: ProcessPress) => props.onPress(press, stopped);
  // Nothing to release: no version of its own, so what Production runs heads it.
  const nothing = props.alone !== undefined && props.rollback !== true;
  const title = nothing
    ? RELEASE_SHEET_WORDS.nothing(
        props.replaces.kind === "release" && props.pushes !== true ? props.replaces.tag : undefined,
      )
    : RELEASE_SHEET_WORDS.title(
        props.rollback === true ? "rollback" : "release",
        props.tag,
        props.outcome,
      );
  const foot = typeof props.foot === "function" ? props.foot(stopped) : props.foot;
  // Release, offered, is a slide in the card and the sheet alike; any other press stands on its step.
  const slides =
    props.outcome.kind === "offered" && presses.some((press) => press.act === "release");
  const release = () => {
    const press = presses.find((candidate) => candidate.act === "release");
    if (press !== undefined) onPress(press);
  };
  const { outcome } = props;
  const delivered = outcome.kind === "released";
  // On its way, it is said where it was slid, in that slide's room: nothing else of the card moves.
  const runs = outcome.kind === "releasing" && props.alone === undefined;
  const [stepsOpen, setStepsOpen] = useState(false);
  const busy = props.rollback === true ? RELEASE_CARD_WORDS.rollBackBusy : RELEASE_CARD_WORDS.busy;
  const run = runs
    ? {
        ...releaseRun({
          steps: props.steps,
          ran:
            props.released === undefined
              ? undefined
              : formatElapsed(reader.now - Date.parse(props.released.at)),
          busy,
        }),
        steps: { open: stepsOpen, onOpen: setStepsOpen },
      }
    : props.pressing === true
      ? { words: busy }
      : undefined;
  const replaced = props.replaces.kind === "release" ? props.replaces.tag : null;
  // Under a head of its own, that head says it runs from the press on, before HQ's gate does.
  const tray = use(ReleaseTrayContext);
  const { onSent, onHeld } = tray ?? {};
  const held = props.held === true && outcome.kind === "offered";
  useEffect(() => {
    if (onHeld === undefined || !held) return undefined;
    onHeld(true);
    return () => onHeld(false);
  }, [held, onHeld]);
  const { pushes } = props;
  const sent = runs && props.rollback !== true ? props.tag : undefined;
  useEffect(() => {
    if (onSent === undefined || sent === undefined) return undefined;
    onSent({ tag: sent, runs: replaced, ...(pushes === undefined ? {} : { pushes }) });
    return () => onSent(undefined);
  }, [onSent, pushes, replaced, sent]);
  // Once it stopped, the steps lead with its way out, the changes under them past a rule.
  const stepsShown = props.alone === undefined && !delivered && !slides && !runs;
  const steps = (
    <ProcessLine
      needs={stepsShown ? props.needs : undefined}
      onPress={onPress}
      process={process}
      reader={reader}
      writing={props.writing}
      yours={
        presses.length === 0 ? null : (
          <>
            {presses.map((press) => (
              <StepPress
                key={`${press.act}:${press.target ?? ""}`}
                onPress={onPress}
                press={press}
              />
            ))}
            {props.reading === undefined ? null : (
              <Spinner aria-label={props.reading} size="sm" tone="muted" />
            )}
            {props.beside}
          </>
        )
      }
    />
  );
  return (
    <ReleaseCardFrame
      foot={
        (nothing && card.onAll !== undefined) ||
        (delivered && (card.onAll !== undefined || props.goBack !== undefined)) ? (
          <ReleaseCardAll
            onAll={card.onAll}
            onRollBack={
              delivered && props.goBack !== undefined
                ? { label: RELEASE_SHEET_WORDS.rollBackPress, press: props.goBack }
                : undefined
            }
          />
        ) : undefined
      }
      // The version is the releaser's to set: a reader HQ does not let release gets no settings.
      action={
        slides && props.version !== undefined && props.releaser === undefined ? (
          <ReleaseVersionMenu>{props.version}</ReleaseVersionMenu>
        ) : undefined
      }
      line={
        props.rollback === true ? (
          // A roll back names what Production runs until it is live; its title, the version it goes back to.
          props.replaces.kind === "release" && !delivered ? (
            <Text render={<p />} variant="description">
              {RELEASE_CARD_WORDS.runs(props.replaces.tag)}
            </Text>
          ) : undefined
        ) : runs ? (
          <ReleaseCardLineText line={releasingLine(props.tag, replaced, pushes)} />
        ) : card.line == null || nothing ? undefined : (
          <ReleaseCardLineText line={card.line} />
        )
      }
      live={delivered && outcome.receipt === undefined}
      title={
        nothing
          ? title
          : props.rollback === true
            ? title
            : outcome.kind === "released" && outcome.receipt !== undefined
              ? outcome.receipt.label
              : (outcome.kind === "failed" || outcome.kind === "stalled") &&
                  outcome.git !== undefined
                ? GIT_MISS_WORDS[outcome.git]
                : held
                  ? RELEASE_HELD
                  : outcome.kind === "offered" ||
                      outcome.kind === "releasing" ||
                      outcome.kind === "released" ||
                      outcome.kind === "failed"
                    ? RELEASE_CARD_WORDS.title[outcome.kind]
                    : title
      }
      titleId={props.titleId}
    >
      <ReleaseCardBody>
        {props.seat === undefined ? null : <ReleaseSeat seat={props.seat} />}
        {props.alone === undefined ? null : (
          <div className="grid gap-2">
            <SheetLine words={props.alone} />
            {props.aloneFoot}
          </div>
        )}
        {!stepsShown ? null : (
          <Card className="shrink-0" size="sm" variant="flat">
            {steps}
            {foot}
          </Card>
        )}
        {props.children}
        {slides || runs ? props.needs : null}
        {props.also == null ? null : (
          <div className="grid shrink-0 gap-1.5 empty:hidden">{props.also}</div>
        )}
        {!delivered || props.alone !== undefined ? null : (
          <div className="grid shrink-0 gap-2.5 empty:hidden">{foot}</div>
        )}
      </ReleaseCardBody>
      <ReleaseCardFoot>
        {/* The slide, then what it started, in one room from the offer until it is live; its steps
            open over it. A reader HQ does not let release gets no slide: the line names who can,
            and under it where who releases is chosen. */}
        {runs || (slides && props.releaser === undefined) ? (
          <Collapsible
            className="grid shrink-0"
            onOpenChange={setStepsOpen}
            open={runs && stepsOpen}
          >
            <CollapsiblePanel>
              <div className="pb-4">{steps}</div>
            </CollapsiblePanel>
            <ReleaseSlide
              beside={runs ? undefined : props.beside}
              confirmation={props.confirmation}
              held={props.writing}
              onHeld={props.onReleaseHeld}
              onRelease={release}
              reading={props.reading}
              rollback={props.rollback}
              run={run}
              tag={props.tag}
            />
          </Collapsible>
        ) : null}
        {card.ask === undefined || props.alone !== undefined ? null : <ReleaseAsk ask={card.ask} />}
        {/* Under the slide: why it is held, once pressed. */}
        {props.alone !== undefined || delivered || stepsShown ? null : foot}
      </ReleaseCardFoot>
    </ReleaseCardFrame>
  );
}

/**
 * A release to a Zerops production, from its offer to live, as a change's sheet is drawn: its
 * title, What goes out, open, and the slide that releases at its foot, or whoever may release where
 * it is not the reader's; one line under it says why the press is held. Pressed, that slide's track
 * is the release on its way until it is live (`releaseRun`), HQ's steps of it in production (build,
 * deploy, check, live) folded over it. Stopped, its steps lead (`ProcessLine`), at the one that
 * failed with its way out, What goes out under the rule.
 */
function ProductionReleaseView(props: ReleaseReviewViewProps) {
  const { rows, press, tag, outcome } = props;
  const offered = outcome.kind === "offered";
  // Still to come: what is said of it stands from the offer until it is live.
  const ahead = offered || outcome.kind === "releasing";
  const checkedVersion =
    props.version === undefined || !offered
      ? undefined
      : releaseVersionField(props.version.value, props.version.tags);
  const look = useReleaseLook();
  const [onlyYours, setOnlyYours] = useState(false);
  const [logShown, setLogShown] = useState<string>();
  const onStage =
    props.hasStage && props.changesPending !== true
      ? {
          total: rows.length,
          running: rows.filter((row) => row.stage === "on-stage").length,
          went: rows.filter((row) => row.stage === "went-on-stage").length,
        }
      : undefined;
  const model = releaseReview({
    tag,
    git: undefined,
    gate: props.gate,
    permission: props.permission,
    changes: props.changesPending === true ? undefined : rows.length,
    onStage,
    services: props.services,
    replaces: props.replaces,
    outcome,
    productionMoved: props.productionMoved,
    now: props.now,
  });
  // Not read yet is no refusal: the steps hold their places and the press waits.
  const reading =
    offered &&
    ((!props.gate.allowed && props.gate.reason === RELEASE_CHECKING) ||
      (props.gate.allowed && props.servicePlanPending === true));
  const blocked = offered && !reading && !props.gate.allowed;
  // Nothing to release is nothing to plan: no steps, no version to name.
  const nothing = blocked && model.verdict.tone === "done";
  // HQ's plan not said, or not read: what the release lists is known all the same, and stands.
  const unread = offered && (reading || props.servicePlanFailure !== undefined);
  const plan = unread ? undefined : props.servicePlan;
  // Before the press, HQ's review; once pressed, what the release records.
  const effects = releaseEffectsSaid(
    offered ? { plan, tag } : { effects: props.effects, plan, ...(ahead ? { tag } : {}) },
  );
  const tagsAhead = offered || (props.tags?.recorded === undefined && plan !== undefined);
  const tagLines = tagsAhead
    ? releaseTagsSaid({ tag: props.tag, pushes: plan?.tags })
    : releaseTagsSaid({
        tag: props.tag,
        tags: props.tags?.recorded,
        pushing: props.tags?.pushing ?? NO_REPOS,
      });
  const services = unread ? (props.listed ?? props.services) : props.services;
  const refused = press.kind === "refused" ? press.reason : undefined;
  const problems =
    press.kind === "refused"
      ? press.problems
      : (props.servicePlanProblems ??
        (outcome.kind === "failed" ? outcome.problems : props.problems));
  const fix = releaseSheetFix(problems, model.verdict.fix);

  const frontDoor = props.production?.frontDoor;
  // HQ's steps once production's rollout is this release's; before, each is still to come.
  const steps =
    props.steps ?? (offered || outcome.kind === "releasing" ? RELEASE_STEPS_AHEAD : NO_STEPS);
  const stop = releaseStopReason(props.progress);
  const stopReason = releaseStoppedWords(outcome, props.progress);
  const vaultReading = offered && props.gate.allowed && props.values?.state === "reading";
  // What production's vault lacks is added first: the release waits on each, named.
  const values = props.values?.state === "known" ? props.values : undefined;
  const lacking = offered && values !== undefined ? valuesLacking(values.steps) : NO_VALUES;
  // The hook's one answer (`releasePressState`); held, the slide still takes the press and says why.
  const mayRelease = offered && props.releasePress.kind === "ready";
  // HQ does not offer this reader the release: its step names who may, and offers them nothing.
  const releaser = props.permission?.allowed === false ? PROCESS_STEP.releaser(false) : undefined;
  const { reader } = props;
  const presser =
    props.started?.by === undefined
      ? undefined
      : props.started.by === "you"
        ? reader.person
        : props.started.by;
  const stops = outcome.kind === "failed" || outcome.kind === "stalled";
  // A release the reader pressed that stopped is theirs to take on: its failed step is their step.
  const theirsStopped = stops && presser !== undefined && presser.id === reader.person.id;
  const goOn = stoppedPressOf({ outcome: outcome.kind, theirs: theirsStopped, next: props.next });
  const renewal = props.keyRenewal?.run ?? NOT_RENEWING;
  const onRenew = props.keyRenewal?.onRenew;
  const fixProblem = (stoppedAt: StoppedStep | undefined): ReleaseSheetFix =>
    fix?.problem ?? releaseFailureFix(tag, stoppedAt?.service, stoppedAt?.reason);
  const asksMate = mateFixes(problems, props.fixer);
  const runAgain = props.wayOut?.runAgain;
  // The stopped release's way out, the one production's Work page offers, from the same facts
  // (`wayOutInputOf`, `failedDeployWayOut`); this sheet adds what only it knows.
  const wayOutOf = (stoppedAt: StoppedStep | undefined) =>
    props.wayOut === undefined
      ? undefined
      : failedDeployWayOut(
          wayOutInputOf({
            ...props.wayOut.facts,
            mayRenewKey: onRenew !== undefined,
            fixer: props.fixer !== undefined && props.fixer !== "",
            log: stoppedAt?.service !== undefined && props.logOf?.(stoppedAt.service) !== undefined,
            goOn: goOn?.kind,
          }),
        );
  // Nothing to release offers no release: no slide is drawn for a press with nothing to do.
  const presses = (stoppedAt: StoppedStep | undefined): ReadonlyArray<ProcessPress> =>
    offered && !nothing
      ? asksMate
        ? [askPress(props.fixer)]
        : model.primary === undefined
          ? []
          : [
              {
                act: "release",
                label: model.primary.label,
                tip: model.consequence,
                look: "primary",
              },
            ]
      : stops
        ? wayOutStepPresses(wayOutOf(stoppedAt) ?? NO_WAY_OUT, {
            runAgain,
            fixer: props.fixer === "" ? undefined : props.fixer,
            next: goOn?.kind === "review-next" ? goOn.tag : undefined,
          })
        : [];
  const onPress = (pressed: ProcessPress, stoppedAt: StoppedStep | undefined) => {
    switch (pressed.act) {
      case "release":
        props.onRelease();
        return;
      case "release-again":
        props.onReviewNew?.();
        return;
      case "ask-to-fix":
        props.onFix(fixProblem(stoppedAt));
        return;
      case "run-again":
        if (runAgain !== undefined && !runAgain.running) runAgain.onRunAgain();
        return;
      case "open-log":
        setLogShown((shown) => (shown === undefined ? stoppedAt?.service : undefined));
        return;
      default:
        return;
    }
  };
  const log = logShown === undefined ? undefined : props.logOf?.(logShown);
  const offers = releaseSheetOffers({
    kind: "release",
    outcome: outcome.kind,
    press: press.kind,
    allowed: props.permission?.allowed,
    version:
      props.version === undefined || nothing
        ? undefined
        : { changing: false, invalid: checkedVersion?.error !== undefined },
    rollBackTo: props.rollBackTo,
    refusal: press.kind === "refused" ? press.code : undefined,
  });
  const rollBackTo = offers.rollBackOffer ? props.rollBackTo : undefined;
  const planWait =
    offered && props.servicePlanFailure === undefined && checkedVersion?.error === undefined
      ? reading || vaultReading
        ? props.gate.allowed && !vaultReading
          ? (props.servicePlanWait ?? "started")
          : "started"
        : undefined
      : undefined;
  // Said under the steps where the press is held or refused: the steps draw no reason of their own.
  // Who may not act is told HQ's sentence for why (`releaserOf`).
  const held = !offered
    ? undefined
    : props.permission?.allowed === false
      ? props.permission.reason === ""
        ? undefined
        : { words: props.permission.reason }
      : refused !== undefined
        ? // HQ's findings say why, once: the refusal's own sentence is theirs.
          problems !== undefined && problems.length > 0
          ? undefined
          : {
              words: inProductionWords(refused, props.environmentName),
              tone: "failed" as const,
              // Its words say to review it again: the press that does is beside them.
              ...(offers.reviewAgain
                ? {
                    again: {
                      label: REVIEW_AGAIN,
                      onPress: () => {
                        props.onReviewNew?.();
                        props.onRetryServicePlan?.();
                      },
                    },
                  }
                : {}),
            }
        : props.servicePlanFailure !== undefined
          ? {
              words:
                problems !== undefined && problems.length > 0
                  ? "Nothing is released until this is fixed."
                  : inProductionWords(props.servicePlanFailure, props.environmentName),
              tone: "failed" as const,
              again: {
                label: servicePlanUnanswered(props.servicePlanFailure) ? TRY_AGAIN : REVIEW_AGAIN,
                onPress: () => props.onRetryServicePlan?.(),
              },
            }
          : blocked && (problems === undefined || problems.length === 0)
            ? { words: inProductionWords(model.verdict.why, props.environmentName) }
            : // A held Release pressed says why, where nothing above says it already.
              props.releaseSaid === undefined
              ? undefined
              : { words: props.releaseSaid };
  // Why it stopped, where its failed step is not the reader's own to say it.
  const stopped =
    stops && !theirsStopped && props.progress?.creation?.state !== "not-known"
      ? inProductionWords(model.verdict.why, props.environmentName)
      : undefined;
  // HQ's own note on what it asked for at the press, where it left one.
  const answer = useReleaseDeployAnswer(press);
  const answerNote = releaseNoteSaid({
    note: answer.note,
    stopped: stop?.reason,
    reasonGone: renewal.kind === "renewed",
    environmentName: props.environmentName,
  });
  const receipt = outcome.kind === "released" ? outcome.receipt?.line : undefined;
  // The card lists every change, scrolling inside; where the reader's own go out beside the
  // team's, it can list only theirs.
  const yours = rows.filter((row) => row.mine === true).length;
  // The card's line names who may release; HQ's why for a refused reader would say it twice.
  const saysWho = look.kind === "card" && look.line != null && props.permission?.allowed === false;
  const splits = yours > 0 && yours < rows.length;
  const listed = splits && onlyYours ? rows.filter((row) => row.mine === true) : rows;
  const deployed = new Set([
    ...releasePlanned(plan, services),
    ...(props.progress?.deploys ?? []).map((deploy) => deploy.service),
  ]);
  // The plan's own lines say what becomes of a version put there by hand. While it releases, a
  // service it redeploys is deploying — its step says so — and what it ran is no fact to be unable
  // to tell.
  const told = new Set([
    ...(plan?.byHand ?? []).map(({ service }) => service),
    ...(plan?.leftByHand ?? []),
    ...(outcome.kind === "releasing" ? deployed : []),
  ]);
  const untold = unread ? [] : props.untold.filter((service) => !told.has(service));
  const listsOut =
    rows.length > 0 ||
    props.outside !== undefined ||
    props.changesPending === true ||
    untold.length > 0 ||
    props.comparisonFailure !== undefined;
  const foot = (stoppedAt: StoppedStep | undefined) => {
    const wayOut = stops ? wayOutOf(stoppedAt) : undefined;
    const renews = wayOut?.presses.some((each) => each.act === "renew-key") === true;
    return (
      <>
        <HqProblems asked={asksMate} problems={problems} />
        {held === undefined || saysWho ? null : <SheetLine {...held} />}
        {offered ? (
          <ReleaseOthersFoot onAccess={props.project.onAccess} others={props.others} />
        ) : null}
        {/* A step that failed says why itself: said here only where none did. */}
        {stopped === undefined || stoppedAt !== undefined ? null : (
          <SheetLine tone="failed" words={stopped} />
        )}
        {/* Run again where HQ holds it from the reader: who may press it. */}
        {stoppedAt === undefined || wayOut?.heldBy === undefined ? null : (
          <SheetLine words={wayOut.heldBy} />
        )}
        {stoppedAt === undefined || runAgain?.refused == null ? null : (
          <SheetLine tone="failed" words={runAgain.refused} />
        )}
        {!stops || stoppedAt === undefined ? null : (
          <CopyDetails
            details={() =>
              releaseSupportDetails({
                project: props.project.name ?? undefined,
                environment: props.environmentName,
                zeropsProject: props.zeropsProject,
                tag,
                step: stoppedAt.name,
                reason: stoppedAt.reason,
                rollout: props.rollout,
                service: stoppedAt.service,
                deploys: props.progress?.deploys ?? [],
                startedAt: props.started?.at,
              })
            }
          />
        )}
        {!renews || onRenew === undefined ? null : (
          <div className="flex items-center gap-2">
            <Button
              disabled={renewal.kind === "working"}
              onClick={onRenew}
              size="sm"
              variant="secondary"
            >
              {renewal.kind === "working" ? "Renewing" : keyRenewPress(renewal)}
            </Button>
          </div>
        )}
        {log === undefined || logShown === undefined ? null : (
          <DeployLogDetails
            key={log.target.jobId}
            projectId={log.projectId}
            service={logShown}
            target={log.target}
          />
        )}
        {answerNote === undefined ? null : <SheetLine words={answerNote} />}
        {receipt === undefined || answerNote?.includes(receipt) === true ? null : (
          <SheetLine words={receipt} />
        )}
      </>
    );
  };
  return (
    <ReleaseSheet
      project={props.project}
      seat={props.seat}
      added={offered || values === undefined ? undefined : valuesAdded(values.steps)}
      also={
        <>
          {props.halves === undefined || !ahead ? null : <SheetLine words={props.halves} />}
          <ReleaseEffectsSaid effects={effects} />
          <ReleaseTagLines lines={tagLines} tags={tagsAhead ? undefined : props.tags} />
        </>
      }
      needs={
        !ahead ? undefined : props.values?.state === "unread" ? (
          <SheetLine words={props.values.words} />
        ) : values === undefined ? undefined : (
          <ReleaseValueRows values={{ steps: values.steps, onSave: values.onSave }} />
        )
      }
      beside={
        lacking.length > 0 ? (
          // What the held press waits on, beside it: the rows over it are where it is done.
          <Text render={<span />} variant="remark">
            {valuesHoldWords(lacking)}
          </Text>
        ) : null
      }
      reading={planWait === undefined ? undefined : WAIT_WORDS[planWait]}
      held={
        releaser === undefined &&
        checkedVersion?.error === undefined &&
        !nothing &&
        offered &&
        (blocked ||
          props.servicePlanFailure !== undefined ||
          (problems !== undefined && problems.length > 0))
      }
      foot={foot}
      goBack={
        rollBackTo === undefined || props.onRollBack === undefined
          ? undefined
          : () => props.onRollBack?.(rollBackTo)
      }
      version={
        offers.version === null || props.version === undefined ? undefined : (
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion?.error}
            version={props.version}
          />
        )
      }
      alone={nothing ? model.verdict.why : undefined}
      onClose={props.onClose}
      onPress={onPress}
      outcome={outcome}
      presses={presses}
      reader={reader}
      released={
        presser === undefined || props.started?.at === undefined
          ? undefined
          : { by: presser, at: props.started.at }
      }
      releaser={releaser}
      replaces={props.replaces}
      creation={props.progress?.creation}
      failedService={stop?.service}
      frontDoor={
        frontDoor && {
          // Its steps print the person's own domain only, never a generated hostname.
          host: frontDoor.ownDomain ? frontDoor.host : undefined,
          part: frontDoor.service,
          open: frontDoor.open,
        }
      }
      pressing={press.kind === "running"}
      onReleaseHeld={props.onReleaseHeld}
      confirmation={
        plan === undefined
          ? undefined
          : {
              owner: props.reviewOwner,
              tag,
              selection: props.reviewSelection,
              basis: plan.basis,
              hash: plan.hash,
              gaps: plan.vault.gaps,
              byHand: plan.byHand,
            }
      }
      steps={steps}
      tag={tag}
      titleId={props.titleId}
      why={stops ? (stopReason ?? model.verdict.why) : undefined}
      finding={props.wayOut?.finding}
      writing={offered && !mayRelease && !asksMate}
    >
      {!listsOut ? null : (
        <WhatGoesOut
          count={props.changesPending === true ? undefined : String(rows.length)}
          filter={
            !splits || props.changesPending === true ? undefined : (
              <YoursFilter
                all={rows.length}
                onlyYours={onlyYours}
                onChange={setOnlyYours}
                yours={yours}
              />
            )
          }
          outcome={outcome}
          reading={props.changesPending === true && offered}
          said={
            props.changesPending === true || rows.length === 0
              ? undefined
              : outcome.kind === "released"
                ? RELEASE_CARD_WORDS.shipped(rows.length, yours, splits && onlyYours)
                : offered && releaser !== undefined
                  ? RELEASE_CARD_WORDS.waits(rows.length, yours, splits && onlyYours)
                  : // On its way it says what it said as it was offered: its list is the same.
                    offered || outcome.kind === "releasing"
                    ? RELEASE_CARD_WORDS.goesLive(rows.length, yours, splits && onlyYours)
                    : RELEASE_CARD_WORDS.carried(rows.length, yours, splits && onlyYours)
          }
        >
          {props.comparisonFailure === undefined ? null : (
            <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
          )}
          {props.changesPending === true ? (
            offered ? (
              <ReleaseRowsSkeleton count={props.expected ?? 1} />
            ) : null
          ) : rows.length === 0 ? null : (
            <ReleaseChangeRows appId={props.appId} onOpen={props.onOpenChange} rows={listed} />
          )}
          {model.verdict.state === "release-ready" && onStage?.running === 0 && onStage.went > 0 ? (
            <Text className="px-2.5 py-1.5" render={<p />} variant="description">
              {model.verdict.why}
            </Text>
          ) : null}
          {props.outside === undefined ? null : (
            <OutsideCommitsList
              appId={props.appId}
              onOpen={props.onOpenChange}
              outside={props.outside}
            />
          )}
          {untold.length === 0 || !untoldSaid(outcome.kind) ? null : (
            <Text className="px-2.5 py-1.5" render={<p />} variant="description">
              {UNTOLD_WORDS.release(untold, "this")}.
            </Text>
          )}
        </WhatGoesOut>
      )}
    </ReleaseSheet>
  );
}

const NO_VALUES: ReadonlyArray<ReleaseValueStep> = [];
const NOT_STARTED = { at: undefined, by: undefined } as const;
const NO_STEPS: ReadonlyArray<RolloutStep> = [];

/**
 * A release delivered to a branch of a repository: Mate's push is the hand-over, and what happens
 * after it is that repository's. Its sheet is a Zerops release's: the reader's step with Release,
 * or whoever may release; under it how the hand-over stands. Under the rule, What goes out, then
 * Where, folded: each repository and what it hands over.
 */
function GitReleaseView(
  props: ReleaseReviewViewProps & {
    readonly git: NonNullable<ReleaseReviewViewProps["git"]>;
  },
) {
  const { rows, press, tag, outcome, reader } = props;
  const offered = outcome.kind === "offered";
  const { version } = props;
  const checkedVersion =
    version === undefined || !offered
      ? undefined
      : releaseVersionField(version.value, version.tags);
  const model = releaseReview({
    tag,
    git: props.git,
    gate: props.gate,
    permission: props.permission,
    changes: props.changesPending === true ? undefined : rows.length,
    onStage: undefined,
    services: props.services,
    replaces: props.replaces,
    outcome,
    productionMoved: props.productionMoved,
    now: props.now,
  });
  const problems =
    press.kind === "refused"
      ? press.problems
      : outcome.kind === "failed"
        ? outcome.problems
        : props.problems;
  const refused = press.kind === "refused" ? press.reason : undefined;
  const ready = model.verdict.state === "release-ready";
  const invalid = checkedVersion?.error !== undefined;
  const { delivery } = props.git;
  // Not read yet is no refusal: the press waits, and a version that can't be is the field's to say.
  const reading =
    offered &&
    !invalid &&
    ((!props.gate.allowed && props.gate.reason === RELEASE_CHECKING) ||
      (props.gate.allowed &&
        (props.servicePlanPending === true ||
          delivery === undefined ||
          (delivery.release.allowed &&
            props.git.preflight === undefined &&
            props.git.check === undefined))));
  const nothing = offered && model.verdict.tone === "done";
  const releaser = props.permission?.allowed === false ? PROCESS_STEP.releaser(true) : undefined;
  const presser =
    props.started?.by === undefined || props.started.by === "you"
      ? reader.person
      : props.started.by;
  const offers = releaseSheetOffers({
    kind: "release",
    outcome: outcome.kind,
    press: press.kind,
    allowed: props.permission?.allowed,
    version: version === undefined || nothing ? undefined : { changing: false, invalid },
    refusal: press.kind === "refused" ? press.code : undefined,
  });
  const asksMate = mateFixes(problems, props.fixer);
  // Held, the slide still stands with its version beside it, takes the press and says why.
  const release: ReadonlyArray<ProcessPress> =
    !offered || nothing || releaser !== undefined
      ? []
      : asksMate
        ? [askPress(props.fixer)]
        : [
            {
              act: "release",
              label: model.primary?.label ?? "Release",
              tip: model.consequence,
              look: "primary",
            },
          ];
  const found = problems !== undefined && problems.length > 0;
  // Its tag on GitHub, as a Zerops production's says it: before the press from HQ's review of this
  // very tag, once pressed from what the release records.
  const tagLines = offered
    ? releaseTagsSaid({ tag, pushes: props.servicePlan?.tags })
    : releaseTagsSaid({
        tag,
        tags: props.tags?.recorded,
        pushing: props.tags?.pushing ?? NO_REPOS,
      });
  return (
    <ReleaseSheet
      project={props.project}
      version={
        offers.version === null || version === undefined ? undefined : (
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion?.error}
            version={version}
          />
        )
      }
      foot={
        <>
          <HqProblems asked={asksMate} problems={problems} />
          {props.outcome.kind !== "offered" || props.halves === undefined ? null : (
            <SheetLine words={props.halves} />
          )}
          {refused === undefined || found ? null : (
            <SheetLine
              tone="failed"
              words={refused}
              again={
                offers.reviewAgain
                  ? {
                      label: REVIEW_AGAIN,
                      onPress: () => {
                        props.onReviewNew?.();
                        props.onRetryServicePlan?.();
                      },
                    }
                  : undefined
              }
            />
          )}
          {outcome.kind === "released" && outcome.receipt !== undefined ? (
            <SheetLine words={outcome.receipt.line} />
          ) : !offered ||
            ready ||
            reading ||
            invalid ||
            nothing ||
            releaser !== undefined ||
            refused !== undefined ||
            found ? null : (
            <SheetLine
              words={model.verdict.why}
              again={
                props.git.check !== undefined
                  ? {
                      label: servicePlanUnanswered(props.servicePlanFailure)
                        ? TRY_AGAIN
                        : REVIEW_AGAIN,
                      onPress: () => props.onRetryServicePlan?.(),
                    }
                  : undefined
              }
            />
          )}
          {(ready || reading || invalid) &&
          refused === undefined &&
          props.releaseSaid !== undefined ? (
            <SheetLine words={props.releaseSaid} />
          ) : null}
          <ReleaseTagLines lines={tagLines} tags={offered ? undefined : props.tags} />
          {offered ? (
            <ReleaseOthersFoot onAccess={props.project.onAccess} others={props.others} />
          ) : null}
          {offered || (model.delivery === undefined && props.git.delivery !== undefined) ? null : (
            <GitDeliveryStatus
              environment={{ tier: "production", target: props.git.attachment.target }}
              delivery={model.delivery}
              showDestination={false}
            />
          )}
          {props.comparisonFailure === undefined ? null : (
            <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
          )}
        </>
      }
      onClose={props.onClose}
      onPress={(pressed) => {
        if (pressed.act === "release") props.onRelease();
        if (pressed.act === "ask-to-fix" && problems !== undefined) {
          const fix = releaseSheetFix(problems, undefined);
          if (fix !== undefined) props.onFix(fix.problem);
        }
      }}
      outcome={outcome}
      presses={() => release}
      reader={reader}
      released={
        offered
          ? undefined
          : props.started?.at === undefined
            ? undefined
            : { by: presser, at: props.started.at }
      }
      releaser={releaser}
      replaces={props.replaces}
      steps={NO_STEPS}
      tag={tag}
      titleId={props.titleId}
      why={undefined}
      alone={nothing ? model.verdict.why : undefined}
      held={
        offered &&
        releaser === undefined &&
        !reading &&
        !invalid &&
        !nothing &&
        (!ready || found || refused !== undefined)
      }
      pushes
      pressing={press.kind === "running"}
      onReleaseHeld={props.onReleaseHeld}
      reading={reading ? WAIT_WORDS[props.servicePlanWait ?? "started"] : undefined}
      writing={!ready || invalid || press.kind === "running"}
    >
      {rows.length === 0 && props.outside === undefined ? null : (
        <WhatGoesOut count={String(rows.length)} outcome={outcome}>
          {rows.length === 0 ? null : (
            <ReleaseChangeRows appId={props.appId} onOpen={props.onOpenChange} rows={rows} />
          )}
          {props.outside === undefined ? null : (
            <OutsideCommitsList
              appId={props.appId}
              onOpen={props.onOpenChange}
              outside={props.outside}
            />
          )}
        </WhatGoesOut>
      )}
      {model.repositories === undefined || model.repositories.length === 0 ? null : (
        <WhereFold count={model.repositories.length}>
          {model.repositories.map((repo) => (
            <div key={repo.repository}>
              <p className="text-body leading-5.5 text-pretty">
                {repo.repository} ·{" "}
                {repo.included ? "Included" : `Left out: ${repo.reason ?? "Not ready"}`} ·{" "}
                {repo.sha == null ? (
                  "Nothing merged yet"
                ) : props.appId === undefined ? (
                  repo.sha.slice(0, 7)
                ) : (
                  <GitBrowserLink
                    to={gitCodeLink({ appId: props.appId, repo: repo.repository }, repo.sha)}
                  >
                    {repo.sha.slice(0, 7)}
                  </GitBrowserLink>
                )}
              </p>
              {repo.remote == null ? null : (
                <Text className="mt-1.5" render={<p />} variant="description">
                  {gitWhereLine("production", props.git.attachment.target, repo.remote.url)}
                  {repo.expiry === undefined ? null : <> · {repo.expiry}</>}
                </Text>
              )}
            </div>
          ))}
        </WhereFold>
      )}
    </ReleaseSheet>
  );
}

export function RollbackData({
  project,
  ...props
}: RollbackSheetDataProps & { readonly project: ReleaseSheetProject }) {
  // What runs is Production's, the roll back or not: its Open beside its name.
  const seat = useReleaseSeat(props.flow.groupId, true, undefined);
  return <RollbackReviewView {...useRollbackSheetData(props)} project={project} seat={seat} />;
}

export interface RollbackReviewViewProps {
  /** The project it is of: over its title, and its Board at its foot. */
  readonly project: ReleaseSheetProject;
  /** Under its title, Production's Open beside its name (`ReleaseSeat`). */
  readonly seat?: ReleaseSeatView | undefined;
  /** The earlier release production goes back to. */
  readonly tag: string;
  /** When the roll back was made, and who asked for it: "you", or the person. */
  readonly started?:
    | { readonly at: string | undefined; readonly by: "you" | ProcessPerson | undefined }
    | undefined;
  /** The tag the roll back makes. */
  readonly nextTag: string;
  readonly live: string | undefined;
  readonly services: ReadonlyArray<string>;
  /** What the roll back does to production besides its deploys (`rollbackEffectsSaid`). */
  readonly effects: ReturnType<typeof rollbackEffectsSaid>;
  readonly onRetryPlan: () => void;
  /**
   * HQ's steps of the roll back in production (`ReleaseRollout.steps`), once production's rollout
   * is the release it made; none before.
   */
  readonly steps?: ReadonlyArray<RolloutStep> | undefined;
  /** Each service and the commit it goes back to, its code where its repository is known. */
  readonly where: ReadonlyArray<{
    readonly service: string;
    readonly line: string;
    readonly code?: { readonly repository: string; readonly sha: string } | undefined;
  }>;
  /** The project's application in the Git browser; without it nothing links there. */
  readonly appId?: string | undefined;
  /** What production runs that the release does not: it leaves production. */
  readonly leaving: RollbackList;
  /** What the release lists that production does not run: it comes back. */
  readonly comingBack: RollbackList;
  /** Production's services whose commit cannot be told: what moves on them is not said. */
  readonly untold: ReadonlyArray<string>;
  /** A change row pressed: its review, in place. */
  readonly onOpenChange?: ((row: ReviewReleaseRow) => void) | undefined;
  /** HQ's rule for this person, its refusal in words; `undefined` while it cannot be asked. */
  readonly permission: ReleaseGate | undefined;
  /** Whose a roll back HQ does not let the reader make is (`rollbackOthersOf`). */
  readonly others?: ReleaseOthers | undefined;
  /** The release the roll back made: its tags on GitHub, as a release's (`ReleaseSheetTags`). */
  readonly tags?: ReleaseSheetTags | undefined;
  readonly press: ReviewPress;
  /** The person's own Mate a roll back that hasn't landed is handed to, the one they used last. */
  readonly fixer?: string | undefined;
  readonly onFix?: ((problem: ReleaseSheetFix) => void) | undefined;
  /** Where the tag it made stands, once it was made. */
  readonly outcome: ReleaseOutcome;
  /** Who reads the sheet: the roll back's steps are theirs or another's. */
  readonly reader: ProcessReader;
  readonly now: number;
  readonly titleId?: string | undefined;
  readonly onRollBack: () => void;
  readonly onClose: () => void;
}

/** One of a roll back's lists: its changes and how many, or what is said in their place. */
function RollbackListSection({
  title,
  side,
  list,
  onOpen,
  appId,
  children,
}: {
  readonly title: string;
  readonly side: RollbackSide;
  readonly list: RollbackList;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId: string | undefined;
  readonly children?: ReactNode;
}) {
  const fold = useReviewFold(true);
  const listed = list.state === "known" && list.rows.length > 0;
  return (
    <ReviewSection
      count={listed ? `${String(list.count)}${list.atLeast ? "+" : ""}` : undefined}
      fold={fold}
      title={title}
    >
      {listed ? (
        <ReleaseChangeRows appId={appId} onOpen={onOpen} rows={list.rows} />
      ) : list.state === "failed" && list.again !== undefined ? (
        <ZeropsReadFailure
          action="Compare again"
          reason={rollbackListNote(side, list)}
          again={list.again}
        />
      ) : (
        <Text render={<p />} variant="description">
          {rollbackListNote(side, list)}
          {list.state === "unrecorded" && list.compare !== undefined ? (
            <>
              {" · "}
              <Button onClick={list.compare} size="sm" variant="link">
                Compare
              </Button>
            </>
          ) : null}
        </Text>
      )}
      {children}
    </ReviewSection>
  );
}

/**
 * A roll back, as a release's sheet is drawn: its title names the version production goes back
 * to; its steps are the reader's Roll back (or whoever may), then HQ's steps of it in production
 * (`ReleaseRollout.steps`). Under the rule, what leaves production and what comes back, then
 * Where, folded: the commit each service goes back to.
 */
export function RollbackReviewView(props: RollbackReviewViewProps) {
  const { press, tag, reader } = props;
  const model = rollbackReview({
    comparisons: { leaving: props.leaving.state, comingBack: props.comingBack.state },
    tag,
    nextTag: props.nextTag,
    live: props.live,
    services: props.services,
    permission: props.permission,
    press,
    outcome: props.outcome,
    now: props.now,
  });
  const problems =
    press.kind === "refused"
      ? press.problems
      : props.outcome.kind === "failed"
        ? props.outcome.problems
        : undefined;
  const fix = releaseSheetFix(problems, model.verdict.fix);
  const { answer, services: answered } = useReleaseDeployAnswer(press);
  const untold = props.untold.filter((service) => !answered.has(service));
  const releaser = props.permission?.allowed === false ? PROCESS_STEP.releaser(false) : undefined;
  const pressed = press.kind === "running" || press.kind === "done";
  const outcome =
    pressed && props.outcome.kind === "offered" ? { kind: "releasing" as const } : props.outcome;
  // Who started it and when, from its own record (`releaseStarted`): never the time it is drawn.
  const started = props.started ?? NOT_STARTED;
  const startedBy =
    started.by === undefined ? undefined : started.by === "you" ? reader.person : started.by;
  // Its press is the roll back's own, in its words; a roll back that stopped is asked of its Mate.
  const asksMate = props.onFix !== undefined && mateFixes(problems, props.fixer);
  const presses: ReadonlyArray<ProcessPress> = asksMate
    ? [askPress(props.fixer)]
    : model.primary !== undefined && !pressed
      ? [{ act: "release", label: model.primary.label, tip: model.consequence, look: "primary" }]
      : fix !== undefined && props.onFix !== undefined
        ? [{ act: "ask-to-fix", ...PROCESS_PRESS.askToFix(props.fixer ?? ""), look: "quiet" }]
        : [];
  const said =
    model.verdict.tone === "attention" || model.verdict.tone === "failed"
      ? { words: model.verdict.why, tone: "failed" as const }
      : undefined;
  const offers = releaseSheetOffers({
    kind: "rollback",
    outcome: props.outcome.kind,
    press: press.kind,
    allowed: props.permission?.allowed,
  });
  // A roll back the reader may not make: HQ's words for why, alone, in the place of its steps.
  const refusal =
    props.permission?.allowed === false && props.permission.reason !== ""
      ? props.permission.reason
      : undefined;
  // Gone back: the version it was saved as, and that what it took off production comes again.
  const left =
    props.leaving.state === "known"
      ? props.leaving.rows.flatMap((row) => (row.change === undefined ? [] : [row.change.number]))
      : [];
  // No Production to go back: nothing leaves it and nothing comes, so its one line is all there is.
  const nothingRuns = !offers.steps && refusal !== undefined && props.live === undefined;
  const comesBackEmpty = props.comingBack.state === "known" && props.comingBack.rows.length === 0;
  const foot = (stoppedAt: StoppedStep | undefined) => (
    <>
      <HqProblems asked={asksMate} problems={problems} />
      {/* A step that failed says why itself: said here only where none did. */}
      {said === undefined || releaser !== undefined || stoppedAt !== undefined ? null : (
        <SheetLine {...said} />
      )}
      {refusal === undefined ? null : <SheetLine words={refusal} />}
      {props.effects.failure !== undefined ? (
        <SheetLine
          tone="failed"
          words={props.effects.failure}
          again={{ label: "Retry", onPress: props.onRetryPlan }}
        />
      ) : null}
      {outcome.kind === "released" ? (
        <SheetLine words={RELEASE_SHEET_WORDS.savedAs(props.nextTag, left)} />
      ) : null}
      {outcome.kind === "released" && outcome.receipt !== undefined ? (
        <SheetLine words={outcome.receipt.line} />
      ) : null}
      {pressed || outcome.kind !== "offered" ? (
        <ReleaseTagLines
          lines={releaseTagsSaid({
            tag: props.nextTag,
            tags: props.tags?.recorded,
            pushing: props.tags?.pushing ?? NO_REPOS,
          })}
          tags={props.tags}
        />
      ) : null}
    </>
  );
  return (
    <ReleaseSheet
      alone={offers.steps ? undefined : refusal}
      aloneFoot={
        <ReleaseOthersFoot
          nobody={NOBODY_ROLLS_BACK}
          onAccess={props.project.onAccess}
          others={props.others}
        />
      }
      project={props.project}
      seat={props.seat}
      also={<ReleaseEffectsSaid effects={props.effects} />}
      foot={foot}
      onClose={props.onClose}
      onPress={(pressedOne) => {
        if (pressedOne.act === "release") props.onRollBack();
        if (pressedOne.act === "ask-to-fix" && fix !== undefined) props.onFix?.(fix.problem);
      }}
      outcome={outcome}
      presses={() => presses}
      reader={reader}
      released={
        started.at === undefined || startedBy === undefined
          ? undefined
          : { by: startedBy, at: started.at }
      }
      releaser={releaser}
      replaces={
        props.live === undefined ? { kind: "unnamed" } : { kind: "release", tag: props.live }
      }
      rollback
      confirmation={
        props.effects.plan === undefined
          ? undefined
          : { tag, live: props.live, plan: props.effects.plan }
      }
      steps={
        props.steps ??
        (outcome.kind === "offered" || outcome.kind === "releasing"
          ? RELEASE_STEPS_AHEAD
          : NO_STEPS)
      }
      tag={tag}
      titleId={props.titleId}
      why={props.outcome.kind === "failed" ? model.verdict.why : undefined}
      reading={
        model.primary && props.effects.held && props.effects.failure === undefined && !asksMate
          ? RELEASE_READING
          : undefined
      }
      writing={
        ((model.primary?.enabled !== true || props.effects.held) && !asksMate) ||
        press.kind === "running"
      }
    >
      {nothingRuns ? null : (
        <RollbackListSection
          appId={props.appId}
          list={props.leaving}
          onOpen={props.onOpenChange}
          side="leaving"
          title={RELEASE_SHEET_WORDS.leaves(outcome, offers.steps)}
        >
          {untold.length === 0 || !untoldSaid(props.outcome.kind) ? null : (
            <Text className="mt-1.5" render={<p />} variant="description">
              {UNTOLD_WORDS.rollback(untold, tag)}.
            </Text>
          )}
        </RollbackListSection>
      )}
      {nothingRuns || comesBackEmpty ? null : (
        <RollbackListSection
          appId={props.appId}
          list={props.comingBack}
          onOpen={props.onOpenChange}
          side="coming-back"
          title={RELEASE_SHEET_WORDS.comesBack(outcome)}
        />
      )}
      {nothingRuns || (props.where.length === 0 && answer === undefined) ? null : (
        <WhereFold count={props.where.length}>
          <ReviewWhere
            answer={answer}
            rows={props.where.map(({ service, line, code }) => ({
              service,
              line,
              code:
                code === undefined || props.appId === undefined
                  ? undefined
                  : gitCodeLink({ appId: props.appId, repo: code.repository }, code.sha),
            }))}
          />
        </WhereFold>
      )}
    </ReleaseSheet>
  );
}
