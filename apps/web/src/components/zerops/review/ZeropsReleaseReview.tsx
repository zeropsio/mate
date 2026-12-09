import type { HqProblem } from "@t3tools/shared/hqProblems";
import { problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { HqProblems } from "./HqProblems";
import { GitDeliveryStatus, gitWhereLine } from "../GitDeliveryStatus";
/**
 * A release's review, and a roll back's (R5, R6), in the work card's anatomy (`WorkCardSheet`).
 *
 * Its title names the version; its card is the release's steps (`ProcessLine`): the reader's own
 * press inline on the first, with Change for the version beside it, or whom it waits on; a deploy
 * per service, `v0.1.8 → v0.1.9` at its end; production answering. Pressed, the same steps tick in
 * place, and it ends live, or stopped on the step that stopped with the way out of that failure
 * (S6). A verdict or why is one line under them. While it reads, its places stand in the ready
 * sheet's size.
 *
 * Under the rule, What goes out: one row per change, its number, title and maker. Each opens that
 * change's review in place (`ZeropsReleaseSteps`), with "← Release" back to where the release was.
 *
 * A roll back is the same sheet, naming the version production goes back to: what leaves
 * production and what comes back, as HQ compares them from what production runs (`rollbackReads`),
 * each change opening its review in place with "← Roll back"; then Where, the commit each service
 * goes back to.
 *
 * The views take every read handed in, so the harness shows each state.
 */
import {
  flowVerbKey,
  RELEASE_ASK_PRESS,
  cannotTellWhatRuns,
  type GroupFlowAddress,
  outsideMoved,
  carriedMoved,
  holdReleaseFacts,
  movedCommits,
  movedCount,
  releaseFacts,
  releaseFollows,
  releaseOutcomeOf,
  releaseReview,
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
  rollbackServices,
  shortCommit,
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
import { ArrowUpRightIcon, CircleCheckIcon, GlobeIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Input } from "~/components/ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type {
  ProcessPerson,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  RELEASE_STEPS_AHEAD,
  rolloutStepsOf,
  type RolloutStep,
} from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { ProcessLine, StepPress } from "../process/ProcessLine";
import { WorkCardSheet, type WorkSheetMenuItem } from "./WorkSheet";
import { MateFace } from "../primitives";
import { GitHubIcon } from "~/components/Icons";
import { Chip } from "~/components/ui/chip";
import { cn } from "~/lib/utils";
import {
  PLACE_STOP,
  PROCESS_PRESS_WORDS as PROCESS_PRESS,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  WORK_CARD_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { DeployLogDetails } from "../ZeropsDeployLog";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";

import { useFixMates } from "~/zerops/fixMates";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import {
  NO_ANSWER_IN_TIME,
  releaseRequestOf,
  type HqAppDetailRead,
  stageMarks,
  stageRead,
  stageStandings,
  type StageStandings,
} from "@t3tools/client-runtime/data";
import type { ReleaseVaultGap } from "@t3tools/shared/hqRelease";
import { vaultOutcome } from "../vault/vaultOutcome.logic";
import { keyRenewPress, NOT_RENEWING } from "~/zerops/renewDeployKey.logic";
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
import type { ReviewTarget } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useNowMs, useSecondsNowMs } from "~/zerops/useNowMs";
import { ZeropsReadFailure } from "../ZeropsReadFailure";
import { useReleaseComparisons, type ComparedCommits } from "~/zerops/useReleaseComparisons";
import { useZeropsReviewMates, type ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";

import { ZeropsChangeReview } from "./ZeropsChangeReview";
import {
  ReleaseValues,
  WordsOf,
  type ReleasePlanValues,
  type ReleaseStepLog,
} from "./ZeropsReleasePlan";
import { useReleaseSteps, ZeropsReleaseSteps } from "./ZeropsReleaseSteps";
import {
  inProductionWords,
  releaseNoteSaid,
  releasePlanned,
  releaseProcessOf,
  RELEASE_SHEET_WORDS,
  releaseStopReason,
  valuesHoldWords,
  valuesLacking,
  wordsNaming,
  type KeyRenewal,
  type ReleaseProgress,
  type ReleaseValueStep,
  type ReleaseValueWrite,
} from "./releaseSheet.logic";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import {
  productionBefore,
  releaseChangeRows,
  releaseOfferRows,
  outsideCommitsWords,
  rollbackListNote,
  type ReleaseChangeRow,
  type ReleaseStageMark,
  type RollbackSide,
  changeTitles,
} from "./ZeropsReview.logic";
import {
  ReviewSection,
  ReviewWhere,
  useReviewFold,
  type ReviewReleaseRow,
} from "./ZeropsReviewSurface";
import { useReviewDeploys } from "../ZeropsDeployAnswer";
import {
  deployAnswerSaid,
  deployKeyTrouble,
  deployLogTarget,
  jobInFlight,
  NOBODY_RELEASES,
  type HqJob,
} from "@t3tools/client-runtime/zerops/hq";
import type { ReleaseAsk } from "@t3tools/client-runtime/zerops/appOffers";
import { PressWithSentence } from "../PressWithSentence";
import { useDeployAnswerFollowing } from "~/zerops/activity/useDeployAnswerFollowing";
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
import { useProjectRelease } from "~/zerops/projectDoor";

type ReleaseTarget = Extract<ReviewTarget, { readonly kind: "release" | "rollback" }>;

/** Who reads a release's sheet: the viewer, by the names their organisation knows, in their clock. */
function useSheetReader() {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId === null ? undefined : orgId);
  const readerAt = (now: number): ProcessReader => ({
    person: {
      id: viewer ?? "",
      name: (viewer === undefined ? undefined : nameOf(viewer)) ?? "You",
    },
    now,
    clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
  });
  return { viewer, nameOf, readerAt };
}

/** A release the review lists from what HQ recorded; an HQ that records none is compared instead. */
const COMPARED = { compare: true } as const;
/** What production runs and builds from, read from the store; nothing is compared. */
const PLANNED = { plan: true } as const;

export function ZeropsReleaseReview({
  target,
  titleId,
  onClose,
}: {
  readonly target: ReleaseTarget;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  // What a release lists is its application's detail: held while it is drawn.
  const detail = useHqAppDetail(target.groupId);
  const { flows } = useProjectFlows(
    useMemo(() => [target.groupId], [target.groupId]),
    PLANNED,
  );
  const flow = flows.get(target.groupId);
  const kind = target.kind === "release" ? "release" : "rollback";
  if (flow === undefined) {
    return <ReleaseReadingView kind={kind} onClose={onClose} titleId={titleId} />;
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
  titleId,
  onClose,
  onOpenChange,
}: {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly onOpenChange: (row: ReviewReleaseRow) => void;
}) {
  const verbs = useFlowVerbs();
  const work = useAppWork(flow.groupId);
  const { offered, failed } = useProjectRelease(flow.groupId);
  const { viewer, nameOf, readerAt } = useSheetReader();
  const [askRefused, setAskRefused] = useState<string>();
  const { ask } = flow.release;
  const askView: ReleaseAskView = {
    ask,
    askedBy: ask.kind !== "asked" ? null : ask.by === viewer ? "you" : (nameOf(ask.by) ?? null),
    asking: verbs.pending.has(flowVerbKey({ kind: "ask-release", groupId: flow.groupId })),
    refused: askRefused,
    onAsk: () => {
      setAskRefused(undefined);
      void verbs.askRelease(flow).then((answer) => {
        if (!answer.ok) setAskRefused(answer.reason);
      });
    },
  };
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
  const [receipt, setReceipt] = useState<{
    readonly requestId: string;
    readonly press: Extract<ReviewPress, { kind: "done" }>;
  }>();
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
  // When releases first become known, "See why" follows the release HQ says ended without landing
  // (`project.release` `failed`), the one the Next Release bar says failed.
  // "Review a new release" returns to the offer.
  const [reopened, setReopened] = useState<string | null | undefined>(undefined);
  if (reopened === undefined && flow.releasesRead === "answered")
    setReopened(
      flow.release.git !== undefined || releaseAnswer?.inFlight != null || made !== undefined
        ? null
        : failed,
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
  const production = flow.environmentInputs.find((entry) => entry.tier === "production");
  // Production's Zerops project, where it is one: a Git destination has no addresses here.
  const productionProject =
    production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const productionAddresses = usePlaceAddresses(productionProject).open;
  // Stage, where what goes out ran: its site beside its result in the head.
  const stageTarget = flow.environmentInputs.find((entry) => entry.id === mainStage?.id)?.target;
  const stageSite = usePlaceAddresses(
    stageTarget?.kind === "zerops" ? stageTarget.projectId : undefined,
  ).open[0];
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
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  useEffect(() => {
    if (receipt === undefined || operations === null) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    void operations.untilApplied(receipt.requestId, signal).then((application) => {
      if (controller.signal.aborted) return;
      setPress(application === "applied" ? receipt.press : { kind: "idle" });
      setReceipt(undefined);
    });
    return () => controller.abort();
  }, [operations, receipt]);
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
    reviewing && offered,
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
  const releaseGate = !offered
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
  const valuesAsked =
    reviewing && outcome.kind === "offered" && flow.release.git === undefined && offered;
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
      setReceipt({
        requestId: answer.requestId,
        press: { kind: "done", deploys: answer.deploys, rollout: answer.rollout },
      });
    } else {
      setSubmittedRows(undefined);
      setPress({ kind: "refused", reason: answer.reason, problems: answer.problems });
    }
    // The tag it made is the one the review follows from here.
    setMade(answer.ok ? (answer.tag ?? chosen.tag) : undefined);
  };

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
  const startedBy =
    follows.tagged?.by === undefined
      ? press.kind === "running" || press.kind === "done"
        ? "you"
        : undefined
      : follows.tagged.by === viewer
        ? "you"
        : nameOf(follows.tagged.by);

  return (
    <>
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
        steps={rolloutStepsOf(production?.release, follows.tag)}
        started={{ at: follows.tagged?.taggedAt, by: startedBy }}
        logOf={(service) => {
          const job = jobs.find((entry) => entry.service === service)?.job;
          const target = job === undefined ? undefined : deployLogTarget(job);
          return target === undefined || productionProject === undefined
            ? undefined
            : { projectId: productionProject, target };
        }}
        expected={releaseAnswer?.carries?.length}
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
        ask={askView}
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
        stageSite={stageSite}
        reader={readerAt(follows.ticking ? clockMs : now)}
        now={follows.ticking ? clockMs : now}
        onClose={onClose}
        onOpenChange={onOpenChange}
        onFix={(problem) => {
          if (fixer === undefined) return;
          askMateToFix(fixer.mateProjectId, problem);
          onClose();
        }}
        appId={flow.groupId}
        onRelease={() => {
          void release();
        }}
        outcome={outcome}
        outside={outside}
        press={press}
        productionMoved={productionMoved}
        replaces={facts.replaces}
        rows={rows}
        untold={flow.release.untold}
        services={facts.services}
        tag={facts.tag}
        version={{
          value: versionValue,
          onChange: setTypedVersion,
          tags: versionTags,
          suggestions,
          nextPatch: suggestion,
        }}
        titleId={titleId}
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
  readonly stage: StageStandings | undefined;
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
                marks: stageMarks({ contents: recorded.moved, stage, mainHeads }),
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
                marks: stageMarks({ contents: compared.contents, stage, mainHeads }),
              }).filter((row) => row.change === undefined),
              { mates, mateNames, now, ages: false },
            ),
          };
  return { count: count.total, atLeast: count.atLeast, list };
}

