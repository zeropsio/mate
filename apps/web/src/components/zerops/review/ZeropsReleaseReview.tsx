import { productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import { problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { HqProblems } from "./HqProblems";
import { GitDeliveryStatus, gitWhereLine } from "../GitDeliveryStatus";
/**
 * A release's review, and a roll back's (R5, R6).
 *
 * What goes out — one row per change, its Mate's face and when it merged — and what happens in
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
  type GroupFlowAddress,
  outsideMoved,
  carriedMoved,
  changesCountWords,
  holdReleaseFacts,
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
  rollbackServices,
  shortCommit,
  stageRead,
  stageStandings,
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
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
import { StopGlyph } from "~/components/ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type {
  ProcessPress,
  ProcessReader,
  ReleaseStepFact,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { releaseStepFacts } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { ProcessBlock } from "../process/ProcessBlock";
import { ProjectMark, type ClusterFace } from "../SidebarProjectCluster";
import { DeployLogDetails } from "../ZeropsDeployLog";
import { useProjectMarkFaces } from "../useProjectMarkFaces";
import { Row } from "~/components/ui/row";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";

import { putLiveAddress } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useFixMates } from "~/zerops/fixMates";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import {
  NO_ANSWER_IN_TIME,
  releaseRequestOf,
  type HqAppDetailRead,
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
  ReleasePlanSkeleton,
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
  releaseProgressJobs,
  releaseSheetTitle,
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
import { useGroupName } from "./reviewReads";
import { useProductionAddresses } from "~/zerops/useProductionAddresses";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import {
  productionBefore,
  releaseChangeRows,
  releaseOfferRows,
  outsideCommitsWords,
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
  type ReviewReleaseRow,
} from "./ZeropsReviewSurface";
import { useReviewDeploys } from "../ZeropsDeployAnswer";
import {
  deployAnswerSaid,
  deployKeyTrouble,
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

type ReleaseTarget = Extract<ReviewTarget, { readonly kind: "release" | "rollback" }>;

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
  const name = useGroupName(target.groupId);
  const mark = useProjectMarkFaces(target.groupId);
  const kind = target.kind === "release" ? "release" : "rollback";
  if (flow === undefined && target.kind === "release") {
    return <ReleaseReadingView mark={mark} name={name} onClose={onClose} titleId={titleId} />;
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
}: {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
  readonly name: string | undefined;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly onOpenChange: (row: ReviewReleaseRow) => void;
}) {
  const verbs = useFlowVerbs();
  const work = useAppWork(flow.groupId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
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
  // When releases first become known, "See why" follows the same failure as the Next Release bar.
  // "Review a new release" returns to the offer.
  const [reopened, setReopened] = useState<string | null | undefined>(undefined);
  if (reopened === undefined && flow.releasesKnown)
    setReopened(
      flow.release.git !== undefined || releaseAnswer?.inFlight != null || made !== undefined
        ? null
        : (flow.releaseFailure?.tag ?? null),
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
  const productionAddresses = useProductionAddresses(productionProject);
  // Stage, where what goes out ran: its site beside its result in the head.
  const stageTarget = flow.environmentInputs.find((entry) => entry.id === mainStage?.id)?.target;
  const [stageSite] = useProductionAddresses(
    stageTarget?.kind === "zerops" ? stageTarget.projectId : undefined,
  );
  const mark = useProjectMarkFaces(flow.groupId);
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
        mark={mark}
        stageSite={stageSite}
        reader={{
          person: {
            id: viewer ?? "",
            name: (viewer === undefined ? undefined : nameOf(viewer)) ?? "You",
          },
          now: follows.ticking ? clockMs : now,
          clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
        }}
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
        /** When the tab that pressed saw it live; none for a tab that did not press. */
        readonly liveAt?: string | undefined;
      }
    | undefined;
  /** A service's deploy log, once its job has one. */
  readonly logOf?: ((service: string) => ReleaseStepLog | undefined) | undefined;
  /** How many changes the offer counts, known before they are listed. */
  readonly expected?: number | undefined;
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
  /** The project's mark before its name: its Mates' faces as the menu wears them. */
  readonly mark?: { readonly faces: ReadonlyArray<ClusterFace>; readonly more: number } | undefined;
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
  readonly onFix: (problem: FixProblem) => void;
  /** A change row pressed: its review, in place. */
  readonly onOpenChange?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly onClose: () => void;
}

const PRODUCTION = { words: "Production", production: true } as const;
/** How many changes stand before "Show N more". */
const ROWS_SHOWN = 6;

/**
 * The release before its project is read: every section's place held, the button waiting. Nothing
 * here is taken back when the reads land.
 */
