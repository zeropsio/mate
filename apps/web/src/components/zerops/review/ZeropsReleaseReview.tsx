import { useAppWork } from "~/zerops/useAppWork";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import { problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { HqProblems } from "./HqProblems";
import { GitDeliveryStatus, gitWhereLine } from "../GitDeliveryStatus";
/**
 * A release's review, and a roll back's (R5, R6).
 *
 * What goes live — one row per change, its Mate's face and when it merged — and what happens in
 * production: the steps HQ runs, in its order, a creation per service production lacks, a deploy
 * per service, and production answering (`ZeropsReleasePlan`). One button does all of it and names
 * the version. Pressed, it stays: the same steps tick in place, and it ends live, or stopped on
 * the step that stopped with the way out of that failure (S6). The sheet is as tall as what it
 * says: while it reads, its places stand in the ready sheet's size, a step the plan brings more
 * only pushes the buttons down, and from the press they never rise.
 *
 * Each change row opens that change's review in place (`ZeropsReleaseSteps`): the change, merged,
 * and "← Release" back to where the release was.
 *
 * A roll back is the same review, naming the version production goes back to and the new tag
 * that carries it: what leaves production and what comes back, each change by its title and its
 * Mate, as HQ compares them from what production runs (`rollbackReads`), each opening its review
 * in place with "← Roll back".
 *
 * The views take every read handed in, so the harness shows each state.
 */
import {
  cannotTellWhatRuns,
  changePressWords,
  type GroupFlowAddress,
  outsideMoved,
  carriedMoved,
  changesCountWords,
  holdReleaseFacts,
  releaseFailureOf,
  movedCommits,
  movedCount,
  releaseFacts,
  releaseFollows,
  releaseOutcomeOf,
  releaseReview,
  releaseStageMarks,
  releaseStep,
  releaseVersionField,
  releaseVersionSuggestions,
  reviewAge,
  rollbackFromHistories,
  rollbackOnItsWay,
  rollbackReads,
  rollbackReview,
  RELEASE_CHECKING,
  RELEASE_READING,
  RELEASE_READING_LATE,
  RELEASE_READING_WORKING,
  RELEASE_TAKES,
  rollbackServices,
  shortCommit,
  stageRead,
  stageStandings,
  WORK_GROUP_WORDS,
  WORK_PLACE_WORDS,
  WORK_PRESS_WORDS,
  type CompareRead,
  type Moved,
  type ProductionRun,
  type ReleaseEntry,
  type ReleaseFacts,
  type ReleaseGate,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReleaseVersionSuggestion,
  type ReviewPress,
  productionProjectOf,
} from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { Input } from "~/components/ui/input";
import { Row } from "~/components/ui/row";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";

import { putLiveAddress } from "~/zerops/putLive.logic";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useFixMates } from "~/zerops/fixMates";
import { useOwnDomainOffer } from "~/zerops/ownDomain";
import { useAccountDataOptional, useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import {
  NO_ANSWER_IN_TIME,
  releaseRequestOf,
  type HqAppDetailRead,
} from "@t3tools/client-runtime/data";
import type { ReleaseVaultGap } from "@t3tools/shared/hqRelease";
import { vaultOutcome } from "../vault/vaultOutcome.logic";
import { keyRenewPress, NOT_RENEWING } from "~/zerops/renewDeployKey.logic";
import { useRunningNow } from "~/zerops/activity/useRunningNow";
import { useDeployKeyRenewal } from "~/zerops/useEnvironmentOperation";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import {
  useReleasePlanWait,
  useReleaseServicePlan,
  type ReleasePlanWait,
} from "~/zerops/useReleaseServicePlan";
import { useMateNames, useProjectFlows, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useOpenReview, type ReviewTarget } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useNowMs, useSecondsNowMs } from "~/zerops/useNowMs";
import { ZeropsReadFailure } from "../ZeropsReadFailure";
import { useReleaseComparisons, type ComparedCommits } from "~/zerops/useReleaseComparisons";
import { useZeropsReviewMates, type ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { GrowsInPlace, RunningClock } from "../system";
import { ZeropsChangeReview } from "./ZeropsChangeReview";
import {
  ReleasePlan,
  ReleasePlanSkeleton,
  WordsOf,
  type ReleasePlanValues,
  type ReleaseStepLog,
} from "./ZeropsReleasePlan";
import { useReleaseSteps, ZeropsReleaseSteps } from "./ZeropsReleaseSteps";
import { StageLinePress } from "../work/StageLinePress";
import { releaseStepBar, workReleaseActivity } from "../work/mergedStep.logic";
import type { WorkBarModel } from "../work/workBar.logic";
import { stageLine, type StageStanding } from "@t3tools/client-runtime/zerops/work/stageLine";
import { mergedStageStanding } from "../work/stageLine.logic";
import { useWorkRecovery } from "../work/useWorkRecovery";
import { useAddEnvironment, useEnvironmentQuestionFacts } from "~/zerops/useAddEnvironment";
import {
  inProductionWords,
  keyRenewedSteps,
  productionBusyWords,
  releaseRunning,
  releaseNoteSaid,
  releaseSheetSteps,
  releaseStepWords,
  releaseStopReason,
  releaseSubtitle,
  valuesHoldWords,
  valuesLacking,
  wordsNaming,
  type KeyRenewal,
  type ReleaseProgress,
  type ReleaseValueStep,
  type ReleaseValueWrite,
} from "./releaseSheet.logic";
import { useGroupName } from "./reviewReads";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import {
  productionBefore,
  releaseChangeRows,
  releaseOfferRows,
  outsideCommitsWords,
  productionCode,
  reviewKindLine,
  rollbackListNote,
  type ReleaseChangeRow,
  type ReleaseStageMark,
  type RollbackSide,
} from "./ZeropsReview.logic";
import {
  ReviewReleaseRows,
  ReviewSection,
  ReviewWhere,
  ZeropsReviewSurface,
  type ReviewButton,
  type ReviewPrimaryButton,
  type ReviewReleaseRow,
} from "./ZeropsReviewSurface";
import { useReviewDeploys } from "../ZeropsDeployAnswer";
import {
  deployAnswerSaid,
  deployLogTarget,
  jobInFlight,
  type HqJob,
} from "@t3tools/client-runtime/zerops/hq";
import { useDeployAnswerFollowing } from "~/zerops/activity/useDeployAnswerFollowing";
import { Button, InlineButton } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { GitBrowserLink, gitCodeLink } from "../gitBrowser/GitBrowserLink";
import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
import { Text } from "~/components/ui/text";
import { ReleaseWorkGroups } from "../work/ReleaseWorkGroups";
import { RELEASE_WORK_FOLD } from "../work/releaseWork.logic";

type ReleaseTarget = Extract<ReviewTarget, { readonly kind: "release" | "rollback" }>;

export interface ReleasePanelContent {
  readonly title: string;
  readonly titleAction?: ReactNode;
  readonly changes:
    | ReadonlyArray<
        Pick<ReviewReleaseRow, "key" | "title" | "face" | "mate" | "mergedAt" | "work"> & {
          readonly number?: number | undefined;
          readonly sub?: string | undefined;
        }
      >
    | undefined;
  readonly otherChanges?: ReactNode;
  readonly status?: ReactNode;
  readonly body: ReactNode;
  readonly bar: WorkBarModel<() => void>;
}

type RenderReleasePanel = (content: ReleasePanelContent) => ReactNode;

/** A release the review lists from what HQ recorded; an HQ that records none is compared instead. */
const COMPARED = { compare: true } as const;
/** What production runs and builds from, read from the store; nothing is compared. */
const PLANNED = { plan: true } as const;

export function ZeropsReleaseReview(
  props: { readonly onClose: () => void } & (
    | {
        readonly frame?: "dialog";
        readonly target: ReleaseTarget;
        readonly titleId: string;
      }
    | {
        readonly frame: "panel";
        readonly target: Extract<ReleaseTarget, { readonly kind: "release" }>;
        readonly renderPanel: RenderReleasePanel;
        readonly onLive: () => void;
      }
  ),
) {
  const { target, onClose } = props;
  // What a release lists is its application's detail: held while it is drawn.
  const detail = useHqAppDetail(target.groupId);
  const { flows } = useProjectFlows(
    useMemo(() => [target.groupId], [target.groupId]),
    PLANNED,
  );
  const flow = flows.get(target.groupId);
  const name = useGroupName(target.groupId);
  if (props.frame === "panel") {
    return flow === undefined ? (
      <ReleaseReadingView name={name} onClose={onClose} renderPanel={props.renderPanel} />
    ) : (
      <ReleaseData
        detail={detail}
        flow={flow}
        name={name}
        onClose={onClose}
        onLive={props.onLive}
        renderPanel={props.renderPanel}
      />
    );
  }
  const { titleId } = props;
  const kind = target.kind === "release" ? "release" : "rollback";
  if (flow === undefined && target.kind === "release") {
    return <ReleaseReadingView name={name} onClose={onClose} titleId={titleId} />;
  }
  if (flow === undefined) {
    return (
      <ZeropsReviewSurface
        consequence="Nothing is tagged from here until the project is read."
        kind={kind}
        kindLabel={name ?? reviewKindLine(kind)}
        onClose={onClose}
        title={name ?? "Production"}
        titleId={titleId}
        verdict={{
          state: "releasing",
          tone: "busy",
          title: "Reading the project",
          why: "What production runs and what waits for it",
          fix: undefined,
        }}
      />
    );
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
          name={name}
          onClose={onClose}
          onOpenChange={onOpenChange}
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
          name={name}
          onClose={onClose}
          onOpenChange={onOpenChange}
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

/** Each row with its Mate's face, and under its title whose Mate it is and when it merged. */
function reviewRowsOf(
  rows: ReadonlyArray<ReleaseChangeRow>,
  names: {
    readonly mates: ReadonlyMap<string, ZeropsReviewMate>;
    readonly mateNames: ReadonlyMap<string, string> | undefined;
    readonly now: number;
    /** Whether each says when it merged; the commits outside changes name their Mate alone. */
    readonly ages: boolean;
  },
): ReadonlyArray<ReviewReleaseRow> {
  return rows.map((row) => {
    const mate = row.mateProjectId === undefined ? undefined : names.mates.get(row.mateProjectId);
    const mateName =
      mate?.name ??
      (row.mateProjectId === undefined ? undefined : names.mateNames?.get(row.mateProjectId));
    const age =
      row.mergedAt === undefined || !names.ages
        ? undefined
        : reviewAge(row.mergedAt, names.now)?.toLowerCase();
    return {
      ...row,
      // GitHub's `(#n)`, every one a squash stacked on it, is no part of its title.
      title: changeTitle(row.title),
      ...(mate === undefined ? {} : { face: { tint: mate.tint, shape: mate.shape } }),
      ...(mateName === undefined ? {} : { mate: mateName }),
      sub: [mateName, age === undefined ? undefined : `merged ${age}`]
        .filter((part) => part !== undefined)
        .join(" · "),
    };
  });
}

function ReleaseData({
  detail,
  flow,
  name,
  titleId,
  onClose,
  onOpenChange,
  onLive,
  renderPanel,
}: {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
  readonly name: string | undefined;
  readonly titleId?: string | undefined;
  readonly onClose: () => void;
  readonly onOpenChange?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly onLive?: (() => void) | undefined;
  readonly renderPanel?: RenderReleasePanel | undefined;
}) {
  const verbs = useFlowVerbs();
  const work = useAppWork(flow.groupId);
  const releaseAnswer = work.answer?.release;
  const candidate = releaseAnswer?.candidate ?? undefined;
  const suggestion = releaseAnswer?.tag ?? flow.release.suggestion;
  const currentRows = useMemo(() => releaseOfferRows(work), [work]);
  const [submittedRows, setSubmittedRows] = useState<ReadonlyArray<ReleaseChangeRow>>();

  const mateNames = useMateNames();
  const mates = useZeropsReviewMates(flow.groupId);
  const askMateToFix = useAskMateToFix();
  const now = useNowMs();
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  const [receipt, setReceipt] = useState<Extract<ReviewPress, { kind: "done" }>>();
  const [readFailed, setReadFailed] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  // The version this review tags — the suggestion when it was pressed, or the one on its way.
  const [made, setMade] = useState<string | undefined>(undefined);
  // What the release is — its tag, what it replaces, what goes out and where — held from the
  // press, or from the first look at it on its way: once it lands, the reads are the state it made.
  const [held, setHeld] = useState<ReleaseFacts | undefined>(undefined);
  const [typedVersion, setTypedVersion] = useState<string | undefined>(undefined);
  const versionValue = typedVersion ?? suggestion.slice(1);
  const versionTags = flow.releases.map((entry) => entry.tag);
  const chosen = releaseVersionField(versionValue, versionTags);
  const suggestions = releaseVersionSuggestions({
    repos: flow.repos ?? [],
    repositories: flow.release.repositories ?? new Map(),
    tags: versionTags,
  });
  // "See why": opened while the newest release didn't go live and nothing is on its way, the
  // sheet opens on that release's stop, not on the next offer. Which release that is, is the one
  // fact the next-release bar's "Didn't go live" is read from (`releaseFailureOf`: the newest that
  // did not go through among those newer than what production runs, so one a newer live release
  // followed is not reopened). It is followed as one this tab pressed is, decided once when the
  // releases are first known; *Review a new release* lets it go for the offer.
  const [reopened, setReopened] = useState<string | null | undefined>(undefined);
  if (reopened === undefined && flow.releasesKnown)
    setReopened(
      flow.release.git !== undefined || releaseAnswer?.inFlight != null || made !== undefined
        ? null
        : (releaseFailureOf({
            releases: flow.releases,
            environmentInputs: flow.environmentInputs,
            stalled: flow.release.stalled,
          })?.tag ?? null),
    );
  const stoppedBefore = reopened === null ? undefined : reopened;
  const follows = releaseFollows({
    made: made ?? stoppedBefore,
    held: held ?? (stoppedBefore === undefined ? undefined : { tag: stoppedBefore }),
    press,
    inFlight: releaseAnswer?.inFlight ?? undefined,
    stalled: flow.release.stalled,
    suggestion: chosen.tag ?? suggestion,
    releases: flow.releases,
  });
  const clockMs = useSecondsNowMs(follows.ticking);

  const contentsKnown = (submittedRows ?? currentRows) !== undefined;

  const [mainStage] = flow.ladder.mainStages;
  const stageStanding = useMemo(() => mergedStageStanding(flow, work), [flow, work]);
  const addEnvironment = useAddEnvironment();
  const { addable } = useEnvironmentQuestionFacts(flow.groupId, flow);
  const stageTarget = mainStage?.target;
  const stageAddress = putLiveAddress(
    usePlaceAddresses(stageTarget?.kind === "zerops" ? stageTarget.projectId : undefined),
  );
  const stageFailure = stageStanding?.kind === "failed" ? stageStanding : undefined;
  const failedWork = stageFailure?.work;
  const failedMate = failedWork?.mate ?? undefined;
  const failedChange = failedWork?.change;
  const recoverStage = useWorkRecovery(
    failedWork === undefined || failedMate === undefined
      ? undefined
      : {
          projectId: failedMate,
          title: failedWork.title,
          threadId: failedWork.conversationId,
          environmentId: failedWork.conversationEnvironmentId,
          error: stageFailure?.reason,
          change:
            failedChange == null
              ? undefined
              : { appId: flow.groupId, repo: failedChange.repo, number: failedChange.number },
        },
  );
  const stageFix =
    failedMate === undefined || recoverStage === undefined
      ? undefined
      : {
          label: WORK_PRESS_WORDS.fix(
            mates.get(failedMate)?.name ?? failedWork?.holderName ?? "the Mate",
          ),
          onPress: () => {
            recoverStage({ kind: "recover", failure: "stage" });
            if (renderPanel === undefined) onClose();
          },
        };
  const production = flow.environmentInputs.find((entry) => entry.tier === "production");
  // Production's Zerops project, where it is one: a Git destination has no addresses here.
  const productionProject =
    production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const productionAddresses = usePlaceAddresses(productionProject);
  // What the platform runs in production now: under the steps, and beside them where it is not
  // this release's (`releaseRunning`).
  const productionRunning = useRunningNow(productionProject);
  // Its Where row follows HQ's deploys of it: released is said with them, never before.
  const followed = useDeployAnswerFollowing(useReviewDeploys(press)).answer;
  const {
    outcome,
    held: keep,
    facts,
    productionMoved,
  } = releaseStep({
    follows,
    held,
    press,
    clockMs,
    reads: { environmentInputs: flow.environmentInputs, stalled: flow.release.stalled },
    deploying: followed?.jobs.some(jobInFlight) === true,
    read: (tag) =>
      releaseFacts({
        tag,
        live: work.answer?.live?.tag,
        releases: flow.releases,
        contents: NO_MOVED,
        comparison: flow.release.comparison,
        productionServices: production?.services.map((entry) => entry.hostname) ?? [],
      }),
  });
  if (keep !== held) setHeld(keep);
  // Once it is live, production on a domain of its own where it has none: read only from then.
  const orgId = useAccountOrgId();
  const account = useAccountDataOptional();
  const readAppWork = account?.readAppWork;
  const appId = flow.groupId;
  useEffect(() => {
    if (orgId === null || receipt === undefined || readAppWork === undefined) return;
    const reading = new AbortController();
    const signal = AbortSignal.any([reading.signal, AbortSignal.timeout(30_000)]);
    void readAppWork(orgId, appId, signal).then(
      () => {
        if (reading.signal.aborted) return;
        setPress(receipt);
        setReceipt(undefined);
      },
      () => {
        if (!reading.signal.aborted) setReadFailed(true);
      },
    );
    return () => reading.abort();
  }, [appId, orgId, readAppWork, readAttempt, receipt]);
  const offersDomain = useOwnDomainOffer(
    outcome.kind === "released" ? productionProject : undefined,
  );
  const onAddDomain =
    !offersDomain || orgId === null || productionProject === undefined
      ? undefined
      : () => {
          onClose();
          useAddressesSheet.getState().open({
            orgId,
            projectId: productionProject,
            groupId: flow.groupId,
            intent: "add-domain",
          });
        };
  // The changes are the release's; where each stands on the stage is read as it stands now, from
  // HQ's deploys, the same for everyone who sees the application.
  const stage = useMemo(
    () => (mainStage === undefined ? undefined : stageStandings(mainStage)),
    [mainStage],
  );
  // A stage on a repository's `main` head runs every change the release carries from it.
  const mainHeads = useMemo(
    () =>
      new Map(
        (flow.repos ?? []).flatMap(({ name: repository, mainHead }) =>
          mainHead === null ? [] : [[repository, mainHead] as const],
        ),
      ),
    [flow.repos],
  );
  const rows = reviewRowsOf(submittedRows ?? currentRows ?? [], {
    mates,
    mateNames,
    now,
    ages: true,
  });
  const outsideRecorded = useMemo<RecordedOutside | undefined>(() => {
    const stored = detail.releaseOutside;
    if (stored === undefined) return undefined;
    return stored.summaryRead === "pending"
      ? { state: "pending" }
      : {
          state: "known",
          count: stored.count,
          moved: outsideMoved({
            commits: stored.commits,
            repositories: flow.release.repositories,
          }),
        };
  }, [detail.releaseOutside, flow.release.repositories]);
  const outside = useOutsideCommits({
    flow,
    recorded: outsideRecorded,
    count:
      releaseAnswer?.outside == null ? undefined : { total: releaseAnswer.outside, atLeast: false },
    stage,
    mainHeads,
    mates,
    mateNames,
    now,
  });
  // A failed release is anybody's to fix: the person's own Mate in the project, the one they
  // used last (S6, `fixMates.ts`).
  const [fixer] = useFixMates(
    flow.release.git === undefined ? { projectId: flow.groupId, groupId: flow.groupId } : undefined,
  );

  // A branch production releases only what HQ just found ready on its remote branch: the review
  // asks HQ to check it on opening and whenever what goes out changes, until it is pressed.
  const preflight = useGitTargetOperations(flow.groupId).actions?.preflight;
  const preflightRef = useRef(preflight);
  preflightRef.current = preflight;
  const [check, setCheck] = useState<{ readonly of: string; readonly why: string }>();
  const checked =
    flow.release.git === undefined
      ? undefined
      : flow.release.entries.map(({ service, commit }) => `${service}@${commit}`).join(" ");
  const checking = press.kind === "idle" ? checked : undefined;
  const canCheck = preflight !== undefined;
  useEffect(() => {
    if (checking === undefined || !canCheck) return;
    preflightRef.current?.().catch((error: unknown) => {
      setCheck({ of: checking, why: error instanceof Error ? error.message : String(error) });
    });
  }, [canCheck, checking]);

  const reviewing = press.kind === "idle" || press.kind === "refused";
  const listedServices = useMemo(
    () => [...new Set(flow.release.entries.map((entry) => entry.service))],
    [flow.release.entries],
  );
  const plan = useReleaseServicePlan(
    flow,
    chosen.error === undefined ? chosen.tag : undefined,
    reviewing && work.releaseAction === "release",
    candidate,
  );
  const reviewedPlan = plan.required && plan.view.kind === "ready" ? plan.view.plan : undefined;
  // The read's own deadline passed is HQ slow, not HQ's answer: the data layer asks it again by
  // itself, so the review still waits, and says so.
  const unanswered = plan.view.kind === "failed" && plan.view.reason === NO_ANSWER_IN_TIME;
  // HQ reads no plan for someone it does not offer the release: that is a refusal, never a wait.
  const planWaiting = reviewing && plan.required && (plan.view.kind === "pending" || unanswered);
  // The wait is the review's to end: nothing is asked for a version it cannot review under.
  const planWait = useReleasePlanWait(planWaiting && plan.asked);
  const planPending = planWaiting && planWait.stage !== "expired";
  const planFailure =
    !reviewing || !plan.required
      ? undefined
      : plan.view.kind === "failed" && !unanswered
        ? plan.view.reason
        : planWaiting && planWait.stage === "expired"
          ? NO_ANSWER_IN_TIME
          : undefined;
  const [heldPlan, setHeldPlan] = useState<ReleaseServicePlan>();
  const shownPlan = reviewing ? reviewedPlan : heldPlan;
  const reviewedRequest = releaseRequestOf(
    flow.release,
    chosen.tag,
    reviewedPlan,
    undefined,
    candidate,
    plan.request,
  );
  const releaseGate =
    work.releaseAction !== "release"
      ? {
          allowed: false as const,
          reason: flow.release.gate.allowed ? "Release is unavailable" : flow.release.gate.reason,
        }
      : "refused" in reviewedRequest
        ? { allowed: false as const, reason: reviewedRequest.refused }
        : planFailure !== undefined
          ? { allowed: false as const, reason: planFailure }
          : { allowed: true as const };

  const productionProjectId = productionProjectOf(flow.environments);

  // Production's deploy key, renewed from the sheet where it is what stopped the release.
  const renewKey = useDeployKeyRenewal(
    productionProjectId === undefined || production === undefined
      ? undefined
      : { appId: flow.groupId, projectId: productionProjectId, name: production.environment },
  );

  // What the release reads that production's vault lacks (D9), as HQ's review names it from the
  // vault's keys alone, added from its own step before the press, with the person's own Zerops
  // access: the value never passes through a Mate or HQ, and the deploy starts with it.
  const operations = useAccountOperationsOptional();
  const valuesAsked =
    reviewing &&
    outcome.kind === "offered" &&
    flow.release.git === undefined &&
    work.releaseAction === "release";
  const [valueWrites, setValueWrites] =
    useState<ReadonlyMap<string, ValueWriteHeld>>(NO_VALUE_WRITES);
  const gaps =
    valuesAsked && reviewedPlan?.vault.state === "known" ? reviewedPlan.vault.gaps : NO_GAPS;
  const saveValue = async (id: string, value: string) => {
    const gap = gaps.find((each) => each.id === id) ?? valueWrites.get(id)?.gap;
    if (gap === undefined || operations === null || orgId === null) return;
    if (productionProjectId === undefined || valueWrites.get(id)?.write.kind === "saving") return;
    const held = (write: ReleaseValueWrite) =>
      setValueWrites((before) => new Map(before).set(id, { gap, write }));
    held({ kind: "saving" });
    try {
      const orgOf = orgId;
      const { requestId, progress } = await operations.submit({
        kind: "vault-write",
        orgId: orgOf,
        projectId: productionProjectId,
        scope:
          gap.scope === "shared" ? { kind: "shared" } : { kind: "service", serviceId: gap.scope },
        write: { kind: "add", key: gap.key, value, sensitive: true },
      });
      const ended = vaultOutcome(progress) ??
        vaultOutcome(await operations.untilEnd(requestId, orgOf)) ?? { ok: true };
      held(
        ended.ok
          ? { kind: "saved" }
          : { kind: "failed", words: ended.message ?? "Zerops did not take it" },
      );
    } catch (cause) {
      held({
        kind: "failed",
        words: cause instanceof Error ? cause.message : "Zerops did not take it",
      });
    }
  };
  // A value written here stays said as added once production's vault holds it.
  const valueSteps = useMemo(() => {
    const lacking = new Map(gaps.map((gap) => [gap.id, gap]));
    for (const [id, { gap, write }] of valueWrites)
      if (write.kind === "saved" && !lacking.has(id)) lacking.set(id, gap);
    return [...lacking.values()]
      .sort((left, right) => left.key.localeCompare(right.key))
      .map((gap): ReleaseValueStep => ({
        id: gap.id,
        key: gap.key,
        holder: gap.holder,
        readers: gap.readers,
        write: valueWrites.get(gap.id)?.write ?? NOT_WRITTEN,
      }));
  }, [gaps, valueWrites]);
  const values: ReleaseReviewViewProps["values"] =
    valueSteps.length === 0
      ? undefined
      : {
          state: "known",
          steps: valueSteps,
          onSave: valuesAsked
            ? (id, value) => {
                void saveValue(id, value);
              }
            : undefined,
        };

  const release = async () => {
    if (
      chosen.tag === undefined ||
      chosen.error !== undefined ||
      candidate === undefined ||
      !releaseGate.allowed
    )
      return;
    if (plan.required && reviewedPlan === undefined) return;
    // Capture the offer in the press. HQ's stream may change it before React draws "running".
    setHeldPlan(reviewedPlan);
    setSubmittedRows(currentRows);
    setHeld({ ...facts, tag: chosen.tag });
    setMade(chosen.tag);
    setPress({ kind: "running" });
    const answer = await verbs.release(flow, chosen.tag, reviewedPlan, candidate, plan.request);
    if (answer.ok) {
      setReceipt({ kind: "done", deploys: answer.deploys, rollout: answer.rollout });
    } else {
      setSubmittedRows(undefined);
      setPress({ kind: "refused", reason: answer.reason, problems: answer.problems });
    }
    // The tag it made is the one the review follows from here.
    setMade(answer.ok ? (answer.tag ?? chosen.tag) : undefined);
  };
  useEffect(() => {
    if (
      press.kind === "done" &&
      outcome.kind === "released" &&
      made === follows.tag &&
      work.answer?.live?.tag === made
    )
      onLive?.();
  }, [follows.tag, made, onLive, outcome.kind, press.kind, work.answer?.live?.tag]);

  // What HQ does in production for the followed release, as its jobs there stand: the steps'
  // marks, clocks and words (`releaseSheetSteps`).
  const jobs = useMemo(
    () =>
      production === undefined
        ? NO_JOBS
        : production.services.flatMap((service) => {
            const latest = service.deploy?.latest;
            return latest !== undefined && latest.cause === "release" && latest.ref === follows.tag
              ? [{ service: service.hostname, job: latest }]
              : [];
          }),
    [follows.tag, production],
  );
  // Until HQ's navigation carries a job, the press's own answer says where it stands.
  const answered = useMemo(
    () =>
      followed === undefined || production === undefined
        ? NO_ANSWERED
        : followed.jobs.flatMap((job) =>
            job.kind === "deploy" &&
            job.service !== null &&
            job.environment === production.environment
              ? [
                  {
                    service: job.service,
                    state: job.state,
                    reason: job.reason,
                    processId: job.processId,
                    appVersionId: job.appVersionId,
                  },
                ]
              : [],
          ),
    [followed, production],
  );
  const progress = useMemo<ReleaseProgress>(
    () => ({
      creation: production?.releaseCreations?.find((entry) => entry.tag === follows.tag),
      deploys: [
        ...jobs.map(({ service, job }) => ({
          service,
          state: job.state,
          reason: job.reason?.trim() || undefined,
          at: job.at,
          endedAt: job.endedAt,
          processId: job.processId,
          appVersionId: job.appVersionId,
        })),
        ...answered
          .filter((job) => !jobs.some((streamed) => streamed.service === job.service))
          .map((job) => ({
            service: job.service,
            state: job.state,
            reason: job.reason?.trim() || undefined,
            at: undefined,
            endedAt: null,
            processId: job.processId,
            appVersionId: job.appVersionId,
          })),
      ],
    }),
    [answered, follows.tag, jobs, production?.releaseCreations],
  );
  const viewer = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId === null ? undefined : orgId);
  const startedBy =
    follows.tagged?.by === undefined
      ? press.kind === "running" || press.kind === "done"
        ? "you"
        : undefined
      : follows.tagged.by === viewer
        ? "you"
        : nameOf(follows.tagged.by);
  const openReview = useOpenReview();
  const replaced = facts.replaces.kind === "release" ? facts.replaces.tag : undefined;
  const rollBackOffered =
    replaced !== undefined &&
    flow.releases.find((entry) => entry.tag === replaced)?.rollBack === true;
  const summary =
    flow.release.summary === undefined || flow.release.summaryRead === "pending"
      ? undefined
      : flow.release.summary;

  return (
    <>
      {readFailed ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            account?.retryDetail({ family: "hqAppWork", ownerId: appId });
            setReadFailed(false);
            setReadAttempt((attempt) => attempt + 1);
          }}
        >
          Read Work again to confirm release
        </Button>
      ) : null}
      <ReleaseReviewView
        values={values}
        servicePlan={shownPlan}
        servicePlanPending={planPending}
        servicePlanWait={planWait.stage === "expired" ? undefined : planWait.stage}
        problems={flow.release.problems}
        servicePlanFailure={planFailure}
        servicePlanProblems={
          reviewing && plan.required && plan.view.kind === "failed" ? plan.view.problems : undefined
        }
        onRetryServicePlan={() => {
          planWait.restart();
          plan.again();
        }}
        progress={progress}
        started={{
          at: follows.tagged?.taggedAt,
          by: startedBy,
        }}
        running={productionRunning}
        logOf={(service) => {
          const job = jobs.find((entry) => entry.service === service)?.job;
          const target = job === undefined ? undefined : deployLogTarget(job);
          return target === undefined || productionProject === undefined
            ? undefined
            : { projectId: productionProject, target };
        }}
        expected={releaseAnswer?.carries?.length}
        commits={summary?.total}
        onRollBack={
          !rollBackOffered || replaced === undefined
            ? undefined
            : () => {
                openReview({ kind: "rollback", groupId: flow.groupId, tag: replaced });
              }
        }
        onReviewNew={() => {
          setPress({ kind: "idle" });
          setMade(undefined);
          setHeld(undefined);
          setHeldPlan(undefined);
          setSubmittedRows(undefined);
          setTypedVersion(undefined);
          setReopened(null);
          renewKey.reset();
        }}
        environmentName={production?.environment}
        listed={listedServices}
        keyRenewal={renewKey}
        git={
          flow.release.git === undefined
            ? undefined
            : {
                ...flow.release.git,
                check: check !== undefined && check.of === checked ? check.why : undefined,
              }
        }
        changesPending={!contentsKnown}
        comparisonFailure={flow.release.comparisonFailure}
        fixer={fixer?.name}
        gate={releaseGate}
        production={{
          ...productionBefore({
            replaces: facts.replaces,
            releases: flow.releases,
            services: production === undefined ? NO_SERVICES : production.services,
            releasing: outcome.kind === "releasing",
          }),
          addresses: productionAddresses,
        }}
        permission={flow.release.permission}
        // A stage HQ never put anything live on counts nothing: no "0 of N".
        hasStage={stage !== undefined && stageRead(stage)}
        name={name}
        now={follows.ticking ? clockMs : now}
        onClose={onClose}
        onOpenChange={onOpenChange}
        onFix={(problem) => {
          if (fixer === undefined) return;
          askMateToFix(fixer.mateProjectId, problem);
          if (renderPanel === undefined) onClose();
        }}
        onAddDomain={onAddDomain}
        appId={flow.groupId}
        productionCode={productionCode(flow.release)}
        onRelease={() => {
          void release();
        }}
        outcome={outcome}
        outside={outside}
        press={press}
        productionMoved={productionMoved}
        replaces={facts.replaces}
        renderPanel={renderPanel}
        rows={rows}
        untold={flow.release.untold}
        services={facts.services}
        stage={
          outcome.kind !== "offered" || stageStanding === undefined
            ? undefined
            : {
                standing: stageStanding,
                address: stageAddress?.url,
                onAdd: addable.stage ? () => addEnvironment(flow.groupId, "stage") : undefined,
              }
        }
        stageFix={outcome.kind === "offered" ? stageFix : undefined}
        tag={facts.tag}
        version={{
          value: versionValue,
          onChange: setTypedVersion,
          tags: versionTags,
          suggestions,
          nextPatch: suggestion,
        }}
        titleId={titleId}
        where={facts.where}
      />
    </>
  );
}