export interface ReleaseReviewViewProps {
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
  /**
   * HQ's steps of the release in production (`ReleaseRollout.steps`), once production's rollout
   * is this release's; none before.
   */
  readonly steps?: ReadonlyArray<RolloutStep> | undefined;
  /** When the release on its way was made, and who asked for it: "you", or a person's name. */
  readonly started?:
    | { readonly at: string | undefined; readonly by: string | undefined }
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
  readonly git?: ZeropsProjectFlow["release"]["git"];
  /** HQ has not said what the release carries: its rows hold their places. */
  readonly changesPending?: boolean | undefined;
  /** The commits no change landed, once the offer counts them. */
  readonly outside?: OutsideCommits | undefined;
  readonly comparisonFailure?:
    | { readonly reason: string; readonly again?: (() => void) | undefined }
    | undefined;
  /** Stage's site, where the changes ran before they go out. */
  readonly stageSite?: { readonly url: string } | undefined;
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
        /** Production's doors (`placeDoors`): its first is where it is opened. */
        readonly addresses: ReadonlyArray<Pick<GroupFlowAddress, "service" | "url" | "host">>;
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
  readonly onFix: (problem: FixProblem) => void;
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
  titleId,
  onClose,
}: {
  readonly kind: "release" | "rollback";
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  return (
    <WorkCardSheet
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

/** The fold of what goes out, open: its count, and its own state at its label's end. */
function WhatGoesOut({
  outcome,
  count,
  action,
  children,
}: {
  readonly outcome: ReleaseOutcome;
  readonly count?: string | undefined;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const fold = useReviewFold(true);
  return (
    <ReviewSection
      action={action}
      count={count}
      fold={fold}
      title={RELEASE_SHEET_WORDS.whatGoesOut(outcome)}
    >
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
    <ol aria-busy="true" className="m-0 grid min-w-0 list-none gap-4 p-0 pt-2">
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
          <Skeleton
            className={index % 2 === 0 ? "h-2.5 w-64" : "h-2.5 w-48"}
            shape="pill"
            surface="card"
          />
          <Skeleton className="size-4" shape="pill" surface="card" />
        </li>
      ))}
    </ul>
  );
}