export function ReleaseReadingView({
  name,
  mark,
  titleId,
  onClose,
}: {
  readonly name: string | undefined;
  readonly mark?: ReleaseReviewViewProps["mark"];
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const stateId = useId();
  return (
    <ZeropsReviewSurface
      consequence=""
      kind="release"
      kindLabel={name ?? ""}
      mark={
        mark === undefined ? undefined : (
          <ProjectMark faces={mark.faces} more={mark.more} name={name ?? ""} />
        )
      }
      marks={
        <Skeleton aria-hidden="true" className="my-2.25 h-2.5 w-40" shape="pill" surface="card" />
      }
      onClose={onClose}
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
      <ReviewSection title="What goes out">
        <ReleaseRowsSkeleton count={1} />
      </ReviewSection>
      <ReviewSection
        action={<PlanState id={stateId} state={READING_STARTED} />}
        title="What happens in production"
      >
        <ReleasePlanSkeleton steps={2} />
      </ReviewSection>
    </ZeropsReviewSurface>
  );
}

/** The changes' places while HQ has not listed them: as many rows as it counted, in their size. */
function ReleaseRowsSkeleton({ count }: { readonly count: number }) {
  return (
    <div aria-busy="true" className="-mx-3 grid">
      {Array.from({ length: Math.max(1, Math.min(count, ROWS_SHOWN)) }, (_, index) => (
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

/**
 * A release to a Zerops production, from its offer to live: the application's mark and name over
 * its version, its facts as marks (the changes it carries, Stage's result), what goes out, then
 * what happens in production as the process block draws the release's steps (`releaseStepFacts`).
 * A ready release is an offer: the reader's Release row stands on the neutral ground. A release
 * that stopped stands at its failed step, with Release again and the ask to the person's Mate.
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
  // Not read yet is no refusal: the sections hold their places and the press waits.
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
  const liveAt =
    props.started?.liveAt ??
    newestEnd(props.progress) ??
    (outcome.kind === "released" ? outcome.at : undefined);
  const facts = releaseStepFacts({
    jobs: releaseProgressJobs(props.progress),
    planned: releasePlanned(plan, services),
    live: outcome.kind === "released",
    host: open?.host,
    liveAt,
    nowMs: props.now,
  });
  // The section's own state, at its label: the wait for HQ's plan, or why it was not read.
  const stateId = useId();
  const vaultReading = offered && props.gate.allowed && props.values?.state === "reading";
  const planState: PlanStateSaid | undefined = !unread
    ? vaultReading
      ? READING_STARTED
      : undefined
    : props.servicePlanFailure !== undefined
      ? {
          kind: "failed",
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
            wait: props.gate.allowed ? (props.servicePlanWait ?? "started") : "started",
          };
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
  const { reader } = props;
  const presser =
    props.started?.by === undefined
      ? undefined
      : props.started.by === "you"
        ? reader.person
        : { id: props.started.by, name: props.started.by };
  const process = releaseProcessOf({
    tag,
    outcome,
    replaces: props.replaces,
    steps: facts,
    released:
      presser === undefined
        ? undefined
        : { by: presser, at: props.started?.at ?? new Date(props.now).toISOString() },
    mayRelease,
    fixer: { id: props.fixer ?? "", name: props.fixer ?? "", tint: "slate" },
    why:
      outcome.kind === "failed" || outcome.kind === "stalled" || outcome.kind === "superseded"
        ? model.verdict.why
        : undefined,
  });
  const stoppedAt = process.steps.find(
    (step): step is Extract<ReleaseStepFact, { readonly kind: "create" | "deploy" }> =>
      step.kind !== "live" && step.state === "failed",
  );
  // Stopped on production's deploy key: releasing again cannot help, renewing the key does.
  const keyStop = stoppedAt?.reason === undefined ? undefined : deployKeyTrouble(stoppedAt.reason);
  const renewal = props.keyRenewal?.run ?? NOT_RENEWING;
  const onRenew = props.keyRenewal?.onRenew;
  const fixProblem: FixProblem = fix?.problem ?? {
    what: `Production's release ${tag} failed${stoppedAt === undefined ? "" : ` at ${stoppedAt.service}`}.`,
    ...(stoppedAt?.reason === undefined ? {} : { error: stoppedAt.reason }),
    ask: "Find out why, fix it, and release again.",
  };
  const onPress = (pressed: ProcessPress) => {
    switch (pressed.act) {
      case "release":
        props.onRelease();
        return;
      case "release-again":
        props.onReviewNew?.();
        return;
      case "ask-to-fix":
        props.onFix(fixProblem);
        return;
      case "open-log":
        setLogShown((shown) =>
          shown === undefined && stoppedAt !== undefined ? stoppedAt.service : undefined,
        );
        return;
      case "open-site":
        if (open !== undefined) window.open(open.url, "_blank", "noreferrer");
        return;
      default:
        return;
    }
  };
  const log = logShown === undefined ? undefined : props.logOf?.(logShown);
  // Said under the steps where the press is held or refused: the block draws no reason of its own.
  const held = !offered
    ? undefined
    : refused !== undefined
      ? { words: inProductionWords(refused, props.environmentName), tone: "failed" as const }
      : blocked
        ? { words: inProductionWords(model.verdict.why, props.environmentName), tone: undefined }
        : lacking.length > 0
          ? { words: valuesHoldWords(lacking), tone: undefined }
          : undefined;
  // HQ's own note on what it asked for at the press, where it left one.
  const answer = useReviewDeploys(press);
  const answerNote = releaseNoteSaid({
    note: answer === undefined ? undefined : deployAnswerSaid(answer).note,
    stopped: releaseStopReason(props.progress),
    reasonGone: renewal.kind === "renewed",
    environmentName: props.environmentName,
  });
  const shown = allRows ? rows : rows.slice(0, ROWS_SHOWN);
  const onStage = rows.filter((row) => row.stage === "on-stage").length;
  const counted = props.changesPending === true ? props.expected : rows.length;
  const deployed = new Set(facts.flatMap((step) => (step.kind === "deploy" ? [step.service] : [])));
  // While it releases, a service it redeploys is deploying — its step says so — and what it ran
  // is no fact to be unable to tell.
  const untold =
    outcome.kind === "releasing"
      ? props.untold.filter((service) => !deployed.has(service))
      : props.untold;
  return (
    <ZeropsReviewSurface
      consequence=""
      kind="release"
      kindLabel={props.name ?? ""}
      mark={
        props.mark === undefined ? undefined : (
          <ProjectMark faces={props.mark.faces} more={props.mark.more} name={props.name ?? ""} />
        )
      }
      marks={
        <>
          {counted === undefined || counted === 0 ? null : (
            <Tooltip>
              <TooltipTrigger
                render={<span className="inline-flex items-center gap-1.5" tabIndex={0} />}
              >
                <StopGlyph label={RELEASE_SHEET_WORDS.carries(counted)} stop={3} tone="muted" />
                <Badge count>{counted}</Badge>
              </TooltipTrigger>
              <TooltipPopup>{RELEASE_SHEET_WORDS.carries(counted)}</TooltipPopup>
            </Tooltip>
          )}
          {!props.hasStage || rows.length === 0 ? null : (
            <span className="inline-flex items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger
                  render={<span className="inline-flex items-center gap-1.5" tabIndex={0} />}
                >
                  <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  {RELEASE_SHEET_WORDS.stage}
                  {onStage === rows.length ? (
                    <CircleCheckIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-status-ok"
                    />
                  ) : (
                    <span className="tabular-nums">
                      {onStage}/{rows.length}
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipPopup>{RELEASE_SHEET_WORDS.onStage(onStage, rows.length)}</TooltipPopup>
              </Tooltip>
              {props.stageSite === undefined ? null : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        aria-label={RELEASE_SHEET_WORDS.openStage}
                        render={<a href={props.stageSite.url} rel="noreferrer" target="_blank" />}
                        size="icon-sm"
                        variant="ghost-muted"
                      />
                    }
                  >
                    <ArrowUpRightIcon aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipPopup>{RELEASE_SHEET_WORDS.openStage}</TooltipPopup>
                </Tooltip>
              )}
            </span>
          )}
        </>
      }
      onClose={props.onClose}
      title={model.verdict.title}
      titleId={props.titleId}
      titleWords={
        <WordsOf words={wordsNaming(releaseSheetTitle(tag, outcome, model.verdict.title))} />
      }
      verdict={model.verdict}
      where={PRODUCTION}
    >
      <HqProblems problems={problems} />
      {rows.length === 0 &&
      props.outside === undefined &&
      props.changesPending !== true &&
      untold.length === 0 &&
      props.comparisonFailure === undefined ? null : (
        <ReviewSection title="What goes out">
          {props.comparisonFailure === undefined ? null : (
            <ZeropsReadFailure action="Compare again" {...props.comparisonFailure} />
          )}
          {props.changesPending === true ? (
            offered ? (
              <ReleaseRowsSkeleton count={props.expected ?? 1} />
            ) : null
          ) : rows.length === 0 ? null : (
            <ReviewReleaseRows
              appId={props.appId}
              onOpen={props.onOpenChange}
              rows={shown}
              titlesOnly
            />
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
          {lacking.length === 0 && values === undefined ? null : (
            <ReleaseValues
              values={{
                steps: values?.steps ?? NO_VALUES,
                onSave: offered ? values?.onSave : undefined,
                heldBy: valuesId,
              }}
            />
          )}
          <ProcessBlock onPress={onPress} process={process} reader={reader} />
          {held === undefined ? null : (
            <Text
              className="mt-2.5"
              render={<p />}
              variant={held.tone === "failed" ? "error" : "description"}
            >
              {held.words}
            </Text>
          )}
          {keyStop === undefined || onRenew === undefined ? null : (
            <div className="mt-2.5 flex items-center gap-2">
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
            <div className="mt-2.5">
              <DeployLogDetails
                key={log.target.jobId}
                projectId={log.projectId}
                service={logShown}
                target={log.target}
              />
            </div>
          )}
          {answerNote === undefined ? null : (
            <Text className="mt-1.5" render={<p />} variant="description">
              {answerNote}
            </Text>
          )}
        </ReviewSection>
      )}
      {checkedVersion?.error === undefined || props.version === undefined || nothing ? null : (
        // The version stands in the press's words; its field comes only when the one HQ
        // suggested cannot be released under.
        <ReviewSection title="Version">
          <ReleaseVersionField
            disabled={press.kind === "running"}
            error={checkedVersion.error}
            version={props.version}
          />
        </ReviewSection>
      )}
    </ZeropsReviewSurface>
  );
}

const NO_PROBLEMS: ReadonlyArray<HqProblem> = [];
const NO_VALUES: ReadonlyArray<ReleaseValueStep> = [];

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
  const { rows, press, tag } = props;
  const offered = props.outcome.kind === "offered";
  const version = offered || props.outcome.kind === "releasing" ? props.version : undefined;
  const checkedVersion =
    version === undefined || !offered
      ? undefined
      : releaseVersionField(version.value, version.tags);
  const [changing, setChanging] = useState(false);
  const inWords =
    props.replaces.kind === "first" && !changing && checkedVersion?.error === undefined;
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
  return (
    <ZeropsReviewSurface
      consequence={refused ?? model.consequence}
      consequenceTone={refused === undefined ? undefined : "failed"}
      dismiss="Cancel"
      fix={
        fix === undefined || props.fixer === undefined
          ? undefined
          : {
              label: `Ask ${props.fixer} to ${fix.verb}`,
              onPress: () => {
                props.onFix(fix.problem);
              },
            }
      }
      kind="release"
      kindLabel={props.name ?? ""}
      onClose={props.onClose}
      primary={
        model.primary === undefined ||
        (model.primary.label === "Replace token" && onReplaceToken === undefined)
          ? undefined
          : {
              ...model.primary,
              enabled: model.primary.enabled && checkedVersion?.error === undefined,
              busy: press.kind === "running",
              label:
                press.kind === "running"
                  ? productionStanding({ inFlight: tag }).text
                  : model.primary.label,
              text: `${model.primary.label} to production`,
              onPress:
                model.primary.label === "Replace token" && onReplaceToken !== undefined
                  ? onReplaceToken
                  : props.onRelease,
            }
      }
      title={`Release ${tag}`}
      titleId={props.titleId}
      titleWords={<WordsOf words={wordsNaming(`Release ${tag}`)} />}
      verdict={model.verdict}
      verdictInLine={!ready}
      whySaid={model.verdict.why.length > 0 && model.verdict.state !== "release-ready"}
      where={PRODUCTION}
    >
      <ReviewSection title="Where">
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
      {rows.length === 0 && props.outside === undefined ? null : (
        <ReviewSection title="What goes out">
          {rows.length === 0 ? null : (
            <ReviewReleaseRows appId={props.appId} onOpen={props.onOpenChange} rows={rows} />
          )}
          {props.outside === undefined ? null : (
            <OutsideCommitsList
              appId={props.appId}
              onOpen={props.onOpenChange}
              outside={props.outside}
            />
          )}
        </ReviewSection>
      )}
      {version === undefined ? null : inWords ? (
        <p
          className="flex items-center gap-1.5 text-caption leading-4.5 text-muted-foreground"
          data-zerops-surface="release-version"
        >
          Version
          <span className="font-mono text-foreground">
            {checkedVersion?.tag ?? `v${version.value}`}
          </span>
          {offered ? (
            <>
              <span aria-hidden="true">·</span>
              <InlineButton onClick={() => setChanging(true)}>Change</InlineButton>
            </>
          ) : null}
        </p>
      ) : (
        <ReviewSection title="Version">
          <ReleaseVersionField
            disabled={press.kind === "running" || !offered}
            error={checkedVersion?.error}
            version={version}
          />
        </ReviewSection>
      )}
    </ZeropsReviewSurface>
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
              label:
                press.kind === "running"
                  ? productionStanding({ inFlight: tag, rollsBackTo: tag }).text
                  : model.primary.label,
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
