import { workForRelease } from "@t3tools/client-runtime/zerops/work/mergedGate";
/**
 * A release sheet's web owner: its account reads, operations, held review state, and the models
 * handed to the release and rollback surfaces. The surfaces draw these answers and read no
 * account data themselves.
 *
 * @module zerops/useReleaseSheet
 */
import {
  appWorkRows,
  releaseRequestOf,
  type RollbackPlanRead,
  stageMarks,
  stageRead,
  stageStandings,
  workStageMark,
  type StageMark,
  type HqAppDetailRead,
  type OperationEnd,
  type OperationProgress,
  type StageStandings,
  UNREVIEWED_CANDIDATE,
  vaultAtom,
  type VaultScopeRef,
  type VaultView,
} from "@t3tools/client-runtime/data";
import {
  carriedMoved,
  type FlowRelease,
  deployedVersion,
  flowVerbKey,
  frontDoorOf,
  holdReleaseFacts,
  movedCommits,
  movedCount,
  outsideMoved,
  productionProjectOf,
  releaseFacts,
  releaseFollows,
  recordedLive,
  liveRelease,
  releaseOutcomeOf,
  releaseStarted,
  releaseStep,
  releaseVersionField,
  releaseVersionSuggestions,
  offersMoreThan,
  RELEASE_CHECKING,
  gitReleaseReviewed,
  type GitPreflightAnswer,
  reviewAge,
  rollbackFromHistories,
  rollbackOnItsWay,
  rollbackReads,
  rollbackServices,
  rollBackTarget,
  shortCommit,
  type CompareRead,
  type Moved,
  type ProductionRun,
  type ReleaseEntry,
  type ReleaseFacts,
  type ReleaseReplaces,
  type ReviewPress,
} from "@t3tools/client-runtime/zerops";
import {
  deployAnswerSaid,
  deployLogTarget,
  deployNoteSaid,
  hqRefusalWords,
  type AppDeployRollout,
  type HqJob,
} from "@t3tools/client-runtime/zerops/hq";
import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
import type {
  ProcessPerson,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { rolloutStepsOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { WorkTitleRow } from "@t3tools/client-runtime/zerops/work/workTitle";
import { boardCount } from "@t3tools/client-runtime/zerops/mateBar";
import { useNavigate } from "@tanstack/react-router";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import {
  nextReleaseLinksOf,
  productionSitesOf,
  releaseEffectPartsOf,
  type NextReleaseLinks,
} from "@t3tools/client-runtime/data/projections/work";
import {
  withEffectParts,
  type ChangeSites,
  type ReleaseEffectParts,
} from "@t3tools/client-runtime/zerops/changeSites";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import {
  useDeployAnswerFollowing,
  useHandedOverAnswer,
} from "~/zerops/activity/useDeployAnswerFollowing";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useOpenAddStage } from "~/zerops/placeSheet";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useFixMates } from "~/zerops/fixMates";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import { useReleaseWayOut } from "~/zerops/useReleaseWayOut";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAppWork } from "~/zerops/useAppWork";
import { useDeployKeyRenewal } from "~/zerops/useEnvironmentOperation";
import { useNowMs, useSecondsNowMs } from "~/zerops/useNowMs";
import { useProjectVault } from "~/zerops/useProjectVault";
import { restartReadersAtHq, untoldWords, type VaultSaved } from "~/zerops/vaultRestartsAtHq";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useProjectName, useProjectOffers, useProjectRelease } from "~/zerops/projectDoor";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import { useHqNavigation } from "~/zerops/useHqOffers";
import { hqOffer } from "@t3tools/shared/hqOffers";
import {
  useAppsEnvironments,
  useEveryAppId,
  useMateNames,
  useProjectFlows,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useReleaseComparisons, type ComparedCommits } from "~/zerops/useReleaseComparisons";