/** The rows' one grid: each title on one edge, whatever leads its row. */
const ROWS = "-mx-2.5 m-0 grid list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 p-0";
const ROW =
  "col-span-full grid min-h-10 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong";

const STAGE_WORDS: Record<ReviewReleaseRow["stage"], string | undefined> = {
  "on-stage": undefined,
  "deploying-on-stage": "deploying on stage",
  "failed-on-stage": "failed on stage",
  none: undefined,
};

/**
 * What goes out, in the Board's and the pill's row: its `#N` in Merged's ink, its title, and at
 * its end who made it (its Mate's face; GitHub's mark for a change no Mate made) — or where it
 * stands on Stage, where that stands out. Who made it and when it merged is its tooltip. A change
 * opens its sheet in place; a commit no change landed opens its page in the Git browser.
 */
function ReleaseChangeRows({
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

function ReleaseChangeRow({
  row,
  onOpen,
  appId,
}: {
  readonly row: ReviewReleaseRow;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId: string | undefined;
}) {
  const stage = STAGE_WORDS[row.stage];
  const maker =
    row.face === undefined ? (
      row.change === undefined ? null : (
        <GitHubIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      )
    ) : (
      <MateFace
        shape={row.face.shape}
        size={16}
        state={row.face.state ?? "idle"}
        tint={row.face.tint}
      />
    );
  const end =
    stage === undefined ? (
      maker === null || row.sub === "" ? (
        maker
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="flex" />}>{maker}</TooltipTrigger>
          <TooltipPopup>{row.sub}</TooltipPopup>
        </Tooltip>
      )
    ) : (
      <Text render={<span />} variant={row.stage === "failed-on-stage" ? "error" : "meta"}>
        {stage}
      </Text>
    );
  const parts = (
    <span className={cn(ROW, "pointer-fine:group-hover/row:bg-item-hover")}>
      {row.change === undefined ? (
        <span />
      ) : (
        <Chip form="change" ink={{ stop: PLACE_STOP.stage }}>
          {WORK_CARD_WORDS.number(row.change.number)}
        </Chip>
      )}
      <Text render={<span />} truncate variant="heading">
        {row.title}
      </Text>
      <span className="flex justify-end">{end}</span>
    </span>
  );
  if (onOpen === undefined)
    return <span className="col-span-full grid grid-cols-subgrid">{parts}</span>;
  if (row.change === undefined)
    return appId === undefined || row.commit === undefined ? (
      <span className="col-span-full grid grid-cols-subgrid">{parts}</span>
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

/** Stage's result for what goes out, at the fold's label: ✓ where it ran all of it, and its site. */
function StageMark({
  rows,
  site,
}: {
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  readonly site: { readonly url: string } | undefined;
}) {
  const onStage = rows.filter((row) => row.stage === "on-stage").length;
  const words = RELEASE_SHEET_WORDS;
  return (
    <Text className="inline-flex items-center gap-1.5" render={<span />} variant="meta">
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex items-center gap-1.5" tabIndex={0} />}>
          <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0" />
          {words.stage}
          {onStage === rows.length ? (
            <CircleCheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-ok" />
          ) : (
            <span className="tabular-nums">
              {onStage}/{rows.length}
            </span>
          )}
        </TooltipTrigger>
        <TooltipPopup>{words.onStage(onStage, rows.length)}</TooltipPopup>
      </Tooltip>
      {site === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={words.openStage}
                render={<a href={site.url} rel="noreferrer" target="_blank" />}
                size="icon-xs"
                variant="ghost-muted"
              />
            }
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>{words.openStage}</TooltipPopup>
        </Tooltip>
      )}
    </Text>
  );
}

/** HQ's plan read, at the press's side: its wait's words, then that it is late, with Try again. */
const WAIT_WORDS: Record<ReleasePlanWait, string> = {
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
}: {
  readonly wait: ReleasePlanWait;
  readonly onAgain: (() => void) | undefined;
}) {
  return (
    <Text
      aria-live="polite"
      className="inline-flex min-w-0 items-center gap-1.5"
      data-release-plan-state={wait}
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

/** The ask to release as the sheet draws it: HQ's answer, who asked, and the press's own state. */
export interface ReleaseAskView {
  readonly ask: ReleaseAsk;
  /** Who asked, as the reader reads them: `"you"`, a name, or `null` for somebody unnamed. */
  readonly askedBy: "you" | string | null;
  readonly asking: boolean;
  /** HQ's refusal of the reader's ask, in the ask's words. */
  readonly refused: string | undefined;
  readonly onAsk: () => void;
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
      return (
        <>
          <div className="flex items-center gap-2" data-release-ask="">
            <PressWithSentence
              disabled={view.asking}
              label={view.asking ? RELEASE_ASK_PRESS.running : RELEASE_ASK_PRESS.label}
              onClick={view.onAsk}
              sentence={RELEASE_ASK_PRESS.sentence}
              size="sm"
            />
          </div>
          {view.refused === undefined ? null : <SheetLine tone="failed" words={view.refused} />}
        </>
      );
  }
}

export function ReleaseReviewView(props: ReleaseReviewViewProps) {
  return props.git === undefined ? (
    <ProductionReleaseView {...props} />
  ) : (
    <GitReleaseView {...props} git={props.git} />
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

/** "Change" beside the press: the version it tags is named in its words; this names another. */
function ChangeVersion({ onPress }: { readonly onPress: () => void }) {
  return (
    <Text render={<span />} variant="remark">
      <InlineButton onClick={onPress} tone="muted">
        {RELEASE_SHEET_WORDS.changeVersion}
      </InlineButton>
    </Text>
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
function ReleaseSheet(props: {
  readonly tag: string;
  readonly outcome: ReleaseOutcome;
  readonly replaces: ReleaseReplaces;
  /** HQ's steps of it in production (`ReleaseRollout.steps`). */
  readonly steps: ReadonlyArray<RolloutStep>;
  /** Where production answers, without its scheme. */
  readonly host?: string | undefined;
  /** The service whose job failed it, where HQ recorded one. */
  readonly failedService?: string | undefined;
  readonly released: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /** Whom its first step waits on, where the reader may not release (`PROCESS_STEP.releaser`). */
  readonly releaser: string | undefined;
  readonly rollback?: true;
  /** The Mate a release that stopped is handed to. */
  readonly fixer: string | undefined;
  /** Why it stopped, where no step says it. */
  readonly why: string | undefined;
  readonly reader: ProcessReader;
  readonly nowMs: number;
  /** A write of its own on its way, or the press held: its presses stand disabled. */
  readonly writing: boolean;
  readonly presses: (stopped: StoppedStep | undefined) => ReadonlyArray<ProcessPress>;
  readonly beside?: ReactNode;
  readonly onPress: (press: ProcessPress, stopped: StoppedStep | undefined) => void;
  /** What the release needs before its steps: the values production's vault lacks. */
  readonly before?: ReactNode;
  /** Under its steps; given where it stopped where it says that. */
  readonly foot: ReactNode | ((stopped: StoppedStep | undefined) => ReactNode);
  /** Nothing to release: no steps, its one line alone. */
  readonly nothing?: string | undefined;
  readonly menu?: ReadonlyArray<WorkSheetMenuItem> | undefined;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  const { reader } = props;
  const process = releaseProcessOf({
    tag: props.tag,
    outcome: props.outcome,
    replaces: props.replaces,
    steps: props.steps,
    host: props.host,
    released: props.released,
    mayRelease: props.releaser === undefined && props.nothing === undefined,
    releaser: props.releaser,
    rollback: props.rollback,
    fixer: { id: props.fixer ?? "", name: props.fixer ?? "", tint: "slate" },
    why: props.why,
  });
  const failedStep = process.steps.find((step) => step.state === "failed");
  const stopped: StoppedStep | undefined =
    failedStep === undefined
      ? undefined
      : { name: failedStep.name, service: props.failedService, reason: process.cause };
  const presses = props.presses(stopped);
  const onPress = (press: ProcessPress) => props.onPress(press, stopped);
  const title = RELEASE_SHEET_WORDS.title(
    props.rollback === true ? "rollback" : "release",
    props.tag,
  );
  return (
    <WorkCardSheet
      card={
        props.nothing !== undefined ? undefined : (
          <div className="grid min-w-0 gap-4 pt-2">
            {props.before}
            <ProcessLine
              nowMs={props.nowMs}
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
          </div>
        )
      }
      foot={
        props.nothing !== undefined ? (
          <SheetLine words={props.nothing} />
        ) : typeof props.foot === "function" ? (
          props.foot(stopped)
        ) : (
          props.foot
        )
      }
      menu={props.menu}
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
 * title, then its steps in the card's line (`ProcessLine`) — the reader's face with Release where
 * the step is theirs, whoever may release where it is not, then HQ's steps of it in production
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
  const [allRows, setAllRows] = useState(false);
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
  const services = unread ? (props.listed ?? props.services) : props.services;
  const refused = press.kind === "refused" ? press.reason : undefined;
  const problems =
    press.kind === "refused"
      ? press.problems
      : (props.servicePlanProblems ??
        (outcome.kind === "failed" ? outcome.problems : props.problems));
  const fix = problemsFix(problems ?? NO_PROBLEMS) ?? model.verdict.fix;

  const open = props.production?.addresses[0];
  // HQ's steps once production's rollout is this release's; before, each is still to come.
  const steps =
    props.steps ?? (offered || outcome.kind === "releasing" ? RELEASE_STEPS_AHEAD : NO_STEPS);
  const stopReason = releaseStopReason(props.progress);
  const vaultReading = offered && props.gate.allowed && props.values?.state === "reading";
  // What production's vault lacks is added first: the release waits on each, named.
  const values = props.values?.state === "known" ? props.values : undefined;
  const lacking = offered && values !== undefined ? valuesLacking(values.steps) : NO_VALUES;
  const valuesId = useId();
  const mayRelease =
    offered &&
    model.primary?.enabled === true &&
    !reading &&
    checkedVersion?.error === undefined &&
    props.servicePlanFailure === undefined &&
    !vaultReading &&
    lacking.length === 0;
  // HQ does not offer this reader the release: its step names who may, and offers them nothing.
  const releaser = props.permission?.allowed === false ? PROCESS_STEP.releaser(false) : undefined;
  const { reader } = props;
  const presser =
    props.started?.by === undefined
      ? undefined
      : props.started.by === "you"
        ? reader.person
        : { id: props.started.by, name: props.started.by };
  const stops =
    outcome.kind === "failed" || outcome.kind === "stalled" || outcome.kind === "superseded";
  // A release the reader pressed that stopped is theirs to take on: its failed step is their step.
  const theirsStopped = stops && presser !== undefined && presser.id === reader.person.id;
  const renewal = props.keyRenewal?.run ?? NOT_RENEWING;
  const onRenew = props.keyRenewal?.onRenew;
  const fixProblem = (stoppedAt: StoppedStep | undefined): FixProblem =>
    fix?.problem ?? {
      what: `Production's release ${tag} failed${stoppedAt?.service === undefined ? "" : ` at ${stoppedAt.service}`}.`,
      ...(stoppedAt?.reason === undefined ? {} : { error: stoppedAt.reason }),
      ask: "Find out why, fix it, and release again.",
    };
  const presses = (stoppedAt: StoppedStep | undefined): ReadonlyArray<ProcessPress> =>
    offered
      ? model.primary === undefined
        ? []
        : [{ act: "release", label: model.primary.label, tip: model.consequence, look: "primary" }]
      : theirsStopped
        ? [
            { act: "release-again", ...PROCESS_PRESS.releaseAgain, look: "primary" },
            { act: "ask-to-fix", ...PROCESS_PRESS.askToFix(props.fixer ?? ""), look: "quiet" },
            ...(stoppedAt?.service !== undefined && props.logOf?.(stoppedAt.service) !== undefined
              ? [{ act: "open-log" as const, ...PROCESS_PRESS.openLog, look: "quiet" as const }]
              : []),
          ]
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
      case "open-log":
        setLogShown((shown) => (shown === undefined ? stoppedAt?.service : undefined));
        return;
      default:
        return;
    }
  };
  const log = logShown === undefined ? undefined : props.logOf?.(logShown);
  const versionAsked = offered && props.version !== undefined && !nothing;
  const fieldShown = versionAsked && (changing || checkedVersion?.error !== undefined);
  const planWait =
    offered && props.servicePlanFailure === undefined && checkedVersion?.error === undefined
      ? reading || vaultReading
        ? props.gate.allowed && !vaultReading
          ? (props.servicePlanWait ?? "started")
          : "started"
        : undefined
      : undefined;
  // Said under the steps where the press is held or refused: the steps draw no reason of their own.
  const held =
    !offered || releaser !== undefined
      ? undefined
      : refused !== undefined
        ? { words: inProductionWords(refused, props.environmentName), tone: "failed" as const }
        : props.servicePlanFailure !== undefined
          ? {
              words:
                problems !== undefined && problems.length > 0
                  ? "Nothing is released until this is fixed."
                  : inProductionWords(props.servicePlanFailure, props.environmentName),
              tone: "failed" as const,
              again: {
                label: props.servicePlanFailure === NO_ANSWER_IN_TIME ? TRY_AGAIN : REVIEW_AGAIN,
                onPress: () => props.onRetryServicePlan?.(),
              },
            }
          : blocked
            ? { words: inProductionWords(model.verdict.why, props.environmentName) }
            : lacking.length > 0
              ? { words: valuesHoldWords(lacking) }
              : undefined;
  // Why it stopped, where its failed step is not the reader's own to say it.
  const stopped =
    stops && !theirsStopped
      ? inProductionWords(model.verdict.why, props.environmentName)
      : undefined;
  // HQ's own note on what it asked for at the press, where it left one.
  const answer = useReviewDeploys(press);
  const answerNote = releaseNoteSaid({
    note: answer === undefined ? undefined : deployAnswerSaid(answer).note,
    stopped: stopReason,
    reasonGone: renewal.kind === "renewed",
    environmentName: props.environmentName,
  });
  const shown = allRows ? rows : rows.slice(0, ROWS_SHOWN);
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
    // Stopped on production's deploy key: releasing again cannot help, renewing the key does.
    const keyStop =
      stoppedAt?.reason === undefined ? undefined : deployKeyTrouble(stoppedAt.reason);
    return (
      <>
        <HqProblems problems={problems} />
        {held === undefined ? null : <SheetLine {...held} />}
        {offered ? <ReleaseAskFoot view={props.ask} /> : null}
        {stopped === undefined ? null : <SheetLine tone="failed" words={stopped} />}
        {!fieldShown || props.version === undefined ? null : (
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion?.error}
            version={props.version}
          />
        )}
        {keyStop === undefined || onRenew === undefined ? null : (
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
      </>
    );
  };
  return (
    <ReleaseSheet
      before={
        lacking.length === 0 && values === undefined ? null : (
          <ReleaseValues
            values={{
              steps: values?.steps ?? NO_VALUES,
              onSave: offered ? values?.onSave : undefined,
              heldBy: valuesId,
            }}
          />
        )
      }
      beside={
        planWait !== undefined ? (
          <PlanWait onAgain={props.onRetryServicePlan} wait={planWait} />
        ) : versionAsked && !fieldShown ? (
          <ChangeVersion onPress={() => setChanging(true)} />
        ) : null
      }
      fixer={props.fixer}
      foot={foot}
      menu={
        outcome.kind === "released" && open !== undefined
          ? [
              {
                label: PROCESS_PRESS.openSite.label,
                onPress: () => window.open(open.url, "_blank", "noreferrer"),
              },
            ]
          : undefined
      }
      nothing={nothing ? model.verdict.why : undefined}
      nowMs={props.now}
      onClose={props.onClose}
      onPress={onPress}
      outcome={outcome}
      presses={presses}
      reader={reader}
      released={
        presser === undefined
          ? undefined
          : { by: presser, at: props.started?.at ?? new Date(props.now).toISOString() }
      }
      releaser={releaser}
      replaces={props.replaces}
      failedService={
        props.progress?.deploys.find((job) => job.state === "failed" || job.state === "refused")
          ?.service
      }
      host={open?.host}
      steps={steps}
      tag={tag}
      titleId={props.titleId}
      why={stops ? (stopReason ?? model.verdict.why) : undefined}
      writing={offered && !mayRelease}
    >
      {!listsOut ? null : (
        <WhatGoesOut
          action={
            !props.hasStage || rows.length === 0 ? undefined : (
              <StageMark rows={rows} site={props.stageSite} />
            )
          }
          count={props.changesPending === true ? undefined : String(rows.length)}
          outcome={outcome}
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
          {rows.length > shown.length ? (
            <Button onClick={() => setAllRows(true)} size="sm" variant="ghost">
              Show {rows.length - shown.length} more
            </Button>
          ) : null}
          {props.outside === undefined ? null : (
            <OutsideCommitsList
              appId={props.appId}
              onOpen={props.onOpenChange}
              outside={props.outside}
            />
          )}
          {untold.length === 0 ? null : (
            <Text className="mt-1.5" render={<p />} variant="description">
              {cannotTellWhatRuns(untold)}.
            </Text>
          )}
        </WhatGoesOut>
      )}
    </ReleaseSheet>
  );
}

const NO_PROBLEMS: ReadonlyArray<HqProblem> = [];
const NO_VALUES: ReadonlyArray<ReleaseValueStep> = [];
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
  const version = offered || outcome.kind === "releasing" ? props.version : undefined;
  const checkedVersion =
    version === undefined || !offered
      ? undefined
      : releaseVersionField(version.value, version.tags);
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
      : { id: props.started.by, name: props.started.by };
  const fieldShown =
    version !== undefined && offered && (changing || checkedVersion?.error !== undefined);
  const release: ReadonlyArray<ProcessPress> =
    !offered || model.primary === undefined
      ? []
      : [{ act: "release", label: model.primary.label, tip: model.consequence, look: "primary" }];
  return (
    <ReleaseSheet
      beside={
        version === undefined || fieldShown ? null : (
          <ChangeVersion onPress={() => setChanging(true)} />
        )
      }
      fixer={props.fixer}
      foot={
        <>
          <HqProblems problems={problems} />
          {refused === undefined ? null : <SheetLine tone="failed" words={refused} />}
          {ready || releaser !== undefined || refused !== undefined ? null : (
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
          {!fieldShown || version === undefined ? null : (
            <ReleaseVersionField
              disabled={press.kind === "running" || !offered}
              error={checkedVersion?.error}
              version={version}
            />
          )}
        </>
      }
      nowMs={props.now}
      onClose={props.onClose}
      onPress={(pressed) => {
        if (pressed.act === "release") props.onRelease();
      }}
      outcome={outcome}
      presses={() => release}
      reader={reader}
      released={
        offered
          ? undefined
          : { by: presser, at: props.started?.at ?? new Date(props.now).toISOString() }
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
  tag,
  titleId,
  onClose,
  onOpenChange,
}: {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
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
  const { readerAt } = useSheetReader();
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
          rows: reviewRowsOf(
            releaseChangeRows({
              moved: moved.moved,
              marks: NO_MARKS,
              titles: changeTitles(detail.changes),
            }),
            {
              mates,
              mateNames,
              now,
              ages: true,
            },
          ),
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
      nextTag={followed ?? suggestion}
      now={now}
      reader={readerAt(now)}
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
      steps={rolloutStepsOf(
        flow.environmentInputs.find((entry) => entry.tier === "production")?.release,
        followed,
      )}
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
  /** The earlier release production goes back to. */
  readonly tag: string;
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
  readonly press: ReviewPress;
  /** The person's own Mate a roll back that hasn't landed is handed to, the one they used last. */
  readonly fixer?: string | undefined;
  readonly onFix?: ((problem: FixProblem) => void) | undefined;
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
  const fix = problemsFix(problems ?? []) ?? model.verdict.fix;
  const answer = useReviewDeploys(press);
  const answered = new Set(answer?.jobs.map(({ service }) => service));
  const untold = props.untold.filter((service) => !answered.has(service));
  const releaser = props.permission?.allowed === false ? PROCESS_STEP.releaser(false) : undefined;
  const pressed = press.kind === "running" || press.kind === "done";
  const outcome =
    pressed && props.outcome.kind === "offered" ? { kind: "releasing" as const } : props.outcome;
  // Its press is the roll back's own, in its words; a roll back that stopped is asked of its Mate.
  const presses: ReadonlyArray<ProcessPress> =
    model.primary !== undefined && !pressed
      ? [{ act: "release", label: model.primary.label, tip: model.consequence, look: "primary" }]
      : fix !== undefined && props.onFix !== undefined
        ? [{ act: "ask-to-fix", ...PROCESS_PRESS.askToFix(props.fixer ?? ""), look: "quiet" }]
        : [];
  const said =
    model.verdict.tone === "attention" || model.verdict.tone === "failed"
      ? { words: model.verdict.why, tone: "failed" as const }
      : undefined;
  return (
    <ReleaseSheet
      fixer={props.fixer}
      foot={
        <>
          <HqProblems problems={problems} />
          {said === undefined || releaser !== undefined ? null : <SheetLine {...said} />}
        </>
      }
      nowMs={props.now}
      onClose={props.onClose}
      onPress={(pressedOne) => {
        if (pressedOne.act === "release") props.onRollBack();
        if (pressedOne.act === "ask-to-fix" && fix !== undefined) props.onFix?.(fix.problem);
      }}
      outcome={outcome}
      presses={() => presses}
      reader={reader}
      released={pressed ? { by: reader.person, at: new Date(props.now).toISOString() } : undefined}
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
      why={props.outcome.kind === "failed" ? model.verdict.why : undefined}
      writing={model.primary?.enabled !== true || press.kind === "running"}
    >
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
