import { HqProblems } from "./HqProblems";
import { GitDeliveryStatus } from "../GitDeliveryStatus";
/**
 * A release's review, and a roll back's (R5, R6), in the work card's anatomy (`WorkCardSheet`).
 *
 * Its title names the version; its card is the release's steps (`ProcessLine`), the one timeline:
 * the reader's own block first, holding the values production's vault lacks, a row each, and
 * their press with Change version number beside it, or whom the step waits on; then build, deploy,
 * `v0.1.8 → v0.1.9` at its end, the check and production answering. Pressed, the same steps tick
 * in place, the first saying under it what it added to production's vault, and it ends live, or
 * stopped on the step that stopped with the way out of that failure (S6). A verdict or why is one
 * line under them. While it reads, its places stand in the ready sheet's size.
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
  RELEASE_ASK_PRESS,
  ROLLBACK_ASK_PRESS,
  gitWhereLine,
  type GroupFlowAddress,
  releaseReview,
  releaseVersionField,
  rollbackReview,
  RELEASE_CHECKING,
  RELEASE_READING,
  RELEASE_READING_LATE,
  RELEASE_READING_WORKING,
  type ReleaseGate,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReleaseVersionSuggestion,
  type ReviewPress,
} from "@t3tools/client-runtime/zerops";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronRightIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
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
import { ProcessLine, StepPress } from "../process/ProcessLine";
import { WorkCardSheet } from "./WorkSheet";
import { BoardPressWords, MateFace, RunsThen, WordsOf } from "../primitives";
import { GitHubIcon } from "~/components/Icons";
import { cn } from "~/lib/utils";
import {
  PROCESS_PRESS_WORDS as PROCESS_PRESS,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  UNTOLD_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { DeployLogDetails } from "../ZeropsDeployLog";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";

import { keyRenewPress, NOT_RENEWING } from "~/zerops/renewDeployKey.logic";
import { useOpenReview, type ReviewTarget } from "~/zerops/review";
import { ZeropsReadFailure } from "../ZeropsReadFailure";
import { ReleaseChangeChip } from "../place/NextReleaseLinks";

import {
  RELEASE_CARD_WORDS,
  ReleaseCardAll,
  ReleaseCardFrame,
  ReleaseCardLineText,
  ReleaseCardRows,
  ReleaseSlide,
  ReleaseVersionMenu,
  useReleaseLook,
} from "./ReleaseCard";
import { ReleaseSeat } from "./ReleaseSeat";
import { ZeropsChangeReview } from "./ZeropsChangeReview";
import { ReleaseValueRows, type ReleasePlanValues, type ReleaseStepLog } from "./ZeropsReleasePlan";
import { useReleaseSteps, ZeropsReleaseSteps } from "./ZeropsReleaseSteps";
import {
  inProductionWords,
  releaseNoteSaid,
  releaseEffectsSaid,
  type ReleaseSheetEffects,
  releasePlanned,
  releaseProcessOf,
  RELEASE_SHEET_WORDS,
  releaseSheetOffers,
  stoppedPressOf,
  releaseStopReason,
  releaseFailureFix,
  releaseSupportDetails,
  wayOutStepPresses,
  SUPPORT_DETAILS_WORDS,
  untoldSaid,
  valuesAdded,
  valuesHoldWords,
  valuesLacking,
  type ReleasePressState,
  wordsNaming,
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
import { outsideCommitsWords, rollbackListNote, type RollbackSide } from "./ZeropsReview.logic";
import type { ReleaseWayOut } from "~/zerops/useReleaseWayOut";
import { failedDeployWayOut, wayOutInputOf } from "@t3tools/client-runtime/zerops/flow";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import {
  ReviewSection,
  ReviewWhere,
  useReviewFold,
  type ReviewReleaseRow,
} from "./ZeropsReviewSurface";
import { NOBODY_RELEASES, problemSaid } from "@t3tools/client-runtime/zerops/hq";
import { PressWithSentence } from "../PressWithSentence";
import { Button, InlineButton } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import {
  GitBrowserLink,
  gitCodeLink,
  gitCommitLink,
  useGitLinkProps,
  type GitLink,
} from "../gitBrowser/GitBrowserLink";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import {
  useReleaseDeployAnswer,
  useReleaseSeat,
  useReleaseSheetData,
  useReleaseSheetProject,
  useReleaseSheetRead,
  useRollbackSheetData,
  type OutsideCommits,
  type ReleaseAskView,
  type ReleaseAsking,
  type ReleaseSheetDataProps,
  type ReleaseSheetGit,
  type ReleaseSheetPlanWait,
  type ReleaseSheetProject,
  type RollbackAskView,
  type RollbackList,
  type RollbackSheetDataProps,
} from "~/zerops/useReleaseSheet";

export type {
  ReleaseAskView,
  ReleaseSheetProject,
  RollbackAskView,
  RollbackList,
} from "~/zerops/useReleaseSheet";

type ReleaseTarget = Extract<ReviewTarget, { readonly kind: "release" | "rollback" }>;

export function ZeropsReleaseReview({
  target,
  titleId,
  onClose,
}: {
  readonly target: ReleaseTarget;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const { detail, flow } = useReleaseSheetRead(target.groupId);
  const project = useReleaseSheetProject(target.groupId, onClose);
  const kind = target.kind === "release" ? "release" : "rollback";
  if (flow === undefined) {
    return <ReleaseReadingView kind={kind} onClose={onClose} project={project} titleId={titleId} />;
  }
  return target.kind === "release" ? (
    <ChangeSteps
      back="Release"
      groupId={target.groupId}
      onClose={onClose}
      review={(onOpenChange, shownTitleId) => (
        <ReleaseData
          detail={detail}
          flow={flow}
          onClose={onClose}
          onOpenChange={onOpenChange}
          project={project}
          tag={target.tag}
          titleId={shownTitleId}
        />
      )}
      titleId={titleId}
    />
  ) : (
    <ChangeSteps
      back="Roll back"
      groupId={target.groupId}
      onClose={onClose}
      review={(onOpenChange, shownTitleId) => (
        <RollbackData
          detail={detail}
          flow={flow}
          onClose={onClose}
          onOpenChange={onOpenChange}
          project={project}
          tag={target.tag}
          titleId={shownTitleId}
        />
      )}
      titleId={titleId}
    />
  );
}

/**
 * A release or a roll back, and a change it lists read in place, "← {back}" its way back: the
 * title is the shown step's.
 */