import {
  useReleasePlanWait,
  useReleaseServicePlan,
  type ReleasePlanWait,
} from "~/zerops/useReleaseServicePlan";
import { useRollbackPlan } from "~/zerops/useRollbackPlan";
import { useHqPersonNames, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsReviewMates, type ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";

import {
  pressedEffects,
  releasePlanFailure,
  releasePressState,
  type ReleaseSheetTags,
  releaseSeatOf,
  valuesLacking,
  vaultUnreadLine,
  type ReleaseProgress,
  type ReleaseSeatView,
  type ReleaseValueStep,
  type ReleaseValueWrite,
  type ReleaseSheetServicePlan,
  type StageTrouble,
  valueStepsOf,
  givenMeanwhile,
  valueWriteOf,
  type ValueWriteHeld,
  rollbackEffectsSaid,
  rollbackLeaves,
  rollbackPlanAsked,
  rollbackRefusal,
} from "./releaseSheet.logic";
import { failureWords } from "@t3tools/shared/failureWords";

export type ReleaseSheetChangeRow = {
  readonly key: string;
  /** The change's Work title, or the commit's subject without GitHub's squash `(#n)`. */
  readonly title: string;
  /** The change it landed as, whose review the row opens; none for a commit nobody reviewed. */
  readonly change: { readonly number: number } | undefined;
  /** A commit nobody reviewed: its own page in the Git browser is what the row opens. */
  readonly commit?:
    | {
        readonly repository: string;
        readonly sha: string;
        /** Who wrote it, as git says: a person, a tool, HQ's operator; empty where git names none. */
        readonly author: string;
      }
    | undefined;
  readonly mateProjectId: string | undefined;
  readonly mergedAt: string | undefined;
  /** Where it stands on the Stage. */
  readonly stage: StageMark;
  /** The reader's own change (HQ's Work row `mine`); absent where the row is not from Work. */
  readonly mine?: boolean;
};

type ReviewReleaseRow = ReleaseSheetChangeRow & {
  readonly face?: {
    readonly tint: ZeropsReviewMate["tint"];
    readonly shape?: ZeropsReviewMate["shape"] | undefined;
  };
  readonly mate?: string;
  readonly sub: string;
};

type ReleasePlanValues = {
  readonly steps: ReadonlyArray<ReleaseValueStep>;
  readonly onSave: ((id: string, value: string, hidden: boolean) => void) | undefined;
};

type ReleaseVaultGap = ReleaseSheetServicePlan["vault"]["gaps"][number];

/** An offer as the reader sent it: its list, what it says beside it, and HQ's plan of it. */
interface SentOffer {
  readonly plan: ReleaseSheetServicePlan | undefined;
  readonly rows: ReadonlyArray<ReleaseSheetChangeRow> | undefined;
  readonly outside: OutsideCommits | undefined;
  readonly halves: string | null | undefined;
}

/** Rows for HQ's current offer, before the release has a recorded history: one per change. */
export function releaseOfferRows(
  work: Pick<ReturnType<typeof useAppWork>, "answer" | "rows">,
  flow: Parameters<typeof workStageMark>[1],
): ReadonlyArray<ReleaseSheetChangeRow> | undefined {
  const carries = work.answer?.release.carries;
  if (carries == null) return undefined;
  const listed = new Set<string>();
  return appWorkRows(work, carries).flatMap((row) => {
    const entry = row.change === null ? row.key : changeTitleKey(row.change);
    if (listed.has(entry)) return [];
    listed.add(entry);
    return [
      {
        key: row.key,
        title: row.title,
        change: row.change === null ? undefined : { number: row.change },
        mateProjectId: row.mate ?? undefined,
        mergedAt: row.updatedAt,
        stage: workStageMark(row, flow),
        mine: row.mine,
      },
    ];
  });
}

/**
 * HQ's current offer as a release lists it, each row with its Mate's face: what the first release
 * carries, before Production exists to record a release (the card and the first release's sheet).
 */
export function useOfferReviewRows(
  groupId: string,
  flow: Parameters<typeof workStageMark>[1],
): ReadonlyArray<ReviewReleaseRow> | undefined {
  const work = useAppWork(groupId);
  const mates = useZeropsReviewMates(groupId);
  const mateNames = useMateNames();
  const now = useNowMs();
  return useMemo(() => {
    const rows = releaseOfferRows(work, flow);
    return rows === undefined
      ? undefined
      : reviewRowsOf(rows, { mates, mateNames, now, ages: false });
  }, [flow, mateNames, mates, now, work]);
}

/**
 * What a release's sheet lists. One the reader sent keeps the rows it was sent with. Any other HQ
 * recorded lists HQ's record of it, its changes by the titles it recorded, and nothing joined from
 * current Work: the release it shows is not the offer. Else HQ's current offer (`releaseOfferRows`).
 */
export function releaseSheetRows(input: {
  readonly tag: string;
  readonly releases: ReadonlyArray<Pick<FlowRelease, "tag" | "history">>;
  readonly known: Parameters<typeof carriedMoved>[0]["known"] | undefined;
  readonly repositories: ReadonlyMap<string, string> | undefined;
  readonly submitted: ReadonlyArray<ReleaseSheetChangeRow> | undefined;
  readonly offer: ReadonlyArray<ReleaseSheetChangeRow> | undefined;
}): ReadonlyArray<ReleaseSheetChangeRow> | undefined {
  const recorded = input.releases.find((entry) => entry.tag === input.tag);
  if (input.submitted !== undefined) return input.submitted;
  if (recorded === undefined) return input.offer;
  if (recorded.history === undefined) return undefined;
  return releaseChangeRows({
    moved: carriedMoved({
      changes: recorded.history.changes,
      known: input.known ?? [],
      repositories: input.repositories,
    }),
    marks: NO_MARKS,
  });
}

/** The key a change's Work title is kept under: its number alone names it in its application. */
export const changeTitleKey = (number: number) => `#${String(number)}`;

/** Rows for the commits HQ compared, joining reviewed commits into their one change. */
export function releaseChangeRows(input: {
  readonly moved: ReadonlyArray<Moved>;
  readonly marks: ReadonlyMap<string, StageMark>;
  readonly titles?: ReadonlyMap<string, string> | undefined;
}): ReadonlyArray<ReleaseSheetChangeRow> {
  const rows = new Map<string, ReleaseSheetChangeRow>();
  const seen = new Set<string>();
  for (const { repository, commits } of input.moved) {
    for (const commit of commits) {
      const key = commit.sha.toLowerCase();
      const { change } = commit;
      const entry = change === null ? key : changeTitleKey(change.number);
      if (seen.has(key) || rows.has(entry)) continue;
      seen.add(key);
      rows.set(entry, {
        key,
        title:
          change === null
            ? changeTitle(commit.subject)
            : (input.titles?.get(entry) ?? change.title),
        change: change === null ? undefined : { number: change.number },
        ...(change === null
          ? { commit: { repository, sha: commit.sha, author: commit.authorName } }
          : {}),
        mateProjectId: change?.mateProjectId,
        mergedAt: change === null ? undefined : commit.at,
        stage: input.marks.get(key) ?? "none",
      });
    }
  }
  return [...rows.values()];
}

/** The Work titles on the changes' own records, by `changeTitleKey` (`releaseChangeRows`). */
export function changeTitles(
  records:
    | ReadonlyArray<{
        readonly number: number;
        readonly work?: WorkTitleRow | undefined;
      }>
    | undefined,
): ReadonlyMap<string, string> {
  const titles = new Map<string, string>();
  for (const change of records ?? [])
    if (change.work !== undefined && change.work.state !== "unknown")
      titles.set(changeTitleKey(change.number), change.work.title);
  return titles;
}

/** What production ran as the release was offered. */
export function productionBefore(input: {
  readonly replaces: ReleaseReplaces;
  readonly releases: ReadonlyArray<{
    readonly tag: string;
    readonly taggedAt: string;
    readonly entries: ReadonlyArray<{ readonly service: string }>;
  }>;
  readonly services: ReadonlyArray<{
    readonly hostname: string;
    readonly appVersionName?: string | undefined;
  }>;
  readonly releasing: boolean;
}) {
  const replaced = input.replaces.kind === "release" ? input.replaces.tag : undefined;
  const released = new Set(
    input.releases.flatMap((release) => release.entries.map((entry) => entry.service)),
  );
  return {
    at: input.releases.find((release) => release.tag === replaced)?.taggedAt,
    parts: input.services
      .filter((service) => released.has(service.hostname))
      .map((service) => ({
        hostname: service.hostname,
        version:
          deployedVersion(service.appVersionName).label ?? (input.releasing ? replaced : undefined),
      })),
  };
}

type VaultWriteOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string | null;
      readonly message: string | null;
      /** Zerops may hold it all the same: nothing said it did not take it. */
      readonly unsure?: true;
    };

/** How a vault write or restart ended: taken, refused, or still on its way. */
export function vaultOutcome(
  end: OperationProgress | NonNullable<OperationEnd>,
): VaultWriteOutcome | null {
  const refused = (
    message: string,
    code: string | null = null,
  ): Extract<VaultWriteOutcome, { readonly ok: false }> => ({
    ok: false,
    code,
    message,
  });
  switch (end.stage) {
    case "unknown":
    case "submitting":
    case "accepted":
    case "reflected":
      return null;
    case "uncertain":
      return end.next === "asking-owner"
        ? null
        : {
            ...refused("Zerops did not answer whether it took it. Look again before trying again."),
            unsure: true,
          };
    case "refused":
      return refused(end.reason, end.code ?? null);
    case "unsent":
      return refused(end.reason ?? "Zerops did not take it. Try again.");
    case "done":
      return end.outcome === "succeeded"
        ? { ok: true }
        : refused(end.reason ?? "Zerops did not finish it.");
    case "unobserved":
    case "unresolved": {
      const reason = "reason" in end ? end.reason : undefined;
      return { ...refused(reason ?? "Zerops did not say how it ended."), unsure: true };
    }
  }
}