interface ValueWriteHeld {
  readonly gap: ReleaseVaultGap;
  readonly write: ReleaseValueWrite;
}
const NO_VALUE_WRITES: ReadonlyMap<string, ValueWriteHeld> = new Map();
const NO_GAPS: ReadonlyArray<ReleaseVaultGap> = [];
const NOT_WRITTEN: ReleaseValueWrite = { kind: "none" };
const NO_JOBS: ReadonlyArray<{ readonly service: string; readonly job: HqJob }> = [];
const NO_ANSWERED: ReadonlyArray<{
  readonly service: string;
  readonly state: HqJob["state"];
  readonly reason: string | null;
  readonly processId: string | null;
  readonly appVersionId: string | null | undefined;
}> = [];
const NO_SERVICES: ReadonlyArray<never> = [];

const NO_MOVED: ReadonlyArray<Moved> = [];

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
        <Loading className="mt-1.5" label="Comparing in HQ" shape="words" />
      ) : null}
      {list.state === "failed" ? (
        <ZeropsReadFailure action="Compare again" reason={list.reason} again={list.again} />
      ) : null}
      {list.state === "known" ? (
        <ReviewReleaseRows appId={appId} onOpen={onOpen} rows={list.rows} />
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
const NO_APP_IDS: ReadonlyArray<string> = [];

/** The commits a release carries that no change landed: how many, and their list once asked for. */
export interface OutsideCommits {
  readonly count: number;
  readonly atLeast: boolean;
  readonly list:
    | { readonly state: "closed"; readonly onShow: () => void }
    | { readonly state: "pending" }
    | { readonly state: "reading" }
    | {
        readonly state: "failed";
        readonly reason: string;
        readonly again?: (() => void) | undefined;
      }
    | { readonly state: "known"; readonly rows: ReadonlyArray<ReviewReleaseRow> };
}

/** The commits outside changes as HQ stored them: not known yet, or their number and newest. */
type RecordedOutside =
  | { readonly state: "pending" }
  | { readonly state: "known"; readonly count: number; readonly moved: ReadonlyArray<Moved> };

/**
 * The commits outside changes come from what HQ stored when it has stored them: the person's ask
 * only unfolds them. An HQ that stores none counts them from the offer, and compares the release,
 * so reads its repositories, only once the person asks to see them.
 */
function useOutsideCommits({
  flow,
  recorded,
  count,
  stage,
  mainHeads,
  mates,
  mateNames,
  now,
}: {
  readonly flow: ZeropsProjectFlow;
  readonly recorded: RecordedOutside | undefined;
  readonly count: { readonly total: number; readonly atLeast: boolean } | undefined;
  readonly stage: ReturnType<typeof stageStandings> | undefined;
  readonly mainHeads: ReadonlyMap<string, string>;
  readonly mates: ReadonlyMap<string, ZeropsReviewMate>;
  readonly mateNames: ReadonlyMap<string, string> | undefined;
  readonly now: number;
}): OutsideCommits | undefined {
  const [asked, setAsked] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const { flows } = useProjectFlows(
    useMemo(() => (asked ? [flow.groupId] : NO_APP_IDS), [asked, flow.groupId]),
    asked ? COMPARED : undefined,
  );
  if (recorded?.state === "pending") {
    return { count: 0, atLeast: false, list: { state: "pending" } };
  }
  if (recorded?.state === "known") {
    if (recorded.count === 0) return undefined;
    return {
      count: recorded.count,
      atLeast: false,
      list: unfolded
        ? {
            state: "known",
            rows: reviewRowsOf(
              releaseChangeRows({
                moved: recorded.moved,
                marks: releaseStageMarks({ contents: recorded.moved }, stage, mainHeads),
              }),
              { mates, mateNames, now, ages: false },
            ),
          }
        : { state: "closed", onShow: () => setUnfolded(true) },
    };
  }
  if (count === undefined || (count.total === 0 && !count.atLeast)) return undefined;
  const compared = flows.get(flow.groupId)?.release;
  const list: OutsideCommits["list"] = !asked
    ? { state: "closed", onShow: () => setAsked(true) }
    : compared?.comparisonFailure !== undefined
      ? { state: "failed", ...compared.comparisonFailure }
      : compared === undefined || !compared.contentsKnown
        ? { state: "reading" }
        : {
            state: "known",
            rows: reviewRowsOf(
              releaseChangeRows({
                moved: compared.contents,
                marks: releaseStageMarks({ contents: compared.contents }, stage, mainHeads),
              }).filter((row) => row.change === undefined),
              { mates, mateNames, now, ages: false },
            ),
          };
  return { count: count.total, atLeast: count.atLeast, list };
}

export interface ReleaseReviewViewProps {
  readonly renderPanel?: RenderReleasePanel | undefined;
  readonly stage?:
    | {
        readonly standing: StageStanding;
        readonly address?: string | undefined;
        readonly onAdd?: (() => void) | undefined;
      }
    | undefined;
  readonly stageFix?: ReviewButton | undefined;
  readonly problems?: ReadonlyArray<HqProblem> | undefined;
  /**
   * What the release reads that production's vault lacks: `reading` while its code and
   * production's vault are read (the plan stays, the button waits; `room` holds a value step's
   * place where the release names something only the vault can say), then each value a step
   * before the deploys, the button waiting on them; none where it cannot be told.
   */
  readonly values?:
    | { readonly state: "reading"; readonly room: boolean }
    | ({ readonly state: "known" } & Omit<ReleasePlanValues, "heldBy" | "room">)
    | undefined;
  /** Read from HQ for these exact immutable release inputs, never reconstructed in the browser. */
  readonly servicePlan?: ReleaseServicePlan | undefined;
  readonly servicePlanPending?: boolean | undefined;
  /** How long that read has been waited for, as the person saw it wait; just begun where unsaid. */
  readonly servicePlanWait?: ReleasePlanWait | undefined;
  readonly servicePlanFailure?: string | undefined;
  readonly servicePlanProblems?: ReadonlyArray<HqProblem> | undefined;
  readonly onRetryServicePlan?: () => void;
  /** What HQ does in production for the release, as its jobs there stand. */
  readonly progress?: ReleaseProgress | undefined;
  /** When the release on its way was made, and who asked for it: "you", or a person's name. */
  readonly started?:
    | {
        readonly at: string | undefined;
        readonly by: string | undefined;
      }
    | undefined;
  /** What the platform runs or holds waiting in production now (`runningLines`). */
  readonly running?: ReadonlyArray<RunningLine> | undefined;
  /** A service's deploy log, once its job has one. */
  readonly logOf?: ((service: string) => ReleaseStepLog | undefined) | undefined;
  /** How many changes the offer counts, known before they are listed. */
  readonly expected?: number | undefined;
  /** How many commits the offer counts. */
  readonly commits?: number | undefined;
  /** Production as HQ names it: where HQ's words lead with that name, the sheet says Production. */
  readonly environmentName?: string | undefined;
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
  /** The roll back's review of the release this one replaced, where HQ offers it. */
  readonly onRollBack?: (() => void) | undefined;
  /** Back to the offer, after a release that stopped: the next version's review. */
  readonly onReviewNew?: (() => void) | undefined;
  readonly git?: ZeropsProjectFlow["release"]["git"];
  readonly onReplaceToken?: (() => void) | undefined;
  /** HQ has not said what the release carries: its rows hold their places. */
  readonly changesPending?: boolean | undefined;
  /** The commits no change landed, once the offer counts them. */
  readonly outside?: OutsideCommits | undefined;
  readonly comparisonFailure?:
    | { readonly reason: string; readonly again?: (() => void) | undefined }
    | undefined;
  /** The project's name, beside where it acts. */
  readonly name: string | undefined;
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
  /** HQ's rule for this person, its refusal in words; `undefined` while it cannot be asked. */
  readonly permission: ReleaseGate | undefined;
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  /** Production's services whose commit cannot be told: what goes live on them is not said. */
  readonly untold: ReadonlyArray<string>;
  readonly where: ReadonlyArray<{ readonly service: string; readonly line: string }>;
  /** The project's application in the Git browser; without it nothing links there. */
  readonly appId?: string | undefined;
  /** The code production runs, per service, to browse before it is replaced. */
  readonly productionCode?: ReturnType<typeof productionCode> | undefined;
  readonly hasStage: boolean;
  /** Production: its parts and what each runs, and the addresses it answers at. */
  readonly production?:
    | {
        readonly at: string | undefined;
        readonly addresses: ReadonlyArray<GroupFlowAddress>;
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
  readonly onRelease: () => void;
  /** Production on a domain of its own, offered once a release is live where it has none. */
  readonly onAddDomain?: (() => void) | undefined;
  readonly onFix: (problem: FixProblem) => void;
  /** A change row pressed: its review, in place. */
  readonly onOpenChange?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly onClose: () => void;
}

const PRODUCTION = { words: "Production", production: true } as const;

/**
 * The release before its project is read: every section's place held, the button waiting. Nothing
 * here is taken back when the reads land.
 */
export function ReleaseReadingView({
  name,
  titleId,
  onClose,
  renderPanel,
}: {
  readonly name: string | undefined;
  readonly titleId?: string | undefined;
  readonly onClose: () => void;
  readonly renderPanel?: RenderReleasePanel | undefined;
}) {
  const stateId = useId();
  const primary = {
    label: changePressWords("release").label,
    enabled: false,
    safe: false,
    held: { by: stateId, words: RELEASE_READING },
    onPress: () => undefined,
  };
  const body = (
    <ZeropsReviewSurface
      consequence=""
      consequenceRoom={RELEASE_TAKES}
      dismiss="Cancel"
      frame={renderPanel === undefined ? undefined : "panel"}
      kind="release"
      kindLabel={name ?? ""}
      onClose={onClose}
      panelHeader={renderPanel === undefined ? undefined : null}
      primary={primary}
      subtitle={
        <Skeleton aria-hidden="true" className="my-1 h-2.5 w-56" shape="pill" surface="card" />
      }
      title="Release"
      titleId={titleId}
      verdict={{
        state: "release-blocked",
        tone: "busy",
        title: "Release",
        why: RELEASE_READING,
        fix: undefined,
      }}
      where={PRODUCTION}
    >
      {/* The least a release says: one change, one service and production answering. What the
          project's reads bring more of only pushes the buttons down. */}
      {renderPanel === undefined ? (
        <ReviewSection title={WORK_GROUP_WORDS.carries}>
          <ReleaseRowsSkeleton count={1} />
        </ReviewSection>
      ) : null}
      <ReviewSection
        action={<PlanState id={stateId} state={READING_STARTED} />}
        title="What happens in production"
      >
        <ReleasePlanSkeleton steps={2} />
      </ReviewSection>
    </ZeropsReviewSurface>
  );
  return renderPanel === undefined
    ? body
    : renderPanel({
        title: "Release",
        changes: undefined,
        body,
        bar: {
          state: RELEASE_READING,
          tone: "busy",
          primary: { id: "release", label: primary.label, intent: null },
          secondary: undefined,
          menu: [],
          pending: null,
        },
      });
}

/** The changes' places while HQ has not listed them: as many rows as it counted, in their size. */
function ReleaseRowsSkeleton({ count }: { readonly count: number }) {
  return (
    <div aria-busy="true" className="-mx-3 grid">
      {Array.from({ length: Math.max(1, Math.min(count, RELEASE_WORK_FOLD)) }, (_, index) => (
        <Row
          aria-hidden="true"
          key={index}
          lead={<Skeleton className="size-4.5" shape="pill" surface="card" />}
          line={<Skeleton className="my-1 h-2 w-28" shape="pill" surface="card" />}
          size="sm"
          title={
            <Skeleton
              className={index % 2 === 0 ? "h-2.5 w-64" : "h-2.5 w-48"}
              shape="pill"
              surface="card"
            />
          }
        />
      ))}
    </div>
  );
}

/** What "What happens in production" says of itself at its label: its wait, or why it is not read. */
type PlanStateSaid =
  | { readonly kind: "reading"; readonly wait: ReleasePlanWait }
  | { readonly kind: "failed"; readonly words: string; readonly again: string };

const READING_STARTED: PlanStateSaid = { kind: "reading", wait: "started" };
const WAIT_WORDS: Record<ReleasePlanWait, string> = {
  started: RELEASE_READING,
  working: RELEASE_READING_WORKING,
  late: RELEASE_READING_LATE,
};
const WAITS: ReadonlyArray<ReleasePlanWait> = ["started", "working", "late"];
/** Asks HQ now, where it has not answered; where it answered that it could not, it reviews again. */
const TRY_AGAIN = "Try again";
const REVIEW_AGAIN = "Review again";

const planStateWords = (state: PlanStateSaid): string =>
  state.kind === "failed" ? state.words : WAIT_WORDS[state.wait];

/**
 * The section's state at its label's end: the mark and the words of its wait — what it reads
 * once that lasts, then that it is late, with the way to ask now — or why it was not read, with
 * the same way. The wait's longest words hold its room from the start: what it says next never
 * moves the label.
 */
function PlanState({
  id,
  state,
  onAgain,
}: {
  readonly id: string;
  readonly state: PlanStateSaid;
  readonly onAgain?: (() => void) | undefined;
}) {
  const again =
    onAgain !== undefined && (state.kind === "failed" || state.wait === "late") ? (
      <InlineButton
        className={state.kind === "failed" ? "ms-0.75" : undefined}
        data-release-plan-again=""
        onClick={onAgain}
      >
        {state.kind === "failed" ? state.again : TRY_AGAIN}
      </InlineButton>
    ) : null;
  return (
    // The state speaks under the label's words, in the caption type it always had; a cause reads
    // as a sentence, its press following its last word wherever that falls.
    <span
      aria-live="polite"
      className={
        state.kind === "failed"
          ? "grid justify-items-start text-caption text-status-attention-text"
          : "grid justify-items-end text-caption text-muted-foreground"
      }
      data-release-plan-state={state.kind === "failed" ? "failed" : state.wait}
      data-section-state=""
    >
      <span
        className={
          state.kind === "failed"
            ? "col-start-1 row-start-1 block text-pretty"
            : "col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap"
        }
      >
        {state.kind === "reading" ? <Spinner aria-hidden="true" size="xs" tone="muted" /> : null}
        <span id={id}>{planStateWords(state)}</span>
        {/* A cause's press follows it as a word does; the wait's own row sets its gaps. */}
        {again === null ? null : " "}
        {again}
      </span>
      {state.kind === "failed"
        ? null
        : WAITS.filter((wait) => wait !== state.wait).map((wait) => (
            <span
              aria-hidden="true"
              className="invisible col-start-1 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap ps-4.5"
              key={wait}
            >
              <span>{WAIT_WORDS[wait]}</span>
              {wait === "late" && onAgain !== undefined ? <span>{TRY_AGAIN}</span> : null}
            </span>
          ))}
    </span>
  );
}

export function ReleaseReviewView(props: ReleaseReviewViewProps) {
  return props.git === undefined ? (
    <ProductionReleaseView {...props} />
  ) : (
    <GitReleaseView {...props} git={props.git} />
  );
}

function ReleaseStageLine({ appId, stage }: Pick<ReleaseReviewViewProps, "appId" | "stage">) {
  if (stage === undefined) return null;
  const { standing, address, onAdd } = stage;
  const line = stageLine(standing, { kind: "release", canAdd: onAdd !== undefined });
  if (line === undefined) return null;
  return (
    <Text
      className="wrap-anywhere"
      render={<p />}
      variant={line.tone === "failed" ? "error" : "description"}
    >
      {line.text}
      {line.link === undefined && line.check === undefined ? null : (
        <>
          {" "}
          <StageLinePress address={address} groupId={appId} onAdd={onAdd} stage={line} />
        </>
      )}
    </Text>
  );
}

/** The version's field with its rules and what the code declares: shown once asked for. */
export function ReleaseVersionField({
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
    <div className="grid gap-1.5">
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

/** A release to a Zerops production, from reading to done (the module's note). */
function ProductionReleaseView(props: ReleaseReviewViewProps) {
  const { rows, press, tag, outcome, renderPanel } = props;
  const offered = outcome.kind === "offered";
  const checkedVersion =
    props.version === undefined || !offered
      ? undefined
      : releaseVersionField(props.version.value, props.version.tags);
  // The version stands in words; its field and rules — semver, what the code declares — come when
  // the person asks to change it, or when what they typed is wrong.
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
  const { state } = model.verdict;
  // Not read yet is no refusal: the sections hold their places and the button waits.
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
  const services = unread ? (props.listed ?? props.services) : props.services;
  const refused = press.kind === "refused" ? press.reason : undefined;
  const problems =
    press.kind === "refused"
      ? press.problems
      : (props.servicePlanProblems ??
        (outcome.kind === "failed" ? outcome.problems : props.problems));
  const fix = problemsFix(problems ?? NO_PROBLEMS) ?? model.verdict.fix;

  const open = putLiveAddress(props.production === undefined ? [] : props.production.addresses);
  const deployed = planDeployServices(plan, services);
  const steps = releaseSheetSteps({
    tag,
    outcome,
    pressing: press.kind === "running",
    plan,
    services,
    untouched: props.where
      .map((entry) => entry.service)
      .filter((service) => !deployed.includes(service)),
    versions: new Map(
      (props.production === undefined ? [] : props.production.parts).flatMap((part) =>
        part.version === undefined ? [] : [[part.hostname, part.version] as const],
      ),
    ),
    replaces: props.replaces,
    host: open?.host,
    progress: props.progress,
    stopped:
      state === "release-stalled"
        ? model.verdict.why
        : state === "release-superseded"
          ? model.consequence
          : undefined,
    environmentName: props.environmentName,
    renewal: props.keyRenewal?.run,
    mayRenew: props.keyRenewal?.onRenew !== undefined,
    nowMs: props.now,
  });
  const creates = offered
    ? steps.flatMap((step) =>
        step.kind === "create" && step.mark !== "done" && step.service !== undefined
          ? [step.service]
          : [],
      )
    : [];
  const liveAt =
    newestEnd(props.progress) ?? (outcome.kind === "released" ? outcome.at : undefined);
  // The platform's own work in production while the release runs: each deploy's under its step,
  // anything else said above the plan, where it explains a wait.
  const platform =
    outcome.kind === "releasing" && props.running !== undefined
      ? releaseRunning({ lines: props.running, steps, tag, progress: props.progress })
      : undefined;
  const busy = platform === undefined ? undefined : productionBusyWords(platform.outside);
  const subtitle = releaseSubtitle({
    state,
    said: state === "release-stalled" ? model.consequence : model.verdict.why,
    changes: props.changesPending === true ? props.expected : rows.length,
    mates: [...new Set(rows.flatMap((row) => (row.mate === undefined ? [] : [row.mate])))],
    replaces: props.replaces,
    startedAt: props.started?.at,
    startedBy: props.started?.by,
    liveAt,
    deployed: steps.some((step) => step.kind === "deploy" && step.mark === "done"),
    nowMs: props.now,
  });
  const where = releaseStepWords({
    steps,
    outcome,
    startedAt: props.started?.at,
    nowMs: props.now,
  });

  // The foot: its note, and the way out of whatever state it stands in.
  const stopped = outcome.kind === "failed" || outcome.kind === "stalled";
  // Stopped on production's deploy key: creating again cannot help, renewing the key does, and
  // then the way on is a new release — HQ runs nothing of a release whose creation did not stand.
  const keyStop = steps.find((step) => step.deployKey !== undefined);
  const renewal = props.keyRenewal?.run ?? NOT_RENEWING;
  const onRenew = props.keyRenewal?.onRenew;
  const { onReviewNew } = props;
  const wayOut: ReviewPrimaryButton | undefined = !stopped
    ? undefined
    : keyStop !== undefined
      ? renewal.kind === "renewed"
        ? onReviewNew === undefined
          ? undefined
          : { label: "Review a new release", enabled: true, safe: false, onPress: onReviewNew }
        : onRenew === undefined
          ? undefined
          : {
              label: renewal.kind === "working" ? "Renewing" : keyRenewPress(renewal),
              enabled: true,
              safe: false,
              busy: renewal.kind === "working",
              onPress: onRenew,
            }
      : onReviewNew === undefined
        ? undefined
        : { label: "Review a new release", enabled: true, safe: false, onPress: onReviewNew };
  const reviewNext =
    stopped && onReviewNew !== undefined && wayOut?.onPress !== onReviewNew
      ? [{ label: "Review a new release", onPress: onReviewNew }]
      : [];
  const press1 = changePressWords("release", {
    tag,
    creates: renderPanel === undefined ? creates : [],
  }).label;
  // The section's own state, at its label: the wait for HQ's plan, or why it was not read. A
  // version that cannot be reviewed under asks HQ nothing: its field says what is wrong.
  const stateId = useId();
  // While production's vault is read the plan stands; only the button waits, and the label says so.
  const vaultReading = offered && props.gate.allowed && props.values?.state === "reading";
  const planState: PlanStateSaid | undefined = !unread
    ? vaultReading
      ? READING_STARTED
      : undefined
    : props.servicePlanFailure !== undefined
      ? {
          kind: "failed",
          // HQ's finding stands above in its own words: the section says only what it holds back.
          words:
            problems !== undefined && problems.length > 0
              ? "Nothing is released until this is fixed"
              : inProductionWords(props.servicePlanFailure, props.environmentName).replace(
                  /\.$/u,
                  "",
                ),
          again: props.servicePlanFailure === NO_ANSWER_IN_TIME ? TRY_AGAIN : REVIEW_AGAIN,
        }
      : checkedVersion?.error !== undefined
        ? undefined
        : {
            kind: "reading",
            // The wait counted is the plan's: what can be released is the project's own read.
            wait: props.gate.allowed ? (props.servicePlanWait ?? "started") : "started",
          };
  // What production's vault lacks is added first: the release waits on each, named.
  const values = props.values?.state === "known" ? props.values : undefined;
  const lacking = offered && values !== undefined ? valuesLacking(values.steps) : NO_VALUES;
  const valuesId = useId();
  const valuesHeld =
    lacking.length === 0 ? undefined : { by: valuesId, words: valuesHoldWords(lacking) };
  const primary: ReviewPrimaryButton | undefined = offered
    ? {
        label: press1,
        busy: press.kind === "running",
        enabled:
          model.primary?.enabled === true &&
          !reading &&
          checkedVersion?.error === undefined &&
          props.servicePlanFailure === undefined &&
          !vaultReading &&
          lacking.length === 0,
        safe: false,
        held:
          planState === undefined ? valuesHeld : { by: stateId, words: planStateWords(planState) },
        onPress: props.onRelease,
      }
    : wayOut;
  const note: {
    readonly words: string;
    readonly tone?: "attention" | "failed";
    readonly action?: ReviewButton;
  } = !offered
    ? outcome.kind === "released"
      ? props.onRollBack !== undefined && props.replaces.kind === "release"
        ? {
            words: "",
            action: {
              label: `Roll back to ${props.replaces.tag}…`,
              onPress: props.onRollBack,
            },
          }
        : { words: "" }
      : where.tone === "quiet"
        ? { words: where.note }
        : { words: where.note, tone: where.tone }
    : refused !== undefined
      ? { words: inProductionWords(refused, props.environmentName), tone: "failed" }
      : unread
        ? // The section says it, at its label: the foot keeps its seat and says nothing twice.
          { words: "" }
        : blocked
          ? {
              words: inProductionWords(model.verdict.why, props.environmentName),
              ...(model.verdict.tone === "attention" ? { tone: "attention" as const } : {}),
            }
          : valuesHeld !== undefined
            ? { words: valuesHeld.words }
            : { words: creates.length > 0 ? "Takes a few minutes" : RELEASE_TAKES };

  // HQ's own note on what it asked for at the press, where it left one.
  const answer = useReviewDeploys(press);
  const answerNote = releaseNoteSaid({
    note: answer === undefined ? undefined : deployAnswerSaid(answer).note,
    stopped: releaseStopReason(props.progress),
    // The key renewed, its sentence stands nowhere: the note says only what HQ could not do.
    reasonGone: renewal.kind === "renewed",
    environmentName: props.environmentName,
  });
  const counted =
    props.changesPending === true ? props.expected : rows.length === 0 ? undefined : rows.length;
  const browse =
    offered && props.appId !== undefined
      ? (props.productionCode ?? NO_CODE).map((entry) => ({
          label:
            (props.productionCode ?? NO_CODE).length === 1
              ? "Browse production's files"
              : `Browse ${entry.service}'s files`,
          to: gitCodeLink({ appId: props.appId!, repo: entry.repository }, entry.sha),
        }))
      : [];
  // While it releases, a service it redeploys is deploying — its step says so — and what it ran
  // is no fact to be unable to tell.
  const untold =
    outcome.kind === "releasing"
      ? props.untold.filter((service) => !deployed.includes(service))
      : props.untold;
  const version = offered && !nothing ? props.version : undefined;
  // Where a Mate can act, the sheet and the panel send the same request.
  const ask =
    (offered || (stopped && keyStop === undefined)) &&
    fix !== undefined &&
    props.fixer !== undefined
      ? {
          label:
            stopped && renderPanel !== undefined
              ? WORK_PRESS_WORDS.fix(props.fixer)
              : `Ask ${props.fixer} to ${fix.verb}`,
          onPress: () => props.onFix(fix.problem),
        }
      : undefined;
  const outsideList =
    props.outside === undefined ? undefined : (
      <OutsideCommitsList appId={props.appId} onOpen={props.onOpenChange} outside={props.outside} />
    );
  const compareFailure =
    props.comparisonFailure === undefined ? null : (
      <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
    );
  const untoldServices =
    untold.length === 0 ? null : (
      <Text className="mt-1.5" render={<p />} variant="description">
        {cannotTellWhatRuns(untold)}.
      </Text>
    );
  const versionAction =
    version !== undefined && !changing && checkedVersion?.error === undefined ? (
      <InlineButton onClick={() => setChanging(true)}>Change</InlineButton>
    ) : undefined;
  const body = (
    <ZeropsReviewSurface
      consequence={note.words}
      consequenceRoom={unread && note.words === "" ? RELEASE_TAKES : undefined}
      consequenceTone={note.tone}
      dismiss={offered ? "Cancel" : outcome.kind === "released" ? "Done" : "Close"}
      frame={renderPanel === undefined ? undefined : "panel"}
      held={!offered}
      ask={props.stageFix === undefined ? ask : undefined}
      kind="release"
      kindLabel={props.name ?? ""}
      menu={[
        ...(props.stageFix !== undefined && primary?.enabled === true && primary.busy !== true
          ? [primary]
          : []),
        ...browse,
        ...reviewNext,
      ]}
      noteAction={note.action}
      onClose={props.onClose}
      panelHeader={renderPanel === undefined ? undefined : null}
      primary={
        props.stageFix === undefined
          ? primary
          : { ...props.stageFix, safe: false, enabled: press.kind !== "running" }
      }
      subtitle={
        <>
          <WordsOf words={subtitle} />
          {outcome.kind === "released" && open !== undefined ? (
            <>
              {" · "}
              <InlineButton render={<a href={open.url} rel="noreferrer" target="_blank" />}>
                {open.host}
                <ArrowUpRightIcon aria-hidden="true" className="ms-0.5" />
              </InlineButton>
            </>
          ) : null}
        </>
      }
      title={model.verdict.title}
      titleAction={renderPanel === undefined ? versionAction : undefined}
      titleId={props.titleId}
      titleWords={<WordsOf words={wordsNaming(model.verdict.title)} />}
      verdict={model.verdict}
      where={PRODUCTION}
    >
      <HqProblems problems={problems} />
      <ReleaseStageLine appId={props.appId} stage={props.stage} />
      {renderPanel !== undefined ? (
        <>
          {compareFailure}
          {untoldServices}
        </>
      ) : rows.length === 0 &&
        props.outside === undefined &&
        props.changesPending !== true &&
        untold.length === 0 &&
        props.comparisonFailure === undefined ? null : (
        <ReviewSection
          count={
            counted === undefined
              ? undefined
              : [
                  `${String(counted)} ${counted === 1 ? "change" : "changes"}`,
                  ...(props.commits === undefined || props.commits < counted
                    ? []
                    : [`${String(props.commits)} ${props.commits === 1 ? "commit" : "commits"}`]),
                ].join(" · ")
          }
          title={WORK_GROUP_WORDS.carries}
        >
          {compareFailure}
          {props.changesPending === true ? (
            offered ? (
              <ReleaseRowsSkeleton count={props.expected ?? 1} />
            ) : null
          ) : rows.length === 0 ? null : (
            <ReleaseWorkGroups
              rows={rows}
              renderRows={(works) => (
                <ReviewReleaseRows appId={props.appId} onOpen={props.onOpenChange} rows={works} />
              )}
            />
          )}
          {outsideList}
          {untoldServices}
        </ReviewSection>
      )}
      {nothing ? null : (
        <ReviewSection
          action={
            planState === undefined ? undefined : (
              <PlanState id={stateId} onAgain={props.onRetryServicePlan} state={planState} />
            )
          }
          title="What happens in production"
        >
          <GrowsInPlace>
            {busy === undefined ? null : (
              // What else production is doing, where that explains a wait: one calm sentence.
              <Text
                className="mb-2.5"
                render={<p />}
                variant="description"
                data-zerops-surface="release-production-busy"
              >
                <b className="font-medium text-foreground">Production is busy:</b> {busy.words} ·{" "}
                <RunningClock since={busy.first.since} />
                {busy.more}.{" "}
                {platform?.waits === true
                  ? `This release waits for ${busy.more === "" ? "it" : "them"}.`
                  : null}
              </Text>
            )}
            {/* One list from reading to done. Unread, it holds a step per service the release
                lists, by its name, and production answering: HQ's plan then says each one's line
                in place and adds what it creates. */}
            <ReleasePlan
              live={{ open, onAddDomain: props.onAddDomain }}
              logOf={props.logOf}
              running={platform?.ofStep}
              // Stopped, the way out is the foot's button: the step does not say it twice.
              onRenew={onRenew}
              renewing={renewal.kind === "working"}
              renewWord={keyRenewPress(renewal)}
              steps={renewal.kind === "renewed" ? keyRenewedSteps(steps) : steps}
              unread={!unread ? undefined : planState?.kind === "reading" ? "reading" : "unsaid"}
              values={
                unread
                  ? undefined
                  : values !== undefined
                    ? {
                        steps: values.steps,
                        onSave: offered ? values.onSave : undefined,
                        heldBy: valuesId,
                      }
                    : vaultReading && props.values?.state === "reading" && props.values.room
                      ? { steps: NO_VALUES, onSave: undefined, room: true }
                      : undefined
              }
            />
          </GrowsInPlace>
          {answerNote === undefined ? null : (
            <Text className="mt-1.5" render={<p />} variant="description">
              {answerNote}
            </Text>
          )}
        </ReviewSection>
      )}
      {version !== undefined && (changing || checkedVersion?.error !== undefined) ? (
        <ReviewSection title="Version">
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion?.error}
            version={version}
          />
        </ReviewSection>
      ) : null}
    </ZeropsReviewSurface>
  );
  if (renderPanel === undefined) return body;
  const runs =
    outcome.kind === "released"
      ? tag
      : props.replaces.kind === "release"
        ? props.replaces.tag
        : undefined;
  const barNote = offered && primary?.enabled === true && refused === undefined ? "" : note.words;
  return renderPanel({
    title: `Release ${tag}`,
    titleAction: versionAction,
    changes:
      props.changesPending === true
        ? undefined
        : rows.map((row) => ({
            ...row,
            number: row.change?.number,
          })),
    otherChanges: outsideList,
    status:
      outcome.kind !== "superseded" ? undefined : (
        <>
          {model.verdict.title} · <WordsOf words={subtitle} />
        </>
      ),
    body,
    bar: releaseStepBar({
      outcome: outcome.kind,
      state: barNote || (runs === undefined ? "" : WORK_PLACE_WORDS.release(runs)),
      activity: workReleaseActivity({
        tag,
        outcome: outcome.kind,
        since: props.started?.at,
        step: where.step,
        of: steps.length,
        now: props.now,
      }),
      tone: note.tone === "failed" ? "failed" : "quiet",
      primary,
      ask,
      stageFix: props.stageFix,
      next: reviewNext[0],
      sentence: offered ? model.consequence : undefined,
    }),
  });
}

const NO_PROBLEMS: ReadonlyArray<HqProblem> = [];
const NO_VALUES: ReadonlyArray<ReleaseValueStep> = [];
const NO_CODE: ReturnType<typeof productionCode> = [];

/** The services the release deploys to: the plan's, else the ones the comparison moves. */
function planDeployServices(
  plan: ReleaseServicePlan | undefined,
  services: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const planned =
    plan === undefined
      ? []
      : plan.operations.flatMap((operation) =>
          operation.kind === "deploy" ? [operation.service] : [],
        );
  return planned.length > 0 ? planned : services;
}

/** When the last of the release's deploys ended: when production took it. */
function newestEnd(progress: ReleaseProgress | undefined): string | undefined {
  let newest: string | undefined;
  for (const deploy of progress === undefined ? [] : progress.deploys) {
    if (deploy.state !== "live" || deploy.endedAt === null) continue;
    if (newest === undefined || Date.parse(deploy.endedAt) > Date.parse(newest))
      newest = deploy.endedAt;
  }
  return newest;
}

/**
 * A release delivered to a branch of a repository: Mate's push is the hand-over, and what happens
 * after it is that repository's. Its own facts, in the review's frame.
 */
function GitReleaseView(
  props: ReleaseReviewViewProps & {
    readonly git: NonNullable<ReleaseReviewViewProps["git"]>;
  },
) {
  const { rows, press, tag, outcome, renderPanel } = props;
  const offered = outcome.kind === "offered";
  const version =
    offered || (renderPanel === undefined && outcome.kind === "releasing")
      ? props.version
      : undefined;
  const checkedVersion =
    version === undefined || !offered
      ? undefined
      : releaseVersionField(version.value, version.tags);
  const [changing, setChanging] = useState(false);
  const inWords =
    (renderPanel !== undefined || props.replaces.kind === "first") &&
    !changing &&
    checkedVersion?.error === undefined;
  const model = releaseReview({
    tag,
    git: props.git,
    gate: props.gate,
    permission: props.permission,
    changes: props.changesPending === true ? undefined : rows.length,
    onStage: undefined,
    services: props.services,
    replaces: props.replaces,
    outcome: props.outcome,
    productionMoved: props.productionMoved,
    now: props.now,
  });
  const problems =
    press.kind === "refused"
      ? press.problems
      : props.outcome.kind === "failed"
        ? props.outcome.problems
        : props.problems;
  const fix = problemsFix(problems ?? NO_PROBLEMS) ?? model.verdict.fix;
  const refused = press.kind === "refused" ? press.reason : undefined;
  const ready = model.verdict.state === "release-ready";
  const { onReplaceToken } = props;
  const ask =
    fix === undefined || props.fixer === undefined
      ? undefined
      : { label: `Ask ${props.fixer} to ${fix.verb}`, onPress: () => props.onFix(fix.problem) };
  const primary =
    model.primary === undefined ||
    (model.primary.label === "Replace token" && onReplaceToken === undefined)
      ? undefined
      : {
          ...model.primary,
          enabled: model.primary.enabled && checkedVersion?.error === undefined,
          busy: press.kind === "running",
          label: press.kind === "running" ? `Releasing ${tag}` : model.primary.label,
          text: `${model.primary.label} to production`,
          onPress:
            model.primary.label === "Replace token" && onReplaceToken !== undefined
              ? onReplaceToken
              : props.onRelease,
        };
  const outsideList =
    props.outside === undefined ? undefined : (
      <OutsideCommitsList appId={props.appId} onOpen={props.onOpenChange} outside={props.outside} />
    );
  const versionAction =
    version !== undefined && inWords && offered ? (
      <InlineButton onClick={() => setChanging(true)}>Change</InlineButton>
    ) : undefined;
  const body = (
    <ZeropsReviewSurface
      consequence={refused ?? model.consequence}
      consequenceTone={refused === undefined ? undefined : "failed"}
      dismiss="Cancel"
      frame={renderPanel === undefined ? undefined : "panel"}
      fix={props.stageFix === undefined ? ask : undefined}
      kind="release"
      kindLabel={props.name ?? ""}
      onClose={props.onClose}
      panelHeader={renderPanel === undefined ? undefined : null}
      menu={
        props.stageFix !== undefined && primary?.enabled === true && primary.busy !== true
          ? [primary]
          : undefined
      }
      primary={
        props.stageFix === undefined
          ? primary
          : { ...props.stageFix, safe: false, enabled: press.kind !== "running" }
      }
      title={`Release ${tag}`}
      titleAction={renderPanel === undefined ? versionAction : undefined}
      titleId={props.titleId}
      titleWords={<WordsOf words={wordsNaming(`Release ${tag}`)} />}
      verdict={model.verdict}
      verdictInLine={!ready}
      whySaid={model.verdict.why.length > 0 && model.verdict.state !== "release-ready"}
      where={PRODUCTION}
    >
      <ReleaseStageLine appId={props.appId} stage={props.stage} />
      <ReviewSection title={renderPanel === undefined ? "Where" : "What happens in production"}>
        {model.repositories?.map((repo) => (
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
        {offered ? null : (
          <GitDeliveryStatus
            environment={{ tier: "production", target: props.git.attachment.target }}
            delivery={props.git.delivery}
            showDestination={false}
          />
        )}
      </ReviewSection>
      <HqProblems problems={problems} />
      {props.comparisonFailure === undefined ? null : (
        <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
      )}
      {renderPanel !== undefined || (rows.length === 0 && outsideList === undefined) ? null : (
        <ReviewSection title={WORK_GROUP_WORDS.carries}>
          {rows.length === 0 ? null : (
            <ReleaseWorkGroups
              rows={rows}
              renderRows={(works) => (
                <ReviewReleaseRows appId={props.appId} onOpen={props.onOpenChange} rows={works} />
              )}
            />
          )}
          {outsideList}
        </ReviewSection>
      )}
      {version !== undefined && !inWords ? (
        <ReviewSection title="Version">
          <ReleaseVersionField
            disabled={press.kind === "running" || !offered}
            error={checkedVersion?.error}
            version={version}
          />
        </ReviewSection>
      ) : null}
    </ZeropsReviewSurface>
  );
  if (renderPanel === undefined) return body;
  return renderPanel({
    title: `Release ${tag}`,
    titleAction: versionAction,
    changes:
      props.changesPending === true
        ? undefined
        : rows.map((row) => ({
            ...row,
            number: row.change?.number,
          })),
    otherChanges: outsideList,
    body,
    bar: releaseStepBar({
      outcome: outcome.kind,
      state: refused ?? model.verdict.why,
      activity: workReleaseActivity({
        tag,
        outcome: outcome.kind,
        since: props.started?.at,
        now: props.now,
      }),
      tone: refused === undefined ? "quiet" : "failed",
      primary,
      ask,
      stageFix: props.stageFix,
      sentence: ready ? model.consequence : undefined,
    }),
  });
}

/** A roll back's list as HQ compared it: its rows and how many move, or why that is not known. */
export type RollbackList =
  | {
      readonly state: "known";
      readonly rows: ReadonlyArray<ReviewReleaseRow>;
      readonly count: number;
      readonly atLeast: boolean;
    }
  | { readonly state: "reading" }
  /** HQ recorded no membership for a release in between: compared only if the person asks. */
  | { readonly state: "unrecorded"; readonly compare?: (() => void) | undefined }
  | {
      readonly state: "failed";
      readonly reason: string;
      readonly again?: (() => void) | undefined;
    };

/** What a roll back takes off production and brings back, and the services nothing is told of. */
interface RollbackLists {
  readonly leaving: ComparedCommits;
  readonly comingBack: ComparedCommits;
  readonly untold: ReadonlyArray<string>;
}

const NO_ASKS: ReadonlyMap<string, ReadonlyArray<CompareRead>> = new Map();
/** What a roll back to a release not listed goes back to: nothing. */
const NO_ENTRIES: ReadonlyArray<ReleaseEntry> = [];
const COMPARING: ComparedCommits = { state: "reading" };
const LISTS_UNREAD: RollbackLists = { leaving: COMPARING, comingBack: COMPARING, untold: [] };
/** A roll back's rows are never marked by the stage: nothing it brings back is new to `main`. */
const NO_MARKS: ReadonlyMap<string, ReleaseStageMark> = new Map();

/**
 * What HQ compares a roll back to `entries` from: per service, the commits production runs that the
 * release does not, and the ones it lists that production does not run — asked once what
 * production runs and the repositories it builds from are known.
 */
function useRollbackLists(
  groupId: string,
  entries: ReadonlyArray<ReleaseEntry> | undefined,
  runs: ReadonlyMap<string, ProductionRun> | undefined,
  repositories: ReadonlyMap<string, string> | undefined,
  /** Whether the person asked for the comparison: none is made before. */
  asked: boolean,
): RollbackLists {
  const reads = useMemo(
    () =>
      entries === undefined || runs === undefined || repositories === undefined
        ? undefined
        : rollbackReads({ productionRepositories: repositories, entries, running: runs }),
    [entries, repositories, runs],
  );
  const asks = useMemo(
    () =>
      reads === undefined || !asked
        ? NO_ASKS
        : new Map([[groupId, [...reads.leaving, ...reads.comingBack]]]),
    [asked, groupId, reads],
  );
  const compares = useReleaseComparisons(asks);
  return useMemo(() => {
    if (reads === undefined) return LISTS_UNREAD;
    const answered = compares.get(groupId);
    const listOf = (listReads: ReadonlyArray<CompareRead>): ComparedCommits =>
      answered === undefined
        ? COMPARING
        : {
            ...movedCommits({ reads: listReads, ...answered }),
            again: () => answered.again(listReads),
          };
    return {
      leaving: listOf(reads.leaving),
      comingBack: listOf(reads.comingBack),
      untold: reads.untold,
    };
  }, [compares, groupId, reads]);
}

function RollbackData({
  detail,
  flow,
  name,
  tag,
  titleId,
  onClose,
  onOpenChange,
}: {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
  readonly name: string | undefined;
  readonly tag: string;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly onOpenChange: (row: ReviewReleaseRow) => void;
}) {
  const verbs = useFlowVerbs();
  const mateNames = useMateNames();
  const mates = useZeropsReviewMates(flow.groupId);
  const askMateToFix = useAskMateToFix();
  const now = useNowMs();
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  // The release the roll back made — HQ's answer, not the flow's guess — which the review follows
  // through HQ's record of it and production's deploy, as a release's.
  const [made, setMade] = useState<string | undefined>(undefined);
  // What the review offered when it was pressed: HQ's flow moves under the request (production's
  // baseline, the next version), and the review keeps saying what was approved.
  const [asked, setAsked] = useState<{ runs: typeof flow.release.runs; tag: string } | undefined>(
    undefined,
  );
  const suggestion = asked?.tag ?? flow.release.suggestion;
  const runs = asked === undefined ? flow.release.runs : asked.runs;
  // A roll back to this release already on its way, pressed elsewhere — production's "Rolling back
  // to v0.1.0" line opens this review on it: it follows that roll back to its end, held once seen.
  const onItsWay = rollbackOnItsWay({
    inFlight: flow.release.inFlight,
    releases: flow.releases,
    tag,
  });
  const [following, setFollowing] = useState<string | undefined>(undefined);
  if (made === undefined && following === undefined && onItsWay !== undefined)
    setFollowing(onItsWay);
  const followed = made ?? following;
  const follows = releaseFollows({
    made,
    held: following === undefined ? undefined : { tag: following },
    press,
    inFlight: onItsWay,
    stalled: flow.release.stalled,
    suggestion,
    releases: flow.releases,
  });
  const tagged = followed === undefined ? undefined : follows.tagged;
  const done = press.kind === "done";
  const tracking = done || following !== undefined;
  const clockMs = useSecondsNowMs(tracking && follows.ticking);
  // Past the wait for it, or with a newer release above it, the roll back says how it ended.
  const outcome = releaseOutcomeOf({
    tagged,
    releasing: tracking,
    stalled: tracking && follows.stalled,
    superseded: tracking ? follows.superseded : undefined,
    reads: { environmentInputs: flow.environmentInputs, stalled: flow.release.stalled },
    pressing: false,
    tag: followed ?? suggestion,
    clockMs,
  });
  // What production ran as it was offered, held from the press: once it lands, production runs
  // the roll back's own tag.
  const current = { tag, live: flow.releases.find((entry) => entry.standing === "live")?.tag };
  const [held, setHeld] = useState<typeof current | undefined>(undefined);
  const keep = holdReleaseFacts({ held, current, press, outcome });
  if (keep !== held) setHeld(keep);
  const earlier = flow.releases.find((entry) => entry.tag === tag);
  const { repositories } = flow.release;
  // What leaves and what comes back is what the releases in between recorded they carried; a
  // repository is compared only for a side no release recorded, and only once the person asks.
  const liveTag = flow.releases.find((entry) => entry.standing === "live")?.tag;
  const recorded = useMemo(
    () =>
      detail.releases === undefined
        ? undefined
        : rollbackFromHistories({ releases: detail.releases, live: liveTag, target: tag }),
    [detail.releases, liveTag, tag],
  );
  const [compareAsked, setCompareAsked] = useState(false);
  const lists = useRollbackLists(flow.groupId, earlier?.entries, runs, repositories, compareAsked);
  const compareUnrecorded =
    earlier === undefined
      ? undefined
      : () => {
          setCompareAsked(true);
        };
  const listOf = (side: "leaving" | "comingBack"): RollbackList => {
    const told = recorded?.[side];
    if (told?.state === "known" && detail.changes !== undefined) {
      return {
        state: "known",
        rows: reviewRowsOf(
          releaseChangeRows({
            moved: carriedMoved({ changes: told.changes, known: detail.changes, repositories }),
            marks: NO_MARKS,
          }),
          { mates, mateNames, now, ages: true },
        ),
        count: told.changes.length,
        atLeast: false,
      };
    }
    if (!compareAsked) return { state: "unrecorded", compare: compareUnrecorded };
    const moved = lists[side];
    return moved.state !== "known"
      ? moved
      : {
          state: "known",
          rows: reviewRowsOf(releaseChangeRows({ moved: moved.moved, marks: NO_MARKS }), {
            mates,
            mateNames,
            now,
            ages: true,
          }),
          ...movedCount(moved.moved),
        };
  };
  // A roll back that hasn't landed is anybody's to look into, as a release's (S6, `fixMates.ts`).
  const [fixer] = useFixMates({
    projectId: flow.groupId,
    groupId: flow.groupId,
  });
  const rollBack = async () => {
    setAsked({ runs: flow.release.runs, tag: flow.release.suggestion });
    setPress({ kind: "running" });
    const answer = await verbs.rollBack(flow, tag);
    setPress(
      answer.ok
        ? { kind: "done", deploys: answer.deploys, rollout: answer.rollout }
        : { kind: "refused", reason: answer.reason, problems: answer.problems },
    );
    if (answer.ok) setMade(answer.tag);
    else setAsked(undefined);
  };
  return (
    <RollbackReviewView
      comingBack={listOf("comingBack")}
      fixer={fixer?.name}
      leaving={listOf("leaving")}
      live={(keep ?? current).live}
      // Rolling back is a release: HQ's rule for releasing decides, whatever else holds Release
      // back now.
      permission={flow.release.permission}
      name={name}
      nextTag={followed ?? suggestion}
      now={now}
      onClose={onClose}
      onFix={(problem) => {
        if (fixer === undefined) return;
        askMateToFix(fixer.mateProjectId, problem);
        onClose();
      }}
      onOpenChange={onOpenChange}
      onRollBack={() => {
        void rollBack();
      }}
      outcome={outcome}
      press={press}
      services={rollbackServices({ entries: earlier?.entries ?? NO_ENTRIES, runs })}
      tag={tag}
      titleId={titleId}
      untold={lists.untold}
      appId={flow.groupId}
      where={(earlier?.entries ?? NO_ENTRIES).map((entry) => {
        const repository = repositories?.get(entry.service);
        return {
          service: entry.service,
          line: `goes back to ${shortCommit(entry.commit)}`,
          code: repository === undefined ? undefined : { repository, sha: entry.commit },
        };
      })}
    />
  );
}

export interface RollbackReviewViewProps {
  readonly name: string | undefined;
  /** The earlier release production goes back to. */
  readonly tag: string;
  /** The tag the roll back makes. */
  readonly nextTag: string;
  readonly live: string | undefined;
  readonly services: ReadonlyArray<string>;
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
  readonly press: ReviewPress;
  /** The person's own Mate a roll back that hasn't landed is handed to, the one they used last. */
  readonly fixer?: string | undefined;
  readonly onFix?: ((problem: FixProblem) => void) | undefined;
  /** Where the tag it made stands, once it was made. */
  readonly outcome: ReleaseOutcome;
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
  const listed = list.state === "known" && list.rows.length > 0;
  return (
    <ReviewSection
      count={listed ? changesCountWords(list.count, list.atLeast) : undefined}
      title={title}
    >
      {listed ? (
        <ReviewReleaseRows appId={appId} onOpen={onOpen} rows={list.rows} />
      ) : list.state === "failed" && list.again !== undefined ? (
        <ZeropsReadFailure
          action="Compare again"
          reason={rollbackListNote(side, list)}
          again={list.again}
        />
      ) : (
        <Text className="mt-1.5" render={<p />} variant="description">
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

export function RollbackReviewView(props: RollbackReviewViewProps) {
  const { press, tag } = props;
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
  const fix = problemsFix(problems ?? []) ?? model.verdict.fix;
  const onFix = props.onFix;
  const answer = useReviewDeploys(press);
  const answered = new Set(answer?.jobs.map(({ service }) => service));
  const untold = props.untold.filter((service) => !answered.has(service));
  return (
    <ZeropsReviewSurface
      consequence={model.consequence}
      dismiss={model.primary === undefined ? "Close" : "Cancel"}
      fix={
        fix === undefined || props.fixer === undefined || onFix === undefined
          ? undefined
          : {
              label: `Ask ${props.fixer} to ${fix.verb}`,
              onPress: () => {
                onFix(fix.problem);
              },
            }
      }
      kind="rollback"
      kindLabel={props.name ?? reviewKindLine("rollback")}
      meta={model.meta}
      onClose={props.onClose}
      primary={
        model.primary === undefined
          ? undefined
          : {
              ...model.primary,
              icon: "rollback",
              busy: press.kind === "running",
              label: press.kind === "running" ? `Rolling back to ${tag}` : model.primary.label,
              onPress: props.onRollBack,
            }
      }
      title={`Roll back to ${tag}`}
      titleId={props.titleId}
      verdict={model.verdict}
      where={PRODUCTION}
    >
      <HqProblems problems={problems} />
      <RollbackListSection
        appId={props.appId}
        list={props.leaving}
        onOpen={props.onOpenChange}
        side="leaving"
        title="Leaves production"
      >
        {untold.length === 0 ? null : (
          <Text className="mt-1.5" render={<p />} variant="description">
            {cannotTellWhatRuns(untold)}.
          </Text>
        )}
      </RollbackListSection>
      <RollbackListSection
        appId={props.appId}
        list={props.comingBack}
        onOpen={props.onOpenChange}
        side="coming-back"
        title="Comes back"
      />
      {props.where.length === 0 && answer === undefined ? null : (
        <ReviewSection title="Where">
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
        </ReviewSection>
      )}
    </ZeropsReviewSurface>
  );
}