function ChangeSteps({
  back,
  groupId,
  titleId,
  onClose,
  review,
}: {
  readonly back: string;
  readonly groupId: string;
  readonly titleId: string;
  readonly onClose: () => void;
  /** The release's or the roll back's review, its rows opening their change, titled while shown. */
  readonly review: (
    onOpenChange: (row: ReviewReleaseRow) => void,
    titleId: string | undefined,
  ) => ReactNode;
}) {
  const steps = useReleaseSteps();
  const onChange = steps.step.view === "change";
  return (
    <ZeropsReleaseSteps
      change={
        steps.shown === undefined ? null : (
          <ZeropsChangeReview
            back={{ label: back, onPress: steps.back }}
            onClose={onClose}
            target={{ kind: "change", groupId, ...steps.shown }}
            titleId={onChange ? titleId : undefined}
          />
        )
      }
      release={review(steps.open, onChange ? undefined : titleId)}
      steps={steps}
    />
  );
}

export function ReleaseData({
  project,
  ...props
}: ReleaseSheetDataProps & { readonly project: ReleaseSheetProject }) {
  const openReview = useOpenReview();
  const card = useReleaseLook().kind === "card";
  const data = useReleaseSheetData(props);
  const seat = useReleaseSeat(
    props.flow.groupId,
    data.outcome.kind !== "offered",
    data.tag,
    // The app bar's card goes before what its seat opens; a sheet stays under it.
    card ? props.onClose : undefined,
  );
  return (
    <ReleaseReviewView
      {...data}
      onRollBack={(tag) => {
        // The app bar's card goes as its change rows do; a sheet stays and shows the roll back.
        props.onClose();
        openReview({ kind: "rollback", groupId: props.flow.groupId, tag });
      }}
      project={project}
      seat={seat}
    />
  );
}

/** Where a release's sheet sits and leads on: its project's press over the title, the Board at its foot. */
function ProjectWays(project: ReleaseSheetProject) {
  return {
    trail:
      project.name === undefined ? undefined : (
        <Button
          aria-label={MATE_BAR_WORDS.projectSaid(project.name, null)}
          onClick={project.onProject}
          size="sm"
          variant="ghost-muted"
        >
          {project.name}
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      ),
    base: (
      <Button className="w-full justify-start" onClick={project.onBoard} variant="ghost">
        <BoardPressWords board={project.board} />
      </Button>
    ),
  };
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
      <Skeleton aria-hidden="true" className="mt-2.5 h-2.5 w-44" shape="pill" surface="card" />
    );
  }
  return (
    <>
      <Text className="mt-1.5" render={<p />} variant="description">
        {outsideCommitsWords(outside.count, outside.atLeast)}
        {list.state === "closed" ? (
          <>
            {" · "}
            <Button onClick={list.onShow} size="sm" variant="link">
              Show commits
            </Button>
          </>
        ) : null}
      </Text>
      {list.state === "reading" ? (
        <Loading className="mt-1.5" label="Comparing" shape="words" />
      ) : null}
      {list.state === "failed" ? (
        <ZeropsReadFailure action="Compare again" reason={list.reason} again={list.again} />
      ) : null}
      {list.state === "known" ? (
        <ReleaseChangeRows appId={appId} onOpen={onOpen} rows={list.rows} />
      ) : null}
      {list.state === "known" && list.rows.length < outside.count ? (
        <Text
          className="mt-1.5"
          render={<p />}
          variant="description"
        >{`The newest ${String(list.rows.length)} are shown.`}</Text>
      ) : null}
    </>
  );
}
/** The commits a release carries that no change landed: how many, and their list once asked for. */