function alreadyGiven(key: string, value: string): ReleaseValueWrite {
  return value === "" ? { kind: "saved" } : { kind: "given", words: givenMeanwhile(key) };
}

export async function releaseValueRefused(
  gap: ValueWriteHeld["gap"],
  write: Exclude<ReturnType<typeof valueWriteOf>, { kind: "stands" }>,
  refusal: Extract<VaultWriteOutcome, { ok: false }>,
  refresh: (family: "projectVariables" | "serviceVariable") => Promise<VaultView | null>,
): Promise<ReleaseValueWrite> {
  const shared = gap.scope === "shared";
  if (
    write.kind === "add" &&
    refusal.code === (shared ? "projectEnvDuplicateKey" : "userDataDuplicateKey")
  ) {
    const view = await refresh(shared ? "projectVariables" : "serviceVariable");
    if (view !== null) {
      const now = valueWriteOf(view, gap, write.value, write.sensitive);
      if (now.kind === "stands" && now.given) return alreadyGiven(gap.key, write.value);
    }
  }
  return { kind: "failed", words: refusal.message ?? "Zerops did not take it" };
}

function answeredDeploys(press: ReviewPress) {
  if (press.kind !== "done" || press.deploys === undefined) return undefined;
  const { jobs, note, planned } = press.deploys;
  return jobs.length > 0 || deployNoteSaid(note) !== undefined || planned === false
    ? press.deploys
    : undefined;
}

/**
 * HQ answers a confirmed press by its tag alone. Its deploys are read by that event, and HQ's note by
 * the id the environment gives the release; each tag has an answer of its own.
 */
function useAnswerByEvent(rollout: AppDeployRollout | undefined) {
  const environments = useAppsEnvironments(useEveryAppId());
  const ref = rollout?.ref;
  const [known, setKnown] = useState<{ readonly ref: string; readonly id: string }>();
  const standing =
    rollout === undefined
      ? undefined
      : environments[rollout.appId]?.environments?.find(({ release }) => release?.tag === ref)
          ?.release?.id;
  // The environment names its newest release alone, and this press stays its own release.
  const id = standing ?? (known?.ref === ref ? known?.id : undefined);
  if (ref !== undefined && id != null && (known?.ref !== ref || known.id !== id))
    setKnown({ ref, id });
  return useMemo(
    () =>
      ref === undefined
        ? undefined
        : { jobs: [], note: null, planned: false, ...(id == null ? {} : { rollout: id }) },
    [ref, id],
  );
}

function useReviewDeploys(press: ReviewPress) {
  const rollout = press.kind === "done" ? press.rollout : undefined;
  const byTag = press.kind === "done" && press.deploys === undefined;
  const byEvent = useAnswerByEvent(byTag ? rollout : undefined);
  const followed = useHandedOverAnswer(byEvent ?? answeredDeploys(press), rollout);
  return byEvent !== undefined && followed?.planned === false ? undefined : followed;
}

/**
 * HQ's answer to the press as the sheet says it: the answer, its note, and the services it
 * answered for.
 */
export function useReleaseDeployAnswer(press: ReviewPress) {
  const answer = useReviewDeploys(press);
  return {
    answer,
    note: answer === undefined ? undefined : deployAnswerSaid(answer).note,
    services: new Set(answer?.jobs.map(({ service }) => service)),
  };
}

/** Who reads a release's sheet: the viewer, by the names their organisation knows, in their clock. */
export function useReleaseSheetReader() {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId === null ? undefined : orgId);
  const people = useHqPersonNames(orgId === null ? undefined : orgId);
  // One face source: the person's name and the platform's picture of them, as every surface draws them.
  const personOf = (userId: string): ProcessPerson | undefined => {
    const name = nameOf(userId);
    return name === undefined ? undefined : { id: userId, name, picture: people.picture(userId) };
  };
  const readerAt = (now: number): ProcessReader => ({
    person: {
      id: viewer ?? "",
      name: (viewer === undefined ? undefined : nameOf(viewer)) ?? "You",
      picture: viewer === undefined ? undefined : people.picture(viewer),
    },
    now,
    clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
  });
  return { viewer, nameOf, personOf, readerAt };
}

/** A release the review lists from what HQ recorded; one with no record is compared instead. */
const COMPARED = { compare: true } as const;
/** What production runs and builds from, read from the store; nothing is compared. */
const PLANNED = { plan: true } as const;

/** The application detail and project flow a release or rollback sheet reads. */
export function useReleaseSheetRead(groupId: string) {
  // What a release lists is its application's detail: held while it is drawn.
  const detail = useHqAppDetail(groupId);
  const { flows } = useProjectFlows(
    useMemo(() => [groupId], [groupId]),
    PLANNED,
  );
  return { detail, flow: flows.get(groupId) };
}

/**
 * The project a release's or a roll back's sheet is of, in every state of it: its name over the
 * title, a press to its page, and at its foot the Board with the tasks nobody has taken. Each press
 * closes the sheet as it goes.
 */
export interface ReleaseSheetProject {
  /** `undefined` until HQ said it. */
  readonly name: string | undefined;
  /** The tasks nobody has taken (`boardCount`); `null` until they are read. */
  readonly board: number | null;
  readonly onProject: () => void;
  readonly onBoard: () => void;
  /**
   * Where who releases is chosen, the project's Access: only for a reader HQ lets change it (an
   * Owner or Admin, its structure verb); `undefined` for everyone else, who can't go there.
   */
  readonly onAccess: (() => void) | undefined;
}

/**
 * Access, where who releases is chosen, for the reader HQ's structure verb lets set it (an Owner or
 * Admin); a member, and a reader whose role is not read yet, get none: their line is whole without it.
 */
function accessFor(
  structure: ReturnType<typeof hqOffer>,
  toAccess: () => void,
): (() => void) | undefined {
  switch (structure.kind) {
    case "allowed":
      return toAccess;
    case "refused":
    case "unknown":
      return undefined;
  }
}