export interface ReleaseReviewViewProps {
  /** The project it is of: over its title, and its Board at its foot. */
  readonly project: ReleaseSheetProject;
  readonly problems?: ReadonlyArray<ReleaseSheetProblem> | undefined;
  /**
   * What the release reads that production's vault lacks: `reading` while its code and
   * production's vault are read (the plan stays, the button waits), then each value a row of the
   * reader's step over its press, the button waiting on them; none where it cannot be told.
   */
  readonly values?:
    | { readonly state: "reading" }
    | ({ readonly state: "known" } & ReleasePlanValues)
    | undefined;
  /** Read from HQ for these exact immutable release inputs, never reconstructed in the browser. */
  readonly servicePlan?: ReleaseSheetServicePlan | undefined;
  /**
   * What the release does to Production besides its deploys once pressed, each as HQ says it went
   * (`Release.effects`); none where that is not known.
   */
  readonly effects?: ReleaseSheetEffects;
  readonly servicePlanPending?: boolean | undefined;
  /** How long that read has been waited for, as the person saw it wait; just begun where unsaid. */
  readonly servicePlanWait?: ReleaseSheetPlanWait | undefined;
  /** The input the release still waits on, for the tab's diagnostics alone: never said to a person. */
  readonly waitingOn?: string | undefined;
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
  /** The ask to release, where HQ does not let the reader release (`releaseAskOf`). */
  readonly ask?: ReleaseAskView | undefined;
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
  /** A release pressed while what goes out is read, waiting to go. */
  readonly releaseQueued?: boolean | undefined;
  /** Release: sent where it may go now, waiting where what goes out is read, else it says why. */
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
const ROWS_SHOWN = 6;

/**
 * A release, or a roll back, before its project is read: its sheet in the size it has once ready —
 * a step for the press and two after it, one change in What goes out. Nothing here is taken back
 * when the reads land.
 */
export function ReleaseReadingView({
  kind,
  project,
  titleId,
  onClose,
}: {
  readonly kind: "release" | "rollback";
  readonly project: ReleaseSheetProject;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  return (
    <WorkCardSheet
      {...ProjectWays(project)}
      card={<ReleaseStepsSkeleton />}
      onClose={onClose}
      title={RELEASE_SHEET_WORDS.title(kind)}
      titleId={titleId}
    >
      <WhatGoesOut outcome={OFFERED}>
        <ReleaseRowsSkeleton count={1} />
      </WhatGoesOut>
    </WorkCardSheet>
  );
}

const OFFERED = { kind: "offered" } as const;

/** The fold of what goes out, open, with its count. */
export function WhatGoesOut({
  outcome,
  count,
  said,
  filter,
  children,
}: {
  readonly outcome: ReleaseOutcome;
  /** Over the card's rows, where the reader's changes go out beside the team's: all or only theirs. */
  readonly filter?: ReactNode;
  /** How much goes out in one line, as the release's card says it over the rows. */
  readonly said?: string | undefined;
  readonly count?: string | undefined;
  readonly children: ReactNode;
}) {
  const fold = useReviewFold(true);
  if (useReleaseLook().kind === "card")
    return (
      <ReleaseCardRows filter={filter} words={said}>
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

/** The steps' places while nothing of the release is read: the press's, a deploy's, live's. */
function ReleaseStepsSkeleton() {
  return (
    <ol aria-busy="true" className="m-0 grid min-w-0 list-none gap-4 p-0">
      {[0, 1, 2].map((index) => (
        <li
          className="grid min-h-6 grid-cols-[24px_minmax(0,1fr)] items-center gap-x-3"
          key={index}
        >
          <Skeleton className="size-6" shape="pill" surface="card" />
          <Skeleton
            className={index === 0 ? "h-7 w-32" : index === 1 ? "h-2.5 w-28" : "h-2.5 w-40"}
            shape={index === 0 ? "block" : "pill"}
            surface="card"
          />
        </li>
      ))}
    </ol>
  );
}

/** The changes' places while HQ has not listed them: as many rows as it counted, in their size. */
function ReleaseRowsSkeleton({ count }: { readonly count: number }) {
  return (
    <ul aria-busy="true" className={ROWS}>
      {Array.from({ length: Math.max(1, Math.min(count, ROWS_SHOWN)) }, (_, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- Places, alike and never reordered.
        <li className={ROW} key={index}>
          <Skeleton className="h-4.5 w-7" shape="pill" surface="card" />
          <Skeleton className="h-2.5 w-14" shape="pill" surface="card" />
          <Skeleton
            className={index % 2 === 0 ? "h-2.5 w-64" : "h-2.5 w-48"}
            shape="pill"
            surface="card"
          />
        </li>
      ))}
    </ul>
  );
}

/** The rows' one grid: each title on one edge, whoever made its change before it. */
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

const ROWS = "-mx-2.5 m-0 grid list-none grid-cols-[auto_auto_minmax(0,1fr)] gap-x-2.5 p-0";
const ROW =
  "col-span-full grid min-h-10 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong";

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
    <ul className={ROWS}>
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
      {row.face === undefined ? (
        <GitHubIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      ) : (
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
  const parts = (
    <span className={cn(ROW, "pointer-fine:group-hover/row:bg-item-hover")}>
      {row.change === undefined ? <span /> : <ReleaseChangeChip number={row.change.number} />}
      <ReleaseRowMaker row={row} />
      <Text
        className={card ? "font-normal" : undefined}
        render={<span />}
        truncate
        variant="heading"
      >
        {row.title}
      </Text>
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

/** HQ's plan read, at the press's side: its wait's words, then that it is late, with Try again. */
const WAIT_WORDS: Record<ReleaseSheetPlanWait, string> = {
  started: RELEASE_READING,
  working: RELEASE_READING_WORKING,
  late: RELEASE_READING_LATE,
};
/** Asks HQ now, where it has not answered; where it answered that it could not, it reviews again. */
const TRY_AGAIN = "Try again";
const REVIEW_AGAIN = "Review again";

function PlanWait({
  wait,
  onAgain,
  waitingOn,
}: {
  readonly wait: ReleaseSheetPlanWait;
  readonly onAgain: (() => void) | undefined;
  readonly waitingOn?: string | undefined;
}) {
  return (
    <Text
      aria-live="polite"
      className="inline-flex min-w-0 items-center gap-1.5"
      data-release-plan-state={wait}
      data-release-waiting-on={waitingOn}
      render={<span />}
      variant="remark"
    >
      <Spinner aria-hidden="true" size="xs" tone="muted" />
      {WAIT_WORDS[wait]}
      {wait === "late" && onAgain !== undefined ? (
        <InlineButton data-release-plan-again="" onClick={onAgain}>
          {TRY_AGAIN}
        </InlineButton>
      ) : null}
    </Text>
  );
}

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

const askedWords = (by: "you" | string | null): string =>
  by === "you" ? "You asked to release this." : `${by ?? "Someone"} asked to release this.`;

/**
 * Under an offered release's steps, the ask to release: its press for a developer HQ does not
 * let release, that nobody can release it where nobody may, or who asked already.
 */
function ReleaseAskFoot({ view }: { readonly view: ReleaseAskView | undefined }) {
  if (view === undefined) return null;
  const { ask } = view;
  switch (ask.kind) {
    case "none":
      return null;
    case "asked":
      return <SheetLine words={askedWords(view.askedBy)} />;
    case "nobody":
      return <SheetLine words={NOBODY_RELEASES} />;
    case "ask":
      return <ReleaseAskPress asking={view} />;
  }
}

/**
 * The ask to release, its press with what it does said beside it, not behind a hover (who sees
 * the ask, and where), and HQ's refusal under it: the one ask, of a release and of the first one.
 */
export function ReleaseAskPress({
  asking,
  to,
}: {
  readonly asking: ReleaseAsking;
  /** The one person HQ names who can release, when it names one: the ask is to them. */
  readonly to?: string | undefined;
}) {
  return (
    <>
      <div className="grid justify-items-start gap-1.5" data-release-ask="">
        <PressWithSentence
          disabled={asking.asking}
          label={
            asking.asking
              ? RELEASE_ASK_PRESS.running
              : to === undefined
                ? RELEASE_ASK_PRESS.label
                : RELEASE_ASK_PRESS.labelTo(to)
          }
          onClick={asking.onAsk}
          size="sm"
        />
        <Text render={<p />} variant="remark">
          {to === undefined ? RELEASE_ASK_PRESS.sentence : RELEASE_ASK_PRESS.sentenceTo(to)}
        </Text>
      </div>
      {asking.refused === undefined ? null : <SheetLine tone="failed" words={asking.refused} />}
    </>
  );
}

/** That an ask to roll back stands, and when: the reader's own, or whoever made it first. */
const rollbackAskedWords = (by: "you" | string | null, at: string): string =>
  `${by === "you" || by === null ? ROLLBACK_ASK_PRESS.asked : `${by} asked`} · ${at}`;

/**
 * Under a roll back the reader may not make, the ask to roll back (`releaseSheetOffers`): its
 * press, then in the press's place and height that the ask stands and when.
 */
function RollbackAskFoot({
  offer,
  view,
  reader,
}: {
  readonly offer: "ask" | "asked" | null;
  readonly view: RollbackAskView | undefined;
  readonly reader: ProcessReader;
}) {
  if (offer === null || view === undefined) return null;
  const asked = view.ask.kind === "ask" ? view.ask.asked : null;
  return (
    <>
      <div className="flex min-h-7 items-center" data-rollback-ask={offer}>
        {offer === "asked" && asked !== null ? (
          <Text render={<p />} variant="remark">
            {rollbackAskedWords(view.askedBy, reader.clock(asked.at))}
          </Text>
        ) : (
          <PressWithSentence
            disabled={view.asking}
            label={view.asking ? ROLLBACK_ASK_PRESS.running : ROLLBACK_ASK_PRESS.label}
            onClick={view.onAsk}
            sentence={ROLLBACK_ASK_PRESS.sentence}
            size="sm"
          />
        )}
      </div>
      {view.refused === undefined ? null : <SheetLine tone="failed" words={view.refused} />}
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

/** Beside the press, whose words name the version it tags: the way to name another. */
function AnotherVersion({ onPress }: { readonly onPress: () => void }) {
  return (
    <Text render={<span />} variant="remark">
      <InlineButton onClick={onPress} tone="muted">
        {RELEASE_SHEET_WORDS.anotherVersion}
      </InlineButton>
    </Text>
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
  /** Its Release pressed and not yet answered. */
  readonly pressing?: boolean | undefined;
  /**
   * Its Release cannot go now (`releasePressState`): the slide is drawn held and still takes the
   * press, which says why (`onReleaseHeld`). Absent, `writing` holds it.
   */
  readonly releaseHeld?: boolean | undefined;
  /** The held slide pressed. */
  readonly onReleaseHeld?: (() => void) | undefined;
  /** Its Release pressed while what goes out is read: on its way, it goes once that is read. */
  readonly releaseQueued?: boolean | undefined;
  readonly presses: (stopped: StoppedStep | undefined) => ReadonlyArray<ProcessPress>;
  readonly beside?: ReactNode;
  readonly onPress: (press: ProcessPress, stopped: StoppedStep | undefined) => void;
  /** What the reader's step needs before its press: the values production's vault lacks. */
  readonly needs?: ReactNode;
  /** The keys added to production's vault for it: its first step says them once pressed. */
  readonly added?: ReadonlyArray<string> | undefined;
  /** Under its steps; given where it stopped where it says that. */
  readonly foot: ReactNode | ((stopped: StoppedStep | undefined) => ReactNode);
  /**
   * No steps, its one line alone: nothing to release, or a roll back the reader may not make
   * (`releaseSheetOffers`), where none of its steps would run.
   */
  readonly alone?: string | undefined;
  /** Under its one line alone: what the reader may do about it (`RollbackAskFoot`). */
  readonly aloneFoot?: ReactNode;
  /** The card's version field, behind its settings press beside the title (the sheet keeps it under). */
  readonly version?: ReactNode;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  const { reader } = props;
  const look = useReleaseLook();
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
    // Its failed step is the reader's where they have a way out of it: its presses stand there.
    failedYours: stopped !== undefined && presses.length > 0,
    why: props.why,
    finding: props.finding,
    added: props.added,
  });
  const onPress = (press: ProcessPress) => props.onPress(press, stopped);
  // Nothing to release: no version of its own, so what Production runs heads it.
  const nothing = props.alone !== undefined && props.rollback !== true;
  const title = nothing
    ? RELEASE_SHEET_WORDS.nothing(
        props.replaces.kind === "release" ? props.replaces.tag : undefined,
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
  const stepPresses = slides ? presses.filter((press) => press.act !== "release") : presses;
  const slideHeld = props.releaseHeld ?? props.writing;
  const slideBusy = props.pressing === true || props.releaseQueued === true;
  if (look.kind === "card") {
    const { outcome } = props;
    const live = outcome.kind === "released";
    // The steps lead, the changes under them past a rule, while it runs and once it stopped alike.
    const stepsShown = props.alone === undefined && !live && !slides;
    const changesShown = props.children !== undefined;
    const steps = (
      <ProcessLine
        needs={props.needs}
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
              {props.beside}
            </>
          )
        }
      />
    );
    return (
      <ReleaseCardFrame
        foot={
          (nothing || live) && look.onAll !== undefined ? (
            <ReleaseCardAll onAll={look.onAll} />
          ) : undefined
        }
        // The version is the releaser's to set: a reader HQ does not let release gets no settings.
        action={
          slides && props.version !== undefined && props.releaser === undefined ? (
            <ReleaseVersionMenu>{props.version}</ReleaseVersionMenu>
          ) : undefined
        }
        line={
          look.line == null || nothing || props.rollback === true ? undefined : (
            <ReleaseCardLineText line={look.line} />
          )
        }
        live={live}
        title={
          nothing
            ? title
            : props.rollback === true
              ? title
              : outcome.kind === "offered" ||
                  outcome.kind === "releasing" ||
                  outcome.kind === "released" ||
                  outcome.kind === "failed"
                ? RELEASE_CARD_WORDS.title[outcome.kind]
                : title
        }
        titleId={props.titleId}
      >
        {/* What goes out stays in the card's room, scrolling inside its list: the slide stays in reach. */}
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-4 pb-5">
          {props.seat === undefined ? null : <ReleaseSeat seat={props.seat} />}
          {props.alone === undefined ? null : (
            <div className="grid gap-2">
              <SheetLine words={props.alone} />
              {props.aloneFoot}
            </div>
          )}
          {stepsShown ? steps : null}
          {stepsShown && changesShown ? <Separator /> : null}
          {changesShown ? props.children : null}
          {slides ? props.needs : null}
          {/* Releasing, its steps and the app bar say so: no dead press repeats it under them. A
              reader HQ does not let release gets no slide either: the line names who can, and Ask
              to release under it is their one press. */}
          {slides && props.releaser === undefined ? (
            <ReleaseSlide
              beside={props.beside}
              busy={slideBusy}
              held={slideHeld}
              onHeld={props.onReleaseHeld}
              onRelease={release}
              rollback={props.rollback}
              tag={props.tag}
            />
          ) : null}
          {/* Under the slide: what it says (the version's field once asked for) is set below it. */}
          {props.alone !== undefined ? null : foot}
        </div>
      </ReleaseCardFrame>
    );
  }
  return (
    <WorkCardSheet
      {...ProjectWays(props.project)}
      lead={
        !nothing && props.replaces.kind === "release" ? (
          <RunsThen version={props.replaces.tag} />
        ) : undefined
      }
      sites={props.seat === undefined ? undefined : <ReleaseSeat seat={props.seat} />}
      card={
        props.alone !== undefined ? undefined : (
          <div className="grid min-w-0 gap-4">
            <ProcessLine
              needs={props.needs}
              onPress={onPress}
              process={process}
              reader={reader}
              writing={props.writing}
              yours={
                stepPresses.length === 0 ? null : (
                  <>
                    {stepPresses.map((press) => (
                      <StepPress
                        key={`${press.act}:${press.target ?? ""}`}
                        onPress={onPress}
                        press={press}
                      />
                    ))}
                    {slides ? null : props.beside}
                  </>
                )
              }
            />
            {slides ? (
              <ReleaseSlide
                beside={props.beside}
                busy={slideBusy}
                held={slideHeld}
                onHeld={props.onReleaseHeld}
                onRelease={release}
                rollback={props.rollback}
                tag={props.tag}
              />
            ) : null}
          </div>
        )
      }
      foot={
        props.alone !== undefined ? (
          <>
            <SheetLine words={props.alone} />
            {props.aloneFoot}
          </>
        ) : (
          foot
        )
      }
      onClose={props.onClose}
      title={title}
      titleId={props.titleId}
      titleWords={<WordsOf words={wordsNaming(title)} />}
    >
      {props.children}
    </WorkCardSheet>
  );
}

/**
 * A release to a Zerops production, from its offer to live, as a change's sheet is drawn: its
 * title, then its steps in the card's line (`ProcessLine`) — the reader's face where the step is
 * theirs, with the slide that releases under the line, whoever may release where it is not, then HQ's steps of it in production
 * (build, deploy, check, live) — ticking in place once pressed, and ending live or stopped at the step that failed
 * with its way out; one line under them says why the press is held or what stopped. Under the
 * rule, What goes out, open. The sheet holds its ready size while it reads: the press stands
 * held, HQ's wait beside it.
 */
function ProductionReleaseView(props: ReleaseReviewViewProps) {
  const { rows, press, tag, outcome } = props;
  const offered = outcome.kind === "offered";
  const checkedVersion =
    props.version === undefined || !offered
      ? undefined
      : releaseVersionField(props.version.value, props.version.tags);
  const look = useReleaseLook();
  const card = look.kind === "card";
  const [allRows, setAllRows] = useState(false);
  const [onlyYours, setOnlyYours] = useState(false);
  const [logShown, setLogShown] = useState<string>();
  const [changing, setChanging] = useState(false);
  const model = releaseReview({
    tag,
    git: undefined,
    gate: props.gate,
    permission: props.permission,
    changes: props.changesPending === true ? undefined : rows.length,
    onStage:
      props.hasStage && props.changesPending !== true
        ? { total: rows.length, running: rows.filter((row) => row.stage === "on-stage").length }
        : undefined,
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
  const effects = releaseEffectsSaid(offered ? { plan } : { effects: props.effects });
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
  const stopReason = stop?.reason;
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
  const stops =
    outcome.kind === "failed" || outcome.kind === "stalled" || outcome.kind === "superseded";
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
        : { changing, invalid: checkedVersion?.error !== undefined },
    rollBackTo: props.rollBackTo,
    refusal: press.kind === "refused" ? press.code : undefined,
  });
  const fieldShown = offers.version === "field";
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
    stops && !theirsStopped
      ? inProductionWords(model.verdict.why, props.environmentName)
      : undefined;
  // HQ's own note on what it asked for at the press, where it left one.
  const answer = useReleaseDeployAnswer(press);
  const answerNote = releaseNoteSaid({
    note: answer.note,
    stopped: stopReason,
    reasonGone: renewal.kind === "renewed",
    environmentName: props.environmentName,
  });
  // The sheet is the list's one home and folds it; the card lists every change, scrolling inside.
  // The reader's own changes beside the team's: the card can list only theirs where both go out.
  const yours = rows.filter((row) => row.mine === true).length;
  // The card's line names who may release; HQ's why for a refused reader would say it twice.
  const saysWho = look.kind === "card" && look.line != null && props.permission?.allowed === false;
  const splits = card && yours > 0 && yours < rows.length;
  const listed = splits && onlyYours ? rows.filter((row) => row.mine === true) : rows;
  const shown = allRows || card ? listed : listed.slice(0, ROWS_SHOWN);
  const deployed = new Set([
    ...releasePlanned(plan, services),
    ...(props.progress?.deploys ?? []).map((deploy) => deploy.service),
  ]);
  // While it releases, a service it redeploys is deploying — its step says so — and what it ran
  // is no fact to be unable to tell.
  const untold =
    outcome.kind === "releasing"
      ? props.untold.filter((service) => !deployed.has(service))
      : props.untold;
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
        {!offered || props.halves === undefined ? null : <SheetLine words={props.halves} />}
        {effects.map(({ key, words }) => (
          <SheetLine key={key} words={words} />
        ))}
        {offered ? <ReleaseAskFoot view={props.ask} /> : null}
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
        {!fieldShown || card || props.version === undefined ? null : (
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion?.error}
            version={props.version}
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
        {rollBackTo === undefined || props.onRollBack === undefined ? null : (
          <div className="flex">
            <Button onClick={() => props.onRollBack?.(rollBackTo)} size="sm" variant="secondary">
              {RELEASE_SHEET_WORDS.rollBackPress}
            </Button>
          </div>
        )}
      </>
    );
  };
  return (
    <ReleaseSheet
      project={props.project}
      seat={props.seat}
      added={offered || values === undefined ? undefined : valuesAdded(values.steps)}
      needs={
        !offered || values === undefined ? undefined : (
          <ReleaseValueRows values={{ steps: values.steps, onSave: values.onSave }} />
        )
      }
      beside={
        planWait !== undefined ? (
          <PlanWait
            onAgain={props.onRetryServicePlan}
            wait={planWait}
            waitingOn={props.waitingOn}
          />
        ) : lacking.length > 0 ? (
          // What the held press waits on, beside it: the rows over it are where it is done.
          <Text render={<span />} variant="remark">
            {valuesHoldWords(lacking)}
          </Text>
        ) : offers.version === "another" && !card ? (
          <AnotherVersion onPress={() => setChanging(true)} />
        ) : null
      }
      foot={foot}
      version={
        !card || offers.version === null || props.version === undefined ? undefined : (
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
      failedService={
        props.progress?.deploys.find((job) => job.state === "failed" || job.state === "refused")
          ?.service
      }
      frontDoor={
        frontDoor && {
          // Its steps print the person's own domain only, never a generated hostname.
          host: frontDoor.ownDomain ? frontDoor.host : undefined,
          part: frontDoor.service,
          open: frontDoor.open,
        }
      }
      pressing={press.kind === "running"}
      releaseHeld={offered && props.releasePress.kind === "held" && !asksMate}
      onReleaseHeld={props.onReleaseHeld}
      releaseQueued={props.releaseQueued}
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
          said={
            props.changesPending === true || rows.length === 0
              ? undefined
              : outcome.kind === "released"
                ? RELEASE_CARD_WORDS.shipped(rows.length, yours, splits && onlyYours)
                : offered
                  ? (releaser === undefined
                      ? RELEASE_CARD_WORDS.goesLive
                      : RELEASE_CARD_WORDS.waits)(rows.length, yours, splits && onlyYours)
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
            <ReleaseChangeRows appId={props.appId} onOpen={props.onOpenChange} rows={shown} />
          )}
          {listed.length > shown.length ? (
            <Button onClick={() => setAllRows(true)} size="sm" variant="ghost">
              Show {listed.length - shown.length} more
            </Button>
          ) : null}
          {props.outside === undefined ? null : (
            <OutsideCommitsList
              appId={props.appId}
              onOpen={props.onOpenChange}
              outside={props.outside}
            />
          )}
          {untold.length === 0 || !untoldSaid(outcome.kind) ? null : (
            <Text className="mt-1.5" render={<p />} variant="description">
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
  const card = useReleaseLook().kind === "card";
  const [changing, setChanging] = useState(false);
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
    version:
      version === undefined
        ? undefined
        : { changing, invalid: checkedVersion?.error !== undefined },
    refusal: press.kind === "refused" ? press.code : undefined,
  });
  const fieldShown = offers.version === "field";
  const asksMate = mateFixes(problems, props.fixer);
  const release: ReadonlyArray<ProcessPress> = !offered
    ? []
    : asksMate
      ? [askPress(props.fixer)]
      : model.primary === undefined
        ? []
        : [{ act: "release", label: model.primary.label, tip: model.consequence, look: "primary" }];
  const found = problems !== undefined && problems.length > 0;
  return (
    <ReleaseSheet
      project={props.project}
      beside={
        offers.version === "another" && !card ? (
          <AnotherVersion onPress={() => setChanging(true)} />
        ) : null
      }
      version={
        !card || offers.version === null || version === undefined ? undefined : (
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
          {ready || releaser !== undefined || refused !== undefined || found ? null : (
            <SheetLine words={model.verdict.why} />
          )}
          {offered ? <ReleaseAskFoot view={props.ask} /> : null}
          {offered ? null : (
            <GitDeliveryStatus
              environment={{ tier: "production", target: props.git.attachment.target }}
              delivery={props.git.delivery}
              showDestination={false}
            />
          )}
          {props.comparisonFailure === undefined ? null : (
            <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
          )}
          {!fieldShown || card || version === undefined ? null : (
            <ReleaseVersionField
              disabled={press.kind === "running"}
              error={checkedVersion?.error}
              version={version}
            />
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
      writing={!ready || checkedVersion?.error !== undefined || press.kind === "running"}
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

function RollbackData({
  project,
  ...props
}: RollbackSheetDataProps & { readonly project: ReleaseSheetProject }) {
  // What runs is Production's, the roll back or not: its tiles under its name.
  const seat = useReleaseSeat(props.flow.groupId, true, undefined);
  return <RollbackReviewView {...useRollbackSheetData(props)} project={project} seat={seat} />;
}

export interface RollbackReviewViewProps {
  /** The project it is of: over its title, and its Board at its foot. */
  readonly project: ReleaseSheetProject;
  /** Under its title, Production's tiles under its name (`ReleaseSeat`). */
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
  /** The ask to roll back, where HQ does not let the reader roll back (`rollbackAskOf`). */
  readonly ask?: RollbackAskView | undefined;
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

const NO_ROLLBACK_ASK = { kind: "none" } as const;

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
    rollback: { tag, ask: props.ask?.ask ?? NO_ROLLBACK_ASK },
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
  const comesBackEmpty = props.comingBack.state === "known" && props.comingBack.rows.length === 0;
  const foot = (stoppedAt: StoppedStep | undefined) => (
    <>
      <HqProblems asked={asksMate} problems={problems} />
      {/* A step that failed says why itself: said here only where none did. */}
      {said === undefined || releaser !== undefined || stoppedAt !== undefined ? null : (
        <SheetLine {...said} />
      )}
      {refusal === undefined ? null : <SheetLine words={refusal} />}
      {outcome.kind === "released" ? (
        <SheetLine words={RELEASE_SHEET_WORDS.savedAs(props.nextTag, left)} />
      ) : null}
    </>
  );
  return (
    <ReleaseSheet
      alone={offers.steps ? undefined : refusal}
      aloneFoot={<RollbackAskFoot offer={offers.ask} reader={reader} view={props.ask} />}
      project={props.project}
      seat={props.seat}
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
      steps={
        props.steps ??
        (outcome.kind === "offered" || outcome.kind === "releasing"
          ? RELEASE_STEPS_AHEAD
          : NO_STEPS)
      }
      tag={tag}
      titleId={props.titleId}
      why={
        props.outcome.kind === "failed" || props.outcome.kind === "superseded"
          ? model.verdict.why
          : undefined
      }
      writing={(model.primary?.enabled !== true && !asksMate) || press.kind === "running"}
    >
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
      {comesBackEmpty ? null : (
        <RollbackListSection
          appId={props.appId}
          list={props.comingBack}
          onOpen={props.onOpenChange}
          side="coming-back"
          title={RELEASE_SHEET_WORDS.comesBack(outcome)}
        />
      )}
      {props.where.length === 0 && answer === undefined ? null : (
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