export function useReleaseSheetProject(groupId: string, onClose: () => void): ReleaseSheetProject {
  const navigate = useNavigate();
  const tasks = useAppTaskSource("hqAppTasks", groupId).read.setting;
  const app = useHqNavigation()?.structure?.apps.find((candidate) => candidate.id === groupId);
  const toAccess = () => {
    onClose();
    void navigate({
      to: "/group/$groupId/settings",
      params: { groupId },
      search: { tab: "access" },
    });
  };
  return {
    name: useProjectName(groupId),
    board: boardCount(tasks.state === "known" ? tasks.held : null),
    onAccess: accessFor(hqOffer(app?.can, "structure"), toAccess),
    onProject: () => {
      onClose();
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    onBoard: () => {
      onClose();
      void navigate({ to: "/group/$groupId/board", params: { groupId } });
    },
  };
}

export type ReleaseSheetDataProps = {
  readonly detail: HqAppDetailRead;
  readonly flow: ZeropsProjectFlow;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly onOpenChange: (row: ReviewReleaseRow) => void;
  /** A release HQ made, which its sheet is opened on (Live's door); none for the next one. */
  readonly tag?: string | undefined;
  /** The release the reader sent from here, from the press on; none once HQ refused it. */
  readonly onMade?: ((tag: string | undefined) => void) | undefined;
};

export type RollbackSheetDataProps = ReleaseSheetDataProps & {
  readonly tag: string;
};

export type ReleaseSheetValues =
  | { readonly state: "reading" }
  | ({ readonly state: "known" } & ReleasePlanValues)
  /** HQ could not tell what production lacks: said, and nobody is asked. */
  | { readonly state: "unread"; readonly words: string }
  | undefined;

export type ReleaseSheetPlanWait = ReleasePlanWait;

/** Where the release's code goes in git, as the project's flow says it. */
export type ReleaseSheetGit = ZeropsProjectFlow["release"]["git"];

export type RollbackList =
  | {
      readonly state: "known";
      readonly rows: ReadonlyArray<ReviewReleaseRow>;
      readonly count: number;
      readonly atLeast: boolean;
    }
  | { readonly state: "reading" }
  | { readonly state: "unrecorded"; readonly compare?: (() => void) | undefined }
  | {
      readonly state: "failed";
      readonly reason: string;
      readonly again?: (() => void) | undefined;
    };

/** Each row with its Mate's face, and under its title whose Mate it is and when it merged. */
export function reviewRowsOf(
  rows: ReadonlyArray<ReleaseSheetChangeRow>,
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

export function useReleaseSheetData({
  detail,
  flow,
  titleId,
  onClose,
  onOpenChange,
  tag: opened,
  onMade,
}: ReleaseSheetDataProps) {
  const verbs = useFlowVerbs();
  const work = useAppWork(flow.groupId);
  const { offered, halves } = useProjectRelease(flow.groupId);
  const { viewer, personOf, readerAt } = useReleaseSheetReader();
  const suggestion = flow.release.suggestion;
  const releaseAnswer = workForRelease(
    work.answer?.release,
    suggestion,
    flow.release.summaryRead === "pending",
  );
  const candidate = releaseAnswer?.candidate ?? undefined;
  const currentRows = useMemo(
    () => (releaseAnswer === undefined ? undefined : releaseOfferRows(work, flow)),
    [flow, work, releaseAnswer],
  );
  // What the reader sent, as the sheet showed it: HQ's reads are of the next offer from then on.
  const [sent, setSent] = useState<SentOffer>();

  const mateNames = useMateNames();
  const mates = useZeropsReviewMates(flow.groupId);
  const askMateToFix = useAskMateToFix();
  const now = useNowMs();
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  // When this review's press went: its first step's time until HQ lists the release it made.
  const [pressedAt, setPressedAt] = useState<string>();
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
  // Opened on a release HQ made (its own door: Live, a failed release's See why), it follows that
  // release. Opened with no tag, it is the review of what goes out now, whatever failed before.
  // "Review a new release" returns to the offer.
  const [reopened, setReopened] = useState<string | null>(opened ?? null);
  const stoppedBefore = reopened === null ? undefined : reopened;
  const follows = releaseFollows({
    made: made ?? stoppedBefore,
    held: held ?? (stoppedBefore === undefined ? undefined : { tag: stoppedBefore }),
    press,
    inFlight: flow.release.inFlight,
    suggestion: chosen.tag ?? suggestion,
    releases: flow.releases,
  });
  const clockMs = useSecondsNowMs(follows.ticking);

  const [mainStage] = flow.ladder.mainStages;
  const production = flow.environmentInputs.find((entry) => entry.tier === "production");
  // Production's Zerops project, where it is one: a Git destination has no addresses here.
  const productionProject =
    production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const productionFrontDoor = frontDoorOf(usePlaceAddresses(productionProject).addresses);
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
    read: (tag) =>
      releaseFacts({
        tag,
        releases: flow.releases,
        contents: NO_MOVED,
        comparison: flow.release.comparison,
        productionServices: production?.services.map((entry) => entry.hostname) ?? [],
      }),
  });
  if (keep !== held) setHeld(keep);
  const pressTags = useReleaseSheetTags(
    flow,
    facts.tag,
    flow.release.permission?.allowed !== false,
  );
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const registry = useContext(RegistryContext);
  const operations = useAccountOperationsOptional();
  useEffect(() => {
    if (receipt === undefined || operations === null) return;
    let following = true;
    void operations.untilApplied(receipt.requestId).then((application) => {
      if (!following) return;
      setPress(application === "applied" ? receipt.press : { kind: "idle" });
      setReceipt(undefined);
    });
    return () => {
      following = false;
    };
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
  const sheetRows = releaseSheetRows({
    tag: facts.tag,
    releases: flow.releases,
    known: detail.changes,
    repositories: flow.release.repositories,
    submitted: sent?.rows,
    offer: currentRows,
  });
  const contentsKnown = sheetRows !== undefined;
  const rows = reviewRowsOf(sheetRows ?? [], {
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
  const nextOutside = useOutsideCommits({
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
  // asks HQ to check it, for the version it names, on opening and whenever what goes out or that
  // version changes, until it is pressed, and again once HQ refuses the press: what goes out may
  // have moved since it was checked. Its answer for that version says which workflows its tag may
  // start on GitHub; one for another version is no answer yet.
  const preflight = useGitTargetOperations(flow.groupId).actions?.preflight;
  const preflightRef = useRef(preflight);
  preflightRef.current = preflight;
  const [check, setCheck] = useState<{
    readonly of: string;
    readonly answer: GitPreflightAnswer;
  }>();
  const checkedTag = chosen.error === undefined ? (chosen.tag ?? suggestion) : undefined;
  const checked =
    flow.release.git === undefined || checkedTag === undefined
      ? undefined
      : `${checkedTag} ${flow.release.entries.map(({ service, commit }) => `${service}@${commit}`).join(" ")}`;
  // A press is on its way between them, so a refused one checks anew.
  const checking = press.kind === "idle" || press.kind === "refused" ? checked : undefined;
  const canCheck = preflight !== undefined;
  useEffect(() => {
    if (checking === undefined || checkedTag === undefined || !canCheck) return;
    preflightRef.current?.({ tag: checkedTag }).then(
      (reviews) => setCheck({ of: checking, answer: { tag: checkedTag, reviews } }),
      (error: unknown) =>
        setCheck({
          of: checking,
          answer: { tag: checkedTag, failed: failureWords(error, String(error)) },
        }),
    );
  }, [canCheck, checking, checkedTag]);
  // The offer as this review checked it: its gate, its request and its words read this one.
  const checkedRelease = {
    ...flow.release,
    git:
      flow.release.git &&
      gitReleaseReviewed(flow.release.git, {
        tag: checkedTag,
        entries: flow.release.entries,
        repos: flow.repos,
        answer: check !== undefined && check.of === checked ? check.answer : undefined,
      }),
  };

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
  // HQ reads no plan for someone it does not offer the release: that is a refusal, never a wait.
  const planWaiting =
    reviewing &&
    plan.required &&
    plan.view.kind !== "ready" &&
    releasePlanFailure(plan.view, false) === undefined;
  // The wait is the review's to end: nothing is asked for a version it cannot review under.
  const planWait = useReleasePlanWait(planWaiting && plan.asked, plan.waitKey);
  const planPending = planWaiting && planWait !== "expired";
  const planFailure =
    reviewing && plan.required
      ? releasePlanFailure(plan.view, planWaiting && planWait === "expired")
      : undefined;
  const shownPlan = reviewing ? reviewedPlan : sent?.plan;
  const reviewedRequest = releaseRequestOf(
    checkedRelease,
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
      ? {
          allowed: false as const,
          // Its candidate's review still on its way is no refusal: the card reads it.
          reason:
            planPending && reviewedRequest.refused === UNREVIEWED_CANDIDATE
              ? RELEASE_CHECKING
              : reviewedRequest.refused,
          ...(planPending && reviewedRequest.refused === UNREVIEWED_CANDIDATE
            ? { waitingOn: plan.waitingOn ?? "the review of the release" }
            : {}),
        }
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
  const vault = useProjectVault(gaps.length > 0 ? (productionProjectId ?? null) : null, false);
  const saveValue = async (id: string, value: string, hidden: boolean) => {
    const gap = gaps.find((each) => each.id === id) ?? valueWrites.get(id)?.gap;
    if (gap === undefined || operations === null || orgId === null) return;
    if (productionProjectId === undefined || valueWrites.get(id)?.write.kind === "saving") return;
    const held = (write: ReleaseValueWrite) =>
      setValueWrites((before) => new Map(before).set(id, { gap, write }));
    held({ kind: "saving" });
    const project = { orgId, projectId: productionProjectId };
    const scope: VaultScopeRef =
      gap.scope === "shared" ? { kind: "shared" } : { kind: "service", serviceId: gap.scope };
    const run = async (intent: Parameters<typeof operations.submit>[0] & { orgId: string }) => {
      const { requestId, progress } = await operations.submit(intent);
      return (
        vaultOutcome(progress) ??
        vaultOutcome(await operations.untilEnd(requestId, intent.orgId)) ?? { ok: true as const }
      );
    };
    const vaultWrite = valueWriteOf(vault, gap, value, hidden);
    // It has a value by now: added, unless the person typed another.
    if (vaultWrite.kind === "stands" && vaultWrite.given) {
      if (value !== "") plan.vaultChanged();
      return held(alreadyGiven(gap.key, value));
    }
    const write = async (): Promise<VaultSaved> => {
      if (vaultWrite.kind === "stands") return "written";
      plan.vaultChanged();
      const ended = await run({ kind: "vault-write", ...project, scope, write: vaultWrite });
      if (ended.ok) return "written";
      held(
        await releaseValueRefused(gap, vaultWrite, ended, async (family) => {
          const demand = { family, ownerId: productionProjectId };
          account?.revalidate(demand);
          return (await account?.readDetail(demand))
            ? registry.get(vaultAtom(productionProjectId))
            : null;
        }),
      );
      return ended.unsure === true ? "unsure" : "refused";
    };
    try {
      if (value !== "") {
        if ((await write()) === "written") held({ kind: "saved" });
        return;
      }
      const ended: { write?: VaultSaved } = {};
      // HQ hears that it stays empty, so neither this release nor a later one asks for it. The
      // release waits until it has.
      const told = await restartReadersAtHq(
        run,
        operations,
        project,
        null,
        { scope, keys: [gap.key], leftEmpty: true },
        vaultWrite.kind === "stands" ? null : async () => (ended.write = await write()),
        () => undefined,
      );
      plan.vaultChanged();
      if (told?.untold != null) held({ kind: "failed", words: untoldWords(told.untold) });
      else if (vaultWrite.kind === "stands" || ended.write === "written")
        held({ kind: "saved", empty: true });
    } catch (cause) {
      held({
        kind: "failed",
        words: failureWords(cause, "Zerops did not take it"),
      });
    }
  };
  // A value written here stays said as added once production's vault holds it.
  const valueSteps = useMemo(() => valueStepsOf(gaps, valueWrites), [gaps, valueWrites]);
  const unread =
    valuesAsked && reviewedPlan?.vault.state === "unknown"
      ? vaultUnreadLine(reviewedPlan.vault.why)
      : undefined;
  const values: ReleaseSheetValues =
    unread !== undefined
      ? { state: "unread", words: unread }
      : valueSteps.length === 0
        ? undefined
        : {
            state: "known",
            steps: valueSteps,
            // Until the vault is read, a value it holds empty would be added twice.
            onSave:
              valuesAsked && vault.status !== "unread"
                ? (id, value, hidden) => {
                    void saveValue(id, value, hidden);
                  }
                : undefined,
          };

  // Whether it may release now: the one answer its slide is drawn by and `release` acts on. What
  // goes out still read (the candidate's review, HQ's plan, the vault) is a wait, never a refusal.
  // What the release still waits on, said on the sheet and kept in the tab's diagnostics, so a
  // wait that never ends names its input.
  const waitingOn =
    outcome.kind !== "offered"
      ? undefined
      : !releaseGate.allowed
        ? releaseGate.reason === RELEASE_CHECKING
          ? releaseGate.waitingOn
          : undefined
        : planPending || (plan.required && reviewedPlan === undefined && planFailure === undefined)
          ? plan.waitingOn
          : undefined;
  useEffect(() => {
    if (waitingOn !== undefined)
      mateDiagnostics.record({ kind: "release-waiting", groupId: flow.groupId, waitingOn });
  }, [flow.groupId, waitingOn]);
  const releasePress = releasePressState({
    running: press.kind === "running",
    reading:
      outcome.kind === "offered" &&
      ((!releaseGate.allowed && releaseGate.reason === RELEASE_CHECKING) ||
        (releaseGate.allowed &&
          (planPending ||
            (plan.required && reviewedPlan === undefined && planFailure === undefined)))),
    gate: releaseGate,
    versionError: chosen.error,
    lacking: values?.state === "known" ? valuesLacking(values.steps) : NO_VALUE_STEPS,
  });
  // A second press while one is on its way is never sent, nor replaces the running one's state.
  const releasing = useRef(false);
  const release = async () => {
    if (releasing.current || releasePress.kind !== "ready") return;
    releasing.current = true;
    try {
      await releaseNow();
    } finally {
      releasing.current = false;
    }
  };
  const [askedWhy, setAskedWhy] = useState(false);
  const [changed, setChanged] = useState<string>();
  if (askedWhy && releasePress.kind !== "held") setAskedWhy(false);
  const onRelease = () => {
    if (releasePress.kind === "held") setAskedWhy(true);
    else void release();
  };

  const releaseNow = async () => {
    // A version with no tag is its error (`releaseVersionField`): never ready.
    const { tag } = chosen;
    if (tag === undefined) return;
    // Capture the offer in the press. HQ's stream may change it before React draws "running".
    setSent({ plan: reviewedPlan, rows: currentRows, outside: nextOutside, halves });
    setHeld({ ...facts, tag });
    setMade(tag);
    onMade?.(tag);
    setPressedAt(new Date().toISOString());
    setPress({ kind: "running" });
    setChanged(undefined);
    const answer = await verbs.release(
      { ...flow, release: checkedRelease },
      tag,
      reviewedPlan,
      candidate,
      plan.request,
    );
    if (answer.ok) {
      setReceipt({
        requestId: answer.requestId,
        press: { kind: "done", deploys: answer.deploys, rollout: answer.rollout },
      });
    } else {
      setSent(undefined);
      const reread = plan.refused(answer.code);
      setChanged(reread ? answer.reason : undefined);
      if (reread) {
        setHeld(undefined);
        setPressedAt(undefined);
      }
      setPress(
        reread
          ? { kind: "idle" }
          : {
              kind: "refused",
              reason:
                answer.code === "release_running" && flow.release.git !== undefined
                  ? hqRefusalWords({ code: "conflict", reason: answer.code, gitRelease: true })
                  : answer.reason,
              problems: answer.problems,
              code: answer.code,
            },
      );
    }
    // The tag it made is the one the review follows from here.
    const taken = answer.ok ? (answer.tag ?? tag) : undefined;
    setMade(taken);
    onMade?.(taken);
  };

  const wayOut = useReleaseWayOut(flow, follows.tag);
  // What HQ does in production for the followed release, as its jobs there stand: the steps'
  // marks, clocks and words (`releaseSheetSteps`). The jobs are those HQ names for the release
  // (`ReleaseRollout.jobs`), a Run again it reads in place of a failed one included.
  const jobs = useMemo(
    () =>
      production === undefined || production.release?.tag !== follows.tag
        ? NO_JOBS
        : (production.releaseJobs ?? []).flatMap((job) =>
            job.kind === "deploy" && job.service !== null ? [{ service: job.service, job }] : [],
          ),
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
                    verifiedVersionId: job.verifiedVersionId,
                    reason: job.says?.line || job.reason,
                    processId: job.processId,
                    appVersionId: job.appVersionId,
                    job: job.job ?? undefined,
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
          verifiedVersionId: job.verifiedVersionId ?? null,
          reason: job.says?.line || job.reason?.trim() || undefined,
          ...(job.deployKey === undefined ? {} : { deployKey: job.deployKey }),
          at: job.at,
          endedAt: job.endedAt,
          processId: job.processId,
          appVersionId: job.appVersionId,
          job: job.id,
          ...(job.zerops === undefined ? {} : { zerops: job.zerops }),
          serviceId: production?.services.find((each) => each.hostname === service)?.serviceId,
        })),
        ...answered
          .filter((job) => !jobs.some((streamed) => streamed.service === job.service))
          .map((job) => ({
            service: job.service,
            state: job.state,
            verifiedVersionId: job.verifiedVersionId ?? null,
            reason: job.reason?.trim() || undefined,
            at: undefined,
            endedAt: null,
            processId: job.processId,
            appVersionId: job.appVersionId,
            ...(job.job === undefined ? {} : { job: job.job }),
          })),
      ],
    }),
    [answered, follows.tag, jobs, production?.releaseCreations, production?.services],
  );

  return {
    values,
    servicePlan: shownPlan,
    servicePlanPending: planPending,
    servicePlanWait: planWait === "expired" ? undefined : planWait,
    problems: flow.release.problems,
    servicePlanFailure: planFailure,
    servicePlanProblems:
      reviewing && plan.required && plan.view.kind === "failed" ? plan.view.problems : undefined,
    onRetryServicePlan: plan.again,
    progress,
    steps: rolloutStepsOf(production?.release, follows.tag),
    // Its failed step's way out, read as production's Work page reads it (`useReleaseWayOut`).
    wayOut,
    rollout: production?.release?.tag === follows.tag ? production.release.id : undefined,
    zeropsProject: production?.target.kind === "zerops" ? production.target.projectId : undefined,
    started: releaseStarted({ tagged: follows.tagged, pressedAt, viewer, personOf }),
    logOf: (service: string) => {
      const job = jobs.find((entry) => entry.service === service)?.job;
      const target = job === undefined ? undefined : deployLogTarget(job);
      return target === undefined || productionProject === undefined
        ? undefined
        : { projectId: productionProject, target };
    },
    expected: releaseAnswer?.carries?.length,
    // The release offered next, as the Merged gate names it; a stopped sheet's press reviews it.
    next:
      offered && suggestion != null
        ? {
            tag: suggestion,
            more:
              follows.tagged !== undefined &&
              offersMoreThan(follows.tagged.entries, flow.release.entries),
          }
        : undefined,
    onReviewNew: () => {
      setPress({ kind: "idle" });
      setPressedAt(undefined);
      setMade(undefined);
      onMade?.(undefined);
      setHeld(undefined);
      setSent(undefined);
      setTypedVersion(undefined);
      setReopened(null);
      renewKey.reset();
    },
    environmentName: production?.environment,
    others: flow.release.others,
    listed: listedServices,
    keyRenewal: renewKey,
    git: checkedRelease.git,
    changesPending: !contentsKnown,
    comparisonFailure: flow.release.comparisonFailure,
    fixer: fixer?.name,
    gate: releaseGate,
    halves: (outcome.kind === "offered" ? halves : sent?.halves) ?? undefined,
    production: {
      ...productionBefore({
        replaces: facts.replaces,
        releases: flow.releases,
        services: production === undefined ? NO_SERVICES : production.services,
        releasing: outcome.kind === "releasing",
      }),
      ...(productionFrontDoor === undefined ? {} : { frontDoor: productionFrontDoor }),
    },
    permission: flow.release.permission,
    // One that misses a value runs nothing the release can point at.
    hasStage: stage !== undefined && stageRead(stage) && mainStage?.lacks === undefined,
    reader: readerAt(follows.ticking ? clockMs : now),
    now: follows.ticking ? clockMs : now,
    onClose,
    onOpenChange,
    onFix: (problem: FixProblem) => {
      if (fixer === undefined) return;
      askMateToFix(fixer.mateProjectId, problem);
      onClose();
    },
    appId: flow.groupId,
    releasePress,
    reviewOwner: plan.waitKey,
    reviewSelection: plan.request?.selection,
    onRelease,
    /** A held release pressed: it says why. */
    onReleaseHeld: () => setAskedWhy(true),
    /** Why a pressed release did not go: it is held, or it does something else than was shown. */
    releaseSaid:
      askedWhy && releasePress.kind === "held"
        ? releasePress.why
        : releasePress.kind === "ready"
          ? changed
          : undefined,
    outcome,
    // The next offer's are no fact of a release already sent, or of an earlier one.
    outside: outcome.kind === "offered" ? nextOutside : sent?.outside,
    press,
    productionMoved,
    replaces: facts.replaces,
    // A live release may go back to the one before it: Roll back… opens that roll back's sheet.
    rollBackTo:
      outcome.kind === "released" &&
      flow.releases.some((entry) => entry.tag === facts.tag && recordedLive(entry))
        ? rollBackTarget(flow.releases)
        : undefined,
    rows,
    untold: flow.release.untold,
    services: facts.services,
    tag: facts.tag,
    tags: pressTags,
    effects: pressedEffects({
      tag: facts.tag,
      recorded: flow.releases.find((entry) => entry.tag === facts.tag)?.effects,
      pressed: made === undefined ? undefined : { tag: made, plan: sent?.plan },
    }),
    version: {
      value: versionValue,
      onChange: setTypedVersion,
      tags: versionTags,
      suggestions,
      nextPatch: suggestion,
    },
    titleId,
  };
}

const NO_VALUE_WRITES: ReadonlyMap<string, ValueWriteHeld> = new Map();
const NO_GAPS: ReadonlyArray<ReleaseVaultGap> = [];
const NO_JOBS: ReadonlyArray<{ readonly service: string; readonly job: HqJob }> = [];
const NO_ANSWERED: ReadonlyArray<{
  readonly service: string;
  readonly state: HqJob["state"];
  readonly verifiedVersionId: HqJob["verifiedVersionId"];
  readonly reason: string | null;
  readonly processId: string | null;
  readonly appVersionId: string | null | undefined;
  readonly job: string | undefined;
}> = [];
const NO_SERVICES: ReadonlyArray<never> = [];
const NO_VALUE_STEPS: ReadonlyArray<never> = [];

const NO_MOVED: ReadonlyArray<Moved> = [];

const NO_APP_IDS: ReadonlyArray<string> = [];

export type OutsideCommits = {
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
};

/** The commits outside changes as HQ stored them: not known yet, or their number and newest. */
type RecordedOutside =
  | { readonly state: "pending" }
  | { readonly state: "known"; readonly count: number; readonly moved: ReadonlyArray<Moved> };

/**
 * The commits outside changes come from what HQ stored when it has stored them: the person's ask
 * only unfolds them. Where it stored none the offer counts them, and the release is compared,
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
const NO_MARKS: ReadonlyMap<string, StageMark> = new Map();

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

const NO_PUSHES: ReadonlySet<string> = new Set();

/**
 * The release `tag`'s tags on GitHub for its sheet (`ReleaseSheetTags`): HQ's record of each and
 * Push tag again, which the reader may press where HQ lets them release (`mayPush`); HQ's refusal
 * of it stays under its tag until the next press.
 */
export function useReleaseSheetTags(
  flow: ZeropsProjectFlow,
  tag: string | undefined,
  mayPush: boolean,
): ReleaseSheetTags {
  const verbs = useFlowVerbs();
  const [refused, setRefused] = useState<{ tag: string; repo: string; reason: string }>();
  const recorded =
    tag === undefined ? undefined : flow.releases.find((entry) => entry.tag === tag)?.tags;
  const pushing =
    tag === undefined || recorded === undefined
      ? NO_PUSHES
      : new Set(
          recorded.flatMap(({ repo }) =>
            verbs.pending.has(
              flowVerbKey({ kind: "push-tag-again", groupId: flow.groupId, tag, repo }),
            )
              ? [repo]
              : [],
          ),
        );
  return {
    recorded,
    pushing,
    refused: refused !== undefined && refused.tag === tag ? refused : undefined,
    mayPush,
    onPushAgain: (repo) => {
      if (tag === undefined) return;
      setRefused(undefined);
      void verbs.pushTagAgain(flow, tag, repo).then((answer) => {
        if (!answer.ok) setRefused({ tag, repo, reason: answer.reason });
      });
    },
  };
}

export function useRollbackSheetData({
  detail,
  flow,
  tag,
  titleId,
  onClose,
  onOpenChange,
}: RollbackSheetDataProps) {
  const verbs = useFlowVerbs();
  const { rollBack: sendRollback } = verbs;
  const mateNames = useMateNames();
  const mates = useZeropsReviewMates(flow.groupId);
  const askMateToFix = useAskMateToFix();
  const now = useNowMs();
  const { readerAt, viewer, personOf } = useReleaseSheetReader();
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  // When this review's press went: its first step's time until HQ lists the roll back it made.
  const [pressedAt, setPressedAt] = useState<string>();
  // The release the roll back made — HQ's answer, not the flow's guess — which the review follows
  // through HQ's record of it and production's deploy, as a release's.
  const [made, setMade] = useState<string | undefined>(undefined);
  // What the review offered when it was pressed: HQ's flow moves under the request (production's
  // baseline, the next version), and the review keeps saying what was approved.
  const [asked, setAsked] = useState<
    { runs: typeof flow.release.runs; tag: string; plan: RollbackPlanRead } | undefined
  >(undefined);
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
  const orgId = useAccountOrgId();
  const live = flow.releases.find(recordedLive)?.tag;
  const earlier = flow.releases.find((entry) => entry.tag === tag);
  const { allowed } = flow.release.rollback.permission ?? {};
  const { plan, retry } = useRollbackPlan(
    useMemo(
      () =>
        rollbackPlanAsked({
          rollback: { orgId, appId: flow.groupId, tag, live },
          allowed,
          pressed: press.kind === "running" || press.kind === "done",
          followed,
        }),
      [allowed, flow.groupId, followed, live, orgId, press, tag],
    ),
  );
  // A roll back is a release: its tags go to GitHub as a release's, pushed again as one.
  const followedTags = useReleaseSheetTags(
    flow,
    followed,
    flow.release.permission?.allowed !== false,
  );
  const follows = releaseFollows({
    made,
    held: following === undefined ? undefined : { tag: following },
    press,
    inFlight: onItsWay,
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
    pressing: false,
    tag: followed ?? suggestion,
    clockMs,
  });
  // What production ran as it was offered, held from the press: once it lands, production runs
  // the roll back's own tag.
  const current = { tag, live, confirmed: liveRelease(flow.releases)?.tag };
  const [held, setHeld] = useState<typeof current | undefined>(undefined);
  const keep = holdReleaseFacts({ held, current, press, outcome });
  if (keep !== held) setHeld(keep);
  const { repositories } = flow.release;
  // What leaves and what comes back is what the releases in between recorded they carried; a
  // repository is compared only for a side no release recorded, and only once the person asks.
  // Between the release production ran when it was offered, held from the press, and its target:
  // once it went back, production runs the roll back's own tag, and the lists still say what moved.
  const recorded =
    detail.releases === undefined
      ? undefined
      : rollbackFromHistories({
          releases: detail.releases,
          live: (keep ?? current).live,
          target: tag,
        });
  const [compareAsked, setCompareAsked] = useState(false);
  const reviewedPlan = asked?.plan ?? plan;
  const effects = useMemo(
    () => rollbackEffectsSaid(reviewedPlan, earlier?.entries),
    [reviewedPlan, earlier?.entries],
  );
  const lists = useRollbackLists(flow.groupId, effects.entries, runs, repositories, compareAsked);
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
    // HQ's records are still on their way: what they say is not "not known".
    if (recorded === undefined || (told?.state === "known" && detail.changes === undefined))
      return { state: "reading" };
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
  const followedRow = flow.releases.find((release) => release.tag === followed);
  const rollBack = async () => {
    const basis = effects.plan?.basis;
    if (basis === undefined || asked !== undefined || followed !== undefined) return;
    setAsked({ runs: flow.release.runs, tag: flow.release.suggestion, plan });
    setPressedAt(new Date().toISOString());
    setPress({ kind: "running" });
    const answer = await sendRollback(flow, tag, basis);
    setPress(
      answer.ok
        ? { kind: "done", deploys: answer.deploys, rollout: answer.rollout }
        : { kind: "refused", reason: rollbackRefusal(answer), problems: answer.problems },
    );
    if (answer.ok) setMade(answer.tag);
    else {
      setAsked(undefined);
      setPressedAt(undefined);
    }
  };
  return {
    comingBack: listOf("comingBack"),
    fixer: fixer?.name,
    leaving: listOf("leaving"),
    effects,
    onRetryPlan: retry,
    live: (keep ?? current).confirmed,
    permission: flow.release.rollback.permission,
    tags: followedTags,
    others: flow.release.rollback.others,
    started: releaseStarted({ tagged, pressedAt, viewer, personOf }),
    nextTag: followed ?? suggestion,
    now,
    reader: readerAt(now),
    onClose,
    onFix: (problem: FixProblem) => {
      if (fixer === undefined) return;
      askMateToFix(fixer.mateProjectId, problem);
      onClose();
    },
    onOpenChange,
    onRollBack: () => {
      void rollBack();
    },
    outcome,
    press,
    services: rollbackServices({ entries: effects.entries ?? NO_ENTRIES, runs }),
    steps: rolloutStepsOf(
      flow.environmentInputs.find((entry) => entry.tier === "production")?.release,
      followed,
    ),
    tag,
    titleId,
    untold: lists.untold,
    appId: flow.groupId,
    where: (earlier?.entries ?? NO_ENTRIES).map((entry) => {
      const repository = repositories?.get(entry.service);
      const kept = rollbackLeaves(entry.service, effects.plan, followedRow);
      return {
        service: entry.service,
        line: kept ?? `goes back to ${shortCommit(entry.commit)}`,
        code:
          kept !== undefined || repository === undefined
            ? undefined
            : { repository, sha: entry.commit },
      };
    }),
  };
}

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);
const NO_EFFECT_PARTS = Atom.make<ReleaseEffectParts | undefined>(undefined);
const READING_NEXT = Atom.make<NextReleaseLinks>({
  standing: undefined,
  where: { kind: "none", reading: true },
});
/** The seat reads where Stage's row is and offers none of its row's asks. */
const NO_ASKER = { kind: "none" } as const;

/**
 * The seat of an application's release (`releaseSeatOf`), over its reads: Production's doors with
 * what the release `tag` creates or changes there, the next release's Stage and how Stage's row
 * stands, and how a Stage being added stands.
 */
export function useReleaseSeat(
  groupId: string,
  inProduction: boolean,
  tag: string | undefined,
  /** Before Add stage or Ask to fix opens elsewhere: a card closes itself first. */
  onLeave?: () => void,
): ReleaseSeatView | undefined {
  const orgId = useAccountOrgId();
  const viewer = useZeropsSession().activeOrganization ?? undefined;
  const doors = useProjection(
    productionSitesOf,
    // Read before the press too: its parts take Stage's place at once, never a moment later.
    orgId === null ? null : { orgId, appId: groupId },
    NO_SITES,
  );
  const effects = useProjection(
    releaseEffectPartsOf,
    orgId === null || !inProduction || tag === undefined ? null : { orgId, appId: groupId, tag },
    NO_EFFECT_PARTS,
  );
  const next = useProjection(
    nextReleaseLinksOf,
    useMemo(
      () => (orgId === null || inProduction ? null : { orgId, appId: groupId, viewer }),
      [groupId, inProduction, orgId, viewer],
    ),
    READING_NEXT,
  );
  const stageRow = useAtomValue(placeRowsAtom(groupId, NO_ASKER)).rows.find(
    ({ kind }) => kind === "stage",
  );
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askToFix = useAskMateToFix();
  const openAddStage = useOpenAddStage();
  const offers = useProjectOffers(groupId);
  // Another Stage being created holds no add.
  const { adding } = useEnvironmentCreationActivity();
  const production = useMemo(
    () =>
      effects === undefined
        ? doors
        : withEffectParts(doors, [...effects.created, ...effects.changed]),
    [doors, effects],
  );
  const state = stageRow?.state;
  const trouble: StageTrouble | undefined =
    state === undefined || state.tone !== "danger"
      ? undefined
      : {
          words: state.word,
          fix:
            fixer === undefined
              ? undefined
              : {
                  name: fixer.name,
                  onAsk: () => {
                    onLeave?.();
                    askToFix(fixer.mateProjectId, {
                      what: `${PLACE_WORDS.stage}: ${state.word}${stageRow?.cause === undefined ? "" : `, ${stageRow.cause}`}`,
                      ask: "Find out why and fix it.",
                    });
                  },
                },
        };
  return releaseSeatOf({
    inProduction,
    production,
    next: next.where,
    trouble,
    missing: {
      press: offers.addStage,
      onAdd: () => {
        onLeave?.();
        openAddStage(groupId);
      },
      adding: adding.get(groupId) === "stage",
    },
  });
}
