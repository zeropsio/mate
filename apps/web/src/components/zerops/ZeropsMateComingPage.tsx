import type { MateContainerLevel } from "@t3tools/client-runtime/zerops/environments";
import { cn } from "~/lib/utils";
import { useMateRecovery } from "~/zerops/useMateRecovery";
import { useHqMateRefusal } from "~/zerops/useHqMateRefusal";
import {
  mateBirthReadOf,
  mateDeletionOfProject,
  operationFailureDetails,
  recoveryNotice,
  type MateDeletion,
  type MateBirthRead,
} from "@t3tools/client-runtime/data";
import { openTiming } from "@t3tools/client-runtime/zerops/openTiming";
import { ConversationOpeningWaits } from "../chat/ConversationOpeningStage";
import { MateAppBarStandIn } from "../chat/appBar/MateAppBar";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import {
  listedProjectAtom,
  hqMateAnsweredAtom,
  hqMateLinkAtom,
  hqMateLinkRefusalAtom,
  shownHqProjectPeopleAtom,
  shownHqMateIdentitiesAtom,
  shownHqMenuNavigationAtom,
  shownMateVisibilityAtom,
  mateArrival,
  mateComingInputOf,
  setupFailureLogQuery,
  setupFailureReason,
} from "@t3tools/client-runtime/data";
import type { ActivityProcess } from "@t3tools/client-runtime/zerops/activity/dto";
import { birthFaceOf } from "@t3tools/client-runtime/zerops/hq";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import { useBuildLog } from "~/zerops/activity/useBuildLog";
import { environmentShell } from "~/state/shell";
/**
 * A Mate's own view (`/mate/$projectId`): where Add lands, and where every door opens a Mate whose
 * conversation cannot be opened yet (`useOpenMate`).
 *
 * A New project's first Mate lands a moment before, on the same view by the creation's own id
 * (`ZeropsNewProjectComingPage`), which hands over to this one once the platform takes the Mate's
 * project; its progress keeps the project's own steps before the Mate's while this tab holds the
 * creation (`newProjectBirth.ts`).
 *
 * A new Mate comes up here. It is the Mate's empty conversation before the conversation exists —
 * the same header line, the same face a third of the way down, the same stage
 * (`MateEmptyStateView`, the "Arrival" board's Direction A) — saying only that it is coming up: a
 * birth from the pool is nearly instant, so it shows no steps, clock or film (the owner,
 * 2026-12-09: "ted kdyz je to vicemene instantni tak to tam vubec nemusi byt"). A Mate that did
 * not come says so, with the page's *Remove*; a step past its cap, with its *Keep waiting*. Once
 * it is up — connected, its main conversation and the agents' sign-in read — the words hand over
 * in place: the face wakes, "Workspace is ready!" takes the headline's place and the sign-in
 * takes the slot (`ZeropsAgentSignIn`). Then the conversation takes the route, painting that
 * same frame at once, so the person never sees a page change.
 *
 * Any other Mate waits here for its link: its name under its face, and under it what its machine
 * waits for, in the route gate's words — "Reconnecting…", "This Mate isn't answering. Trying again
 * in 5 s." with *Try now*, "This Mate isn't running." — while the view connects it as the projects
 * screen's Connect would, where the person's Zerops session allows. Its conversation takes the
 * route the moment it can be opened. A Mate that cannot be opened — gone, replaced, refused, not
 * on the account — says why here, with the way to the projects: nothing here hands the person to
 * another screen on its own (the owner, 2026-09-30: "it just throws me at /zerops page").
 */
import { chiefRegistrationOffered } from "./chief/chiefRegistration.logic";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useMateOffers, useOrgOffers } from "~/zerops/useHqOffers";
import { mayRemoveMate } from "./ZeropsProjectRow.logic";
import { NO_CONTAINER_LINE } from "@t3tools/client-runtime/zerops/candidates";
import { useMateSetUpPress } from "./useMateSetUpPress";
import { useMateRow } from "~/zerops/useMateRow";
import { comingHandOverDestination } from "~/threadRoutes";
import { comingDeletionStage, type ComingDeletionStage } from "./ZeropsMateComingPage.logic";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useOwnChief } from "~/zerops/ownChief";
import { ChiefOverviewButton } from "./chief/ChiefOverviewButton";
import { MateFaceAsMark } from "./primitives";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  resolvePrimaryConversation,
  type ZeropsMateFace,
  readMateFace,
  recordedMateFace,
} from "@t3tools/client-runtime/zerops";
import type { SharedBirth } from "@t3tools/client-runtime/data";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import {
  reachabilityCountsDown,
  type MateVoice,
} from "@t3tools/client-runtime/zerops/environments";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { stageSpeaks } from "~/zerops/mateOpeningStage";
import { MateQuestion } from "../chat/DraftHeroHeadline";
import { ConversationFooterStandIn } from "./ConversationFooterStandIn";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import {
  readThreadShells,
  useProjects,
  useThreadDetail,
  useThreadShells,
  useThreadStatus,
} from "~/state/entities";
import { useConnectMate, useMateScreenLease } from "~/zerops/accountEnvironments";
import {
  mateConnectKey,
  mateConversationEnvironment,
  mateFeedReadsAtom,
  type MateComing,
} from "@t3tools/client-runtime/data";
import { mateOpeningPhrase } from "~/zerops/mateComing";
import {
  mateStageAwake,
  zeropsMateAt,
  zeropsMateIdentityOf,
  mateQuestion,
  type ZeropsMateIdentity,
} from "~/zerops/mateIdentities";
import { readMateMemory, rememberedMateOf } from "~/zerops/mateIdentityMemory";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { takeMateConversation } from "~/zerops/mateOpening";
import {
  arrivalLink,
  SETUP_FAILURE_WORDS,
  type ArrivalSubstep,
  arrivalOffer,
} from "~/zerops/mateArrival";
import { useMateConversationOffers, useMateWatching } from "~/zerops/useMateReadOnly";
import { zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { MATE_STAND_UP_RETRY_LABEL } from "~/zerops/mateStandUp";
import { useCreations } from "~/zerops/creations";
import { useMateHandOver } from "~/zerops/newMate";
import { creationSubsteps, madeOf } from "~/zerops/newProjectBirth";
import {
  mateNoticeVoice,
  mateArrivalNotice,
  type MateOperationRefusal,
} from "~/zerops/mateNoticeVoice";
import {
  useProjectActivityDemand,
  useProjectProcessesRead,
} from "~/zerops/activity/useProjectActivity";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import {
  useComingClock,
  useHqMainChats,
  useToldActivity,
  useLastKnownMateWords,
} from "~/zerops/useMenuMateReadings";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import {
  advanceMatePageOpening,
  initialMatePageOpening,
  type MatePageOpening,
} from "~/zerops/matePageOpening";
import { readyConversationPlace } from "~/zerops/mateAddress";
import type { DraftId } from "~/composerDraftId";
import { DraftConversation } from "~/routes/-draftConversation";
import { useAwaitsFirstWords } from "~/zerops/aheadConversation";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { MatePageConversationStage } from "./MatePageConversationStage";
import { useUsualAgent } from "~/zerops/useUsualAgent";
import {
  useHeldZeropsDetailCandidates,
  useZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { useProjectCreations } from "~/zerops/useProjectCreations";
import { MateRestartError } from "~/zerops/mateRestartRefusal";
import { useRestartMate, useReviveFailedMate } from "~/zerops/mateRestart";
import { refreshMateSetup, useMateSetup } from "~/zerops/useMateSetup";
import { useMateActions } from "./mateActions/useMateActions";
import type { MateSetupFailure } from "@t3tools/client-runtime/zerops/mateSetup";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { handsOverMates } from "@t3tools/shared/zeropsRoles";
import { mateMovedAwayWords } from "@t3tools/client-runtime/zerops/movedAway";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { MateDetailFailure } from "./MateDetailFailure";
import { useMateDetailRead } from "~/zerops/accountEnvironments";
import { ARRIVAL_ACTS_CLASS, MateLinkLine, MateOpeningLine } from "./MateLinkLine";
import { ZeropsProjectLink } from "./ZeropsProjectLink";
import { Button } from "../ui/button";
import { HAND_OVER_VERB, mateKeyRefused } from "~/zerops/mateHandOver.logic";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { PanelLayoutControls } from "../chat/PanelLayoutControls";
import { ArrowUpRightIcon, EllipsisIcon } from "lucide-react";
import { useZeropsThreadActivity } from "~/zerops/useZeropsAgentActivity";
import { useComposerDraftStore } from "~/composerDraftStore";
import {
  MateEmptyStateView,
  useMateEmptyState,
  type MateEmptyComing,
} from "./ZeropsMateEmptyState";
import { usePreferredConnection } from "~/zerops/mateConnectionPreference";
import { sharedBirthPresentation, useSharedBirthState } from "~/zerops/sharedBirths";
import { chatViewReady } from "../ChatViewBoundary";
import { mateDeletionLine } from "./SidebarMateRow.logic";
import { MateDeletionWaitingWords } from "./SidebarMateDeletingLine";
import { Loading } from "~/components/ui/loading";
import { Failure, FailureDetails, FailureWords } from "~/components/ui/failure";
import { failureWords } from "@t3tools/shared/failureWords";

/** No container levels: this page's menu verbs are its birth's and Delete, neither a level's. */
const NO_LEVELS: ReadonlyMap<string, MateContainerLevel> = new Map();

/** The face a Mate wears where nobody picked one: the unread face (`recordedMateFace`). */
const NO_FACE: ZeropsMateFace = recordedMateFace(undefined);

const NOT_LISTED = Atom.make(false);

export function ZeropsMateComingPage({
  projectId,
  task,
  holdScreenLease = false,
}: {
  readonly projectId: string;
  /** The task whose card the conversation it hands over to opens at (`?task=`). */
  readonly task?: string | undefined;
  /** The Chief page discovers its project here. A Mate address holds its lease in the account host. */
  readonly holdScreenLease?: boolean;
}) {
  const births = useSharedBirthState();
  const birth = mateBirthReadOf(births, projectId);
  const stopped = birth.kind === "open" && sharedBirthPresentation(birth.birth).stopped;
  useMateScreenLease(holdScreenLease && !stopped ? projectId : null);
  const born = birth.kind === "open";
  useEffect(() => {
    if (born) openTiming.mark({ kind: "born" });
  }, [born]);
  // A setup under way is the Mate's own page, whoever runs it — HQ too; only one HQ stopped is the
  // birth's own card, with what it needs. One whose container is in trouble is the Mate's own
  // page, with its own verbs.
  if (stopped) return <SharedBirthStage birth={birth.birth} />;
  return (
    <ExistingMateComingPage
      projectId={projectId}
      birth={birth}
      birthReady={births.born.some((born) => born.projectId === projectId)}
      task={task}
    />
  );
}

/** A birth's own detail reads the same progress and actions as its row on every device. */
/** One of a birth's verbs, as a stop draws it (`BirthStopBelow`). */
export interface BirthStopAction {
  readonly id: string;
  readonly label: string;
  readonly destructive: boolean;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: (() => void) | undefined;
}

/**
 * Under a stopped birth, as every stop draws it: Zerops' answer in Details, what is to read, then
 * one primary, the first verb that is not Delete (a lone Delete is the destructive press itself),
 * the rest quiet beside it (the owner, 2026-12-18 #1015).
 */
export function BirthStopBelow({
  details,
  notes,
  actions,
  onward,
}: {
  readonly details: ReactNode;
  readonly notes?: ReactNode;
  readonly actions: ReadonlyArray<BirthStopAction>;
  /** The way on where no action of its own moves the person on: it leads, Delete quiet beside it. */
  readonly onward?: ReactNode;
}) {
  const own = actions.find((action) => !action.destructive);
  const lead = own ?? (onward === undefined ? actions[0] : undefined);
  return (
    <div className="flex flex-col items-center gap-5.5">
      {details === null ? null : <FailureDetails align="center">{details}</FailureDetails>}
      {notes}
      {actions.length === 0 && onward === undefined ? null : (
        <div className={ARRIVAL_ACTS_CLASS}>
          {own === undefined ? onward : null}
          {actions.map((action) => (
            <Button
              disabled={action.disabled}
              key={action.id}
              onClick={action.onSelect}
              size={action === lead ? "md" : "sm"}
              variant={
                action !== lead ? "ghost-muted" : action.destructive ? "destructive" : "primary"
              }
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SharedBirthStage({ birth }: { readonly birth: SharedBirth }) {
  const actions = useMateActions({ levels: NO_LEVELS });
  const candidates = useHeldZeropsDetailCandidates();
  const candidate = candidates.find((row) => row.project.id === birth.projectId);
  const mateOffersOf = useMateOffers();
  const deletion = candidate === undefined ? undefined : mateDeletionOfProject(candidate.project);
  const stage = comingDeletionStage(
    deletion,
    birth.projectId !== null && mayRemoveMate(mateOffersOf(birth.projectId)),
  );
  const face = readMateFace(birth.face);
  const mate = {
    name: birth.intent?.placement.name ?? "Mate",
    tint: face?.tint ?? NO_FACE.tint,
    shape: face?.shape ?? NO_FACE.shape,
    project: birth.appName,
    connected: false,
    chief: birth.chief === true,
  };
  const presentation = sharedBirthPresentation(birth);
  const { attention, step } = presentation;
  const failure = birth.deletion === undefined ? birth.failure : birth.deletion.failure;
  const zeropsAnswer = failure === undefined ? null : operationFailureDetails(failure);
  const birthBelow = (withoutDelete: boolean) => (
    <BirthStopBelow
      actions={actions.birthActionsFor(birth.id).flatMap((action) =>
        "separator" in action || (withoutDelete && action.id === "delete")
          ? []
          : [
              {
                id: action.id,
                label: action.label,
                destructive: action.variant === "destructive",
                disabled: action.disabled,
                onSelect: action.onSelect,
              },
            ],
      )}
      details={zeropsAnswer}
      onward={
        withoutDelete || presentation.headline === undefined ? undefined : (
          <Button render={<Link to="/zerops" />} size="md" variant="primary">
            Go to projects
          </Button>
        )
      }
      notes={
        <>
          {birth.adopted === true && presentation.actions.includes("delete") ? (
            <p>
              Delete removes the identified Mate key and imported service. The project and its
              existing services stay.
            </p>
          ) : null}
          {!withoutDelete && actions.trouble !== null ? <p>{actions.trouble}</p> : null}
        </>
      }
    />
  );
  // A bound birth remains in HQ until deletion finishes; deletion takes its page while it stands.
  if (candidate !== undefined && deletion !== undefined && stage.takesPage)
    return (
      <MateDeletionStage
        actions={actions}
        candidate={candidate}
        deletion={deletion}
        stage={stage}
        failedContent={deletion.kind === "failed" ? birthBelow(true) : undefined}
        mate={{ ...mate, projectUrl: undefined }}
      />
    );
  return (
    // The person's Chief wears the product's mark at every stop of its setup.
    <MateFaceAsMark.Provider value={birth.chief === true}>
      <MateComingFrame header={<MateComingHeader mate={{ ...mate, projectUrl: undefined }} />}>
        <MateEmptyStateView
          coming={{
            kind: attention ? "failed" : "coming",
            since: birth.startedAt,
            // On its way, its step stands over its bar; stopped or being deleted, HQ's line says why.
            ...(step === undefined
              ? {
                  headline: presentation.headline ?? mate.name,
                  sentence: presentation.line,
                }
              : { step }),
            severity: attention ? "attention" : "info",
            // On its way it asks nothing: its verbs come with a stop.
            below: attention ? birthBelow(false) : null,
          }}
          focusOnArrival
          mate={mate}
          phase={null}
          signIn={null}
          signInStanding={null}
          unknown={null}
        />
        {actions.dialogs}
      </MateComingFrame>
    </MateFaceAsMark.Provider>
  );
}

/** The same HQ deletion line and action as the Mate's row, while its page is open. */
function MateDeletionStage({
  actions,
  candidate,
  deletion,
  stage,
  failedContent,
  mate,
  removeDisabled = false,
}: {
  readonly actions: ReturnType<typeof useMateActions>;
  readonly candidate: ZeropsCandidatePresentation;
  readonly deletion: MateDeletion;
  /** `comingDeletionStage`'s answer for this deletion. */
  readonly stage: ComingDeletionStage;
  readonly failedContent?: ReactNode;
  readonly mate: Omit<ZeropsMateIdentity, "projectUrl"> & {
    readonly projectUrl: string | undefined;
  };
  readonly removeDisabled?: boolean;
}) {
  const line = mateDeletionLine(deletion);
  if (line?.kind !== "deleting" && line?.kind !== "deletion-failed") return null;
  const offered =
    stage.action === null
      ? undefined
      : actions.actionsFor(candidate).entries.find((entry) => entry.id === stage.action);
  const action = offered === undefined || "separator" in offered ? undefined : offered;
  const details = deletion.kind === "failed" ? operationFailureDetails(deletion.failure) : null;
  const waitsOn = line.kind === "deleting" ? line.waitsOn : undefined;
  return (
    <MateFaceAsMark.Provider value={mate.chief === true}>
      <MateComingFrame header={<MateComingHeader arriving mate={mate} />}>
        <MateEmptyStateView
          mate={mate.name === "" ? null : { ...mate, connected: false }}
          phase={null}
          signIn={null}
          signInStanding={null}
          unknown={null}
          coming={{
            kind: deletion.kind === "failed" ? "failed" : "reaching",
            headline: mate.name === "" ? line.text : mate.name,
            sentence: waitsOn !== undefined || mate.name === "" ? "" : line.text,
            severity: deletion.kind === "failed" ? "danger" : "info",
            below: (
              <div className="flex flex-col items-center gap-2">
                {waitsOn === undefined ? null : (
                  <p>
                    <MateDeletionWaitingWords userId={waitsOn} />
                  </p>
                )}
                {details === null ? null : (
                  <FailureDetails align="center">{details}</FailureDetails>
                )}
                {actions.trouble === null ? null : <p>{actions.trouble}</p>}
                {deletion.kind === "failed" ? failedContent : null}
                {action === undefined ? null : (
                  <Button
                    disabled={action.disabled || (deletion.kind === "failed" && removeDisabled)}
                    onClick={action.onSelect}
                    variant="primary"
                  >
                    {deletion.kind === "failed" ? "Remove" : action.label}
                  </Button>
                )}
              </div>
            ),
          }}
        />
      </MateComingFrame>
      {actions.dialogs}
    </MateFaceAsMark.Provider>
  );
}

function ExistingMateComingPage({
  projectId,
  birth,
  birthReady,
  task,
}: {
  readonly projectId: string;
  /** The task whose card the conversation it hands over to opens at (`?task=`). */
  readonly task: string | undefined;
  readonly birth: MateBirthRead;
  readonly birthReady: boolean;
}) {
  const openBirth = birth.kind === "open" ? birth.birth : undefined;
  const birthStartedAt = openBirth?.startedAt;
  const navigate = useNavigate();
  const router = useRouter();
  const prepareDraft = useNewThreadHandler();
  const pendingDraft = useRef<{
    readonly stage: MatePageOpening;
    readonly result: ReturnType<typeof prepareDraft>;
  } | null>(null);
  // The first ask's draft, shown here under the Mate's own address once it is prepared: it owns the
  // hand-over to the conversation's address from then on (`DraftConversation`).
  const [draftShown, setDraftShown] = useState<DraftId | null>(null);
  const mateFeeds = useAtomValue(mateFeedReadsAtom);
  const { activeOrganization, user } = useZeropsSession();
  const viewer = user?.id;
  // Which agent this project's other Mates use, read while it comes up: its sign-in is ready in it.
  useUsualAgent(projectId);
  const { listing, wholeForPerson } = useZeropsDetailCandidates();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidate = held.rows.find((candidate) => candidate.project.id === projectId);
  const arrivalCandidates = useMemo(
    () => (candidate === undefined ? [] : [candidate]),
    [candidate],
  );
  const account = useAccountDataOptional();
  const project = useAtomValue(listedProjectAtom(projectId));
  const ownershipAnswered = useAtomValue(hqMateAnsweredAtom(projectId));
  const operations = useAccountOperationsOptional();
  const projectCapabilities = useProjectCapabilities(projectId);
  const mateOffersOf = useMateOffers();
  const createOffer = useOrgOffers()("create_app");
  const [registeringChief, setRegisteringChief] = useState(false);
  const [chiefError, setChiefError] = useState<string | null>(null);
  // Seen and never opened: HQ's verdict for the person (`person.entry`).
  const listedOnly = useAtomValue(shownMateVisibilityAtom(projectId)) === "listed";
  // The New project or the Add this tab made whose Mate this is, while the tab holds it.
  const creations = useCreations();
  const made = useMemo(
    () => (birthReady ? undefined : madeOf(creations, projectId)),
    [birthReady, creations, projectId],
  );
  // One clock while this page stands: from this tab's press, else its birth's start. HQ ends the
  // birth at the Mate's hello, and its conversation still opens after it.
  const [setupClock, setSetupClock] = useState<number>();
  const beganAt = made?.startedAt ?? birthStartedAt;
  if (setupClock === undefined && beganAt !== undefined) setSetupClock(beganAt);
  // The platform's verdict on its creation, read while it may still be refused (H20).
  const verdicts = useProjectCreations(arrivalCandidates);
  const deletion = candidate === undefined ? undefined : mateDeletionOfProject(candidate.project);
  const deletionStage = comingDeletionStage(deletion, mayRemoveMate(mateOffersOf(projectId)));
  const showingDeletion = deletionStage.takesPage;
  // Made here, and not connected since: its press is over and its container on its way.
  const creation = candidate?.group === "connected" ? undefined : made;
  const { health } = useZeropsContainers();
  const containerHealth = candidate === undefined ? undefined : health.get(candidate.key);
  // What opens it is its machine (`mateLink`): found by its project while its row stands for the
  // project, and before the listing names it at all.
  const recovery = useMateRecovery(projectId, candidate?.service?.id);
  const admissionRefusal = useHqMateRefusal(projectId);
  const { mateLink } = useEnvironmentLinks();
  const rowKey = candidate?.key ?? projectId;
  const link = useMemo(
    () => mateLink({ key: rowKey, project: { id: projectId } }),
    [mateLink, projectId, rowKey],
  );
  // Its first build's processes, read only while its container waits for that build.
  const firstBuilding = candidate?.service?.status === "READY_TO_DEPLOY";
  useProjectActivityDemand(firstBuilding ? projectId : null);
  const processRead = useProjectProcessesRead(
    firstBuilding || creation !== undefined ? projectId : null,
  );
  const wokeAt = useComingClock(arrivalCandidates);
  const arrivalInput = mateComingInputOf(
    {
      birth,
      nowMs: Math.max(Date.now(), wokeAt),
      link,
      processRead,
      creation: verdicts.get(projectId),
    },
    candidate,
    creation === undefined
      ? undefined
      : {
          press:
            creation.failed === null && creation.step !== "created"
              ? { startedAt: creation.startedAt }
              : undefined,
          made: {
            startedAt: creation.startedAt,
            setUpFailed: creation.failed?.uncertain === false ? creation.failed.reason : undefined,
          },
        },
  );
  const orgId = useAccountOrgId();
  const appId = useProjection(mateRow, orgId === null ? null : { orgId, projectId }, NO_MATE_ROW)
    .application?.id;
  const failedProcess = arrivalInput.setupFailure;
  const failureQuery = setupFailureLogQuery(failedProcess, candidate?.service?.id);
  const failureLog = useBuildLog({
    projectId: failureQuery === null ? null : projectId,
    query: failureQuery,
    live: false,
  });
  // The person's own Chief, by HQ's word or before HQ names it.
  const ownChief = useOwnChief();

  // HQ names it as the menu does; before HQ answers, the last visit's memory of it does, as it does
  // the menu's row and the conversation's header. Before registration, its creation names it. Nothing names it: no name and no face — never one the next frame replaces.
  const identity = useAtomValue(shownHqMateIdentitiesAtom)[projectId];
  const hqNavigation = useAtomValue(shownHqMenuNavigationAtom);
  const hqStructure = hqNavigation.structure;
  const hqAnswered = hqNavigation.read === "read";
  const rememberedAt = link.environmentId;
  const remembered = useMemo(
    () => rememberedMateOf(readMateMemory(), projectId, rememberedAt),
    [projectId, rememberedAt],
  );
  const mate = useMemo((): ZeropsMateIdentity => {
    const connected = candidate?.group === "connected";
    const body = candidate === undefined ? undefined : zeropsMateIdentityOf(candidate);
    const named = identity ?? remembered;
    if (named !== undefined) return { ...body, ...named, projectId, connected };
    // Listed before HQ records it: the face picked at its Add — its creation's, else its open
    // birth's at HQ — never its name's slate in between.
    const picked = creation?.face ?? birthFaceOf(hqStructure, projectId);
    const app = creation?.name;
    // The listing's own name and face are HQ's once HQ placed it, and all there is once HQ answered
    // without naming it. Before that they are a guess HQ's answer replaces ("<Project> · <Mate>"
    // in a hashed tint): only what this tab made names it then.
    const listingNames = candidate?.project.hq !== undefined || hqAnswered;
    if (candidate !== undefined && body !== undefined && (listingNames || app !== undefined)) {
      const listed = {
        ...body,
        ...(picked === undefined ? {} : { tint: picked.tint, shape: picked.shape }),
      };
      // Listed before HQ places it: no application names it yet, but its creation does — the name
      // it was asked with, its own all along.
      if (appId !== undefined || creation === undefined) return listed;
      // Its headline keeps saying where it comes up: the listing knows no application yet.
      return {
        ...listed,
        name: creation.botName,
        project: listed.project ?? creation.name,
      };
    }
    // A retained project label is not a Mate identity; only explicit Mate naming survives here —
    // with none, its name is empty and its views hold its face's seat (`shownMate`). A listed row
    // lends only its body: its service, whether it runs, its arrival's clock.
    const face = picked ?? NO_FACE;
    return {
      ...(body === undefined
        ? {}
        : { serviceId: body.serviceId, running: body.running, arrivingUntil: body.arrivingUntil }),
      name: creation?.botName ?? "",
      projectId,
      tint: face.tint,
      shape: face.shape,
      project: app,
      projectUrl: zeropsProjectUrl(projectId),
      connected,
      // This tab made it: the person looking asked for its stand-up.
      ...(creation !== undefined && viewer !== undefined ? { standUp: { by: viewer } } : {}),
    };
  }, [
    identity,
    remembered,
    candidate,
    creation,
    projectId,
    viewer,
    hqStructure,
    hqAnswered,
    appId,
  ]);
  // Who its stage draws: nobody while nothing names it — the face's seat held empty, never a face
  // its name's arrival replaces.
  const shownMate = mate.name === "" ? null : mate;
  // Its birth says so before HQ's list of the person's Mates does.
  const isChief = mate.chief === true || openBirth?.chief === true || ownChief === projectId;

  // Up: its main conversation, read live, and its agents' sign-in — what the conversation paints
  // first, painted here first. Its environment is the one its machine opens, or its row's once
  // connected. This page keeps a Mate's conversations current only while it is open: one started
  // elsewhere is the main chat HQ names for this project — only ever in the environment its own
  // link opens, so its address never lands on another Mate's conversation.
  const environmentId = mateConversationEnvironment(link, candidate);
  const threads = useThreadShells();
  const hqMain = useHqMainChats()(projectId);
  const awaitsFirstWords = useAwaitsFirstWords(projectId);
  const primaryId = useMemo(
    () =>
      environmentId === null
        ? undefined
        : (resolvePrimaryConversation(
            threads.filter((thread) => thread.environmentId === environmentId),
          ).primary?.id ?? (hqMain?.environmentId === environmentId ? hqMain.threadId : undefined)),
    [environmentId, hqMain, threads],
  );
  const threadRef = useMemo(
    () =>
      environmentId === null || primaryId === undefined
        ? null
        : scopeThreadRef(environmentId, primaryId),
    [environmentId, primaryId],
  );
  const status = useThreadStatus(threadRef);
  const projectPerson = useAtomValue(shownHqProjectPeopleAtom)[projectId];
  const offer = arrivalOffer(
    useMateConversationOffers(environmentId, projectPerson?.entry),
    viewer === undefined ? undefined : zeropsMateOwnerOf(projectPerson?.owner, viewer),
  );
  const [opening, changeOpening] = useReducer(advanceMatePageOpening, initialMatePageOpening);
  const openingThread =
    opening.kind === "needs-sign-in" ? (opening.conversation?.thread ?? threadRef) : threadRef;
  const signIn = useMateSignIn(projectId);
  const empty = useMateEmptyState({
    environmentId,
    mate,
    threadRef: openingThread,
    projectId,
  });
  const asksSignIn = opening.kind === "needs-sign-in";
  const [askedSignIn, setAskedSignIn] = useState(false);
  if (asksSignIn && !askedSignIn) setAskedSignIn(true);
  // From its sign-in accepted to its conversation: the Mate checks and registers the login, HQ
  // says so, and its conversation is made ready. Its bar stands through all of it.
  const settles = asksSignIn ? "finishes" in signIn : askedSignIn;
  const detail = useThreadDetail(threadRef);
  const projects = useProjects();
  const conversationProject = projects.find((project) => project.environmentId === environmentId);
  const fromBirth = setupClock !== undefined;
  // The Mate on screen: its socket goes first, though this path names no environment.
  usePreferredConnection(showingDeletion ? null : environmentId);
  const listed = useAtomValue(
    environmentId === null ? NOT_LISTED : environmentShell.threadsListedAtom(environmentId),
  );
  // It has no computer (`mateRow.noContainer`): the page says so and offers Set up Mate.
  const { noContainer } = useMateRow(projectId);
  const setUp = useMateSetUpPress(projectId, candidate);
  const { page, arrival, projectUnavailable } = mateArrival({
    ...arrivalInput,
    noContainer,
    listing: { complete: held.complete, wholeForPerson },
    listedOnly,
    recovery,
    admissionRefusal,
    cameUp: fromBirth,
  });
  const directory = useZeropsMateDirectory();
  const namedThere =
    environmentId !== null && zeropsMateAt(directory, environmentId).kind === "mate";
  const handingOver = useMateHandOver((state) => state.handingOver);
  const liveActivity = useZeropsThreadActivity(threadRef);
  const draft = useComposerDraftStore((state) =>
    threadRef === null ? "" : (state.getComposerDraft(threadRef)?.prompt ?? ""),
  );
  const toldActivity = useToldActivity(projectId);

  // Its link, made as the projects screen's Connect would, where the person's session allows: a
  // Mate on its way, by its target; a new one, once its container answers and no socket to it is
  // open yet.
  const connect = useConnectMate("user");
  const asked = useRef<string | null>(null);
  const answering =
    page?.kind === "coming" &&
    candidate?.group === "ready" &&
    candidate.containerOrigin !== undefined &&
    containerHealth === "ready";
  // Once a machine names it: a Connect asked before the stage holds its target would end unheard.
  // A new Mate whose container is up is connected the same way while its board still stands: its
  // machine tries again on its own ladder, whatever its health reads.
  const reachingKey =
    (page?.kind === "reaching" || (page?.kind === "coming" && candidate?.group === "ready")) &&
    link.reachability !== null
      ? link.key
      : undefined;
  const connectKey = mateConnectKey({
    reachingKey,
    answering,
    candidateKey: candidate?.key,
  });
  useEffect(() => {
    // Once per target: from there its machine holds it, and tries again on its own ladder.
    if (showingDeletion || connectKey === null || asked.current === connectKey) return;
    asked.current = connectKey;
    void connect({ key: connectKey });
  }, [connect, connectKey, showingDeletion]);
  const { failure: detailFailure, again: readAgain } = useMateDetailRead(projectId);
  // Try now: the person's own retry of what its machine backs off from — and for a container
  // that failed, its stop and its start, which the platform asks for instead of a restart.
  const reviveFailed = useReviveFailedMate();
  const linkKey = link.key;
  const failedServiceId = candidate?.service?.id;
  // HQ's word on its link: no Try now while HQ says it is coming, and HQ's refusal of its hello.
  const hqLink = useAtomValue(hqMateLinkAtom(projectId));
  const linkRefusal = useAtomValue(hqMateLinkRefusalAtom(projectId));
  const linkWord = arrivalLink(mate, {
    link: hqLink,
    containerStatus: candidate?.service?.status,
    refusal: openBirth === undefined ? null : linkRefusal,
    nowMs: Date.now(),
  });
  const tryNow =
    linkKey === undefined || !linkWord.tryNow
      ? undefined
      : () => {
          if (!reviveFailed(failedServiceId)) void connect({ key: linkKey });
        };

  const offerChiefRegistration = chiefRegistrationOffered({
    project: project ?? undefined,
    own: ownChief,
    maySetUp: createOffer.kind === "allowed" && operations !== null && orgId !== null,
    mayObserve: projectCapabilities.operate,
    anotherPersonsChief: admissionRefusal?.chiefOwnerName !== undefined,
    ownershipAnswered,
  });
  const registerChief = async () => {
    if (!offerChiefRegistration || registeringChief || operations === null || orgId === null)
      return;
    const current = captureAccountLifetime();
    setRegisteringChief(true);
    setChiefError(null);
    try {
      await operations.run(
        { kind: "set-chief", orgId, projectId },
        { orgId, unobserved: HQ_UNFOLLOWED },
      );
      if (!current()) return;
      account?.retryDetail({ family: "hqMateReport", ownerId: projectId });
      readAgain();
      const key = link.key ?? candidate?.key;
      if (key !== undefined) void connect({ key });
    } catch (cause) {
      if (current()) setChiefError(failureWords(cause, "Chief could not be registered."));
    } finally {
      if (current()) setRegisteringChief(false);
    }
  };

  // What its container says of its own setup, in any browser (`/mate/setup.json`): read only
  // while its card is on screen and its setup is under way, and why where it can't be read.
  // A read that could not be its setup is read again by the person's Try again, or once what it
  // depends on changed: a redeploy (another environment), or its server seen restarting (its
  // health moving).
  const setupOrigin =
    !showingDeletion && arrival !== undefined ? candidate?.containerOrigin : undefined;
  const { failure: setupFailure } = useMateSetup(
    { projectId, origin: setupOrigin },
    `${link.environmentId ?? ""}|${containerHealth ?? ""}`,
  );
  // What its birth's notice reads beside its words: the steps this tab runs, while it holds them,
  // and why its setup can't be read.
  const lineProgress: ArrivalProgress = {
    ...(setupFailure === undefined ? {} : { setupFailure }),
    ...(made === undefined ? {} : { press: creationSubsteps(made) }),
  };

  const mateActions = useMateActions({ levels: NO_LEVELS, page: projectId });

  const deleteEntry =
    candidate === undefined || !mayRemoveMate(mateOffersOf(projectId))
      ? undefined
      : mateActions.actionsFor(candidate).entries.find((entry) => entry.id === "delete");
  const exitEntry =
    linkWord.exit === "entry"
      ? deleteEntry
      : openBirth === undefined
        ? undefined
        : mateActions.birthActionsFor(openBirth.id).find((entry) => entry.id === "delete");
  // Another organization has it: Zerops lists it no more, so HQ's own word of it is what its menu is.
  const movedEntry = mateActions.page.menu.entries.find((entry) => entry.id === "delete");
  const deleteMoved =
    movedEntry === undefined || "separator" in movedEntry || movedEntry.disabled === true
      ? undefined
      : movedEntry.onSelect;
  const removeEntry = exitEntry === undefined || "separator" in exitEntry ? undefined : exitEntry;

  const restartSetup = useRestartMate();
  const [retryingSetup, setRetryingSetup] = useState(false);
  const setupService = candidate?.service;
  const trySetupAgain =
    failedProcess === undefined || candidate === undefined || setupService === undefined
      ? undefined
      : () => {
          setRetryingSetup(true);
          setTrouble(null);
          void restartSetup({
            key: candidate.key,
            projectId,
            serviceId: setupService.id,
            status: setupService.status,
          })
            .catch((error: unknown) =>
              setTrouble({
                kind: "retry",
                attemptId: failedProcess.id,
                receipt: error instanceof MateRestartError ? error.receipt : undefined,
                details: failureWords(error, String(error)),
              }),
            )
            .finally(() => setRetryingSetup(false));
        };
  const failedReason =
    arrival?.kind !== "failed" || arrival.verb !== "try-again" || failedProcess === undefined
      ? undefined
      : setupFailureReason(
          mate.name,
          failedProcess.failReason,
          failureLog.lines.map((line) => line.text),
        );

  const [trouble, setTrouble] = useState<MateOperationRefusal | null>(null);

  const operationTrouble =
    trouble ??
    (mateActions.trouble === null
      ? null
      : {
          kind: "action" as const,
          details: mateActions.trouble,
        });

  const shown: MateComing | undefined = linkWord.refused ?? arrival;
  // The hand-over: the words turn into the conversation's own, and the header with them — its way
  // into Zerops and its actions arrive here, in place, so the route changes under an unchanged frame.
  // Any other Mate: its name over what its link waits for, or why it cannot be opened — nameless
  // where nothing names it, never a placeholder over its face; only its link's words say "This
  // Mate" then.
  const named = mate;
  // The minute clock its pose reads (`mateArriving`).
  const nowMs = useSecondsNowMs(
    page?.kind === "reaching" && reachabilityCountsDown(page.reachability),
  );
  // The same source-driven link voice as an existing conversation.
  const linkReachability =
    page?.kind === "reaching" || page?.kind === "unreachable"
      ? page.reachability
      : page?.kind === "up"
        ? (link.reachability ?? null)
        : null;
  const lastKnown = useLastKnownMateWords(projectId, named.name);
  const linkVoice = mateNoticeVoice({
    reachability: linkReachability,
    recovery,
    conversationShown: false,
    nowMs,
    mateName: named.name,
    lastKnown,
    operates: projectCapabilities.projectAccessKnown ? projectCapabilities.operate : undefined,
  });
  const arrivalWords = mateArrivalNotice({
    coming: shown,
    progress: lineProgress,
    failureReason: failedReason?.text,
    details: failedReason?.details,
    attemptId: failedProcess?.id,
    refusal: operationTrouble,
  });
  const view: MateEmptyComing | null =
    page !== undefined && shown !== undefined
      ? mate.name.length === 0
        ? null
        : {
            // Stopped, waiting on somebody or being deleted, its line stands under its name: no bar.
            ...(shown.kind === "coming" && shown.birth !== undefined && shown.step === undefined
              ? {
                  kind: shown.birth.attention ? "failed" : "coming",
                  headline: mate.name,
                }
              : { kind: shown.kind, step: shown.kind === "coming" ? shown.step : undefined }),
            since: setupClock ?? (shown.kind === "coming" ? shown.since : undefined),
            pressed: made !== undefined,
            sentence: arrivalWords.secondary,
            below: (
              <ComingBelow
                operationTrouble={operationTrouble}
                attemptId={failedProcess?.id}
                coming={shown}
                onRemove={
                  deletion?.kind !== "failed" && shown?.kind === "failed" && shown.verb === "remove"
                    ? removeEntry?.onSelect
                    : undefined
                }
                removeDisabled={removeEntry?.disabled}
                removeLabel={linkWord.exit === "birth" ? removeEntry?.label : undefined}
                {...(setupOrigin === undefined
                  ? {}
                  : { onSetupAgain: () => refreshMateSetup(setupOrigin) })}
                {...(failedReason === undefined
                  ? {}
                  : {
                      setupFailureDetails: {
                        details: failedReason.details,
                        status: failureLog.status,
                        process: failedProcess!,
                        projectUrl: mate.projectUrl,
                        retrying: retryingSetup,
                      },
                      onTryAgain: trySetupAgain,
                    })}
                progress={lineProgress}
              />
            ),
          }
      : page === undefined || page.kind === "coming"
        ? null
        : page.kind === "no-container"
          ? {
              kind: "unreachable",
              face: "sleep",
              headline: NO_CONTAINER_LINE,
              below: setUp.waiting ? null : setUp.press === undefined ? (
                <Button render={<Link to="/zerops" />} size="md" variant="primary">
                  Go to projects
                </Button>
              ) : (
                <>
                  {setUp.failure}
                  <Button disabled={setUp.busy} onClick={setUp.press} size="md" variant="primary">
                    {setUp.busy ? "Setting up…" : "Set up Mate"}
                  </Button>
                  {setUp.dialog}
                </>
              ),
            }
          : page.kind === "unreachable"
            ? {
                kind: "unreachable",
                severity: linkVoice.surface === "none" ? undefined : linkVoice.severity,
                face: "sleep",
                headline: projectUnavailable
                  ? recoveryNotice(recovery, named.name)?.headline
                  : page.reachability === null
                    ? (mateOpeningPhrase(page, { nowMs, mateName: named.name }).text ?? undefined)
                    : linkVoice.surface === "none"
                      ? undefined
                      : (linkVoice.headline ?? linkVoice.text ?? undefined),
                // From the source its headline came from: no machine's verdict, no link's line.
                sentence: projectUnavailable
                  ? recoveryNotice(recovery, named.name)?.secondary
                  : page.reachability === null || linkVoice.surface === "none"
                    ? undefined
                    : linkVoice.secondary,
                below: (
                  <MateOpeningLine
                    onTryNow={tryNow}
                    projects={<Link to="/zerops" />}
                    // Its verbs come with its words, from the one decision (`mateNoticeDecision`).
                    phrase={
                      projectUnavailable
                        ? { ...recoveryNotice(recovery, named.name)!, text: null }
                        : page.reachability === null || linkVoice.surface === "none"
                          ? {
                              ...mateOpeningPhrase(page, { nowMs, mateName: named.name }),
                              text: null,
                            }
                          : { text: null, actions: linkVoice.actions }
                    }
                    projectUrl={projectUnavailable ? undefined : mate.projectUrl}
                    details={
                      projectUnavailable || linkVoice.surface === "none"
                        ? undefined
                        : linkVoice.details
                    }
                  />
                ),
              }
            : {
                kind: "reaching",
                severity: linkVoice.surface === "none" ? undefined : linkVoice.severity,
                face: linkVoice.surface === "none" ? "idle" : linkVoice.face,
                headline:
                  linkVoice.surface === "none"
                    ? undefined
                    : (linkVoice.headline ?? linkVoice.text ?? undefined),
                sentence: linkVoice.surface === "none" ? undefined : linkVoice.secondary,
                restarting: linkVoice.surface !== "none" && linkVoice.restarting === true,
                restartLines: linkVoice.surface === "none" ? undefined : linkVoice.restartLines,
                below: (
                  <MateLinkLine
                    mateServiceId={mate.serviceId}
                    onTryNow={tryNow}
                    projectId={projectId}
                    projectUrl={projectUnavailable ? undefined : mate.projectUrl}
                    voice={
                      linkVoice.surface === "none" ? SILENT_STAGE : { ...linkVoice, text: null }
                    }
                  />
                ),
              };

  // Opening it, its link silent or saying just that: the opening stage stands until its
  // conversation takes its place — through its sign-in or stand-up being read, which that
  // conversation paints, never a view of the same words or nothing in between.
  const linkOnlyOpening =
    shown === undefined &&
    view?.kind === "reaching" &&
    empty.standUpFailure === undefined &&
    (linkVoice.surface === "none" || linkVoice.opening === true);

  // Its face: awake while it is linked, or while the page only waits on a container that runs —
  // not asleep for this page's own wait (`mateStageAwake`).
  const stageAwake = mateStageAwake({
    linked: environmentId !== null,
    arriving: shown !== undefined,
    speaks:
      page?.kind === "unreachable" ||
      page?.kind === "no-container" ||
      (linkVoice.surface !== "none" && linkVoice.surface !== "header" && stageSpeaks(linkVoice)),
    mate,
  });

  // An existing Mate's composer stands in its place while its link is made, as its conversation
  // will draw it: a switch here from a conversation keeps it on screen. A new Mate holds it back
  // for its stand-up; one that cannot be opened has nothing to write to.
  const standsInComposer =
    (opening.kind === "loading" ||
      opening.kind === "link" ||
      opening.kind === "starting-first-conversation" ||
      opening.kind === "ready") &&
    shown === undefined &&
    !settles &&
    page?.kind !== "unreachable" &&
    page?.kind !== "no-container";
  // What the Mate is on, as its menu row says it: its conversation's own once its conversations
  // are read, else HQ's last word of it.
  const standInSubject = liveActivity?.subject ?? toldActivity?.subject ?? null;
  // HQ says nothing was asked yet, and this person may ask: its question and its box stand from the
  // first frame where its draft will draw them.
  const nothingAsked =
    awaitsFirstWords &&
    threadRef === null &&
    standsInComposer &&
    !fromBirth &&
    !isChief &&
    shownMate !== null &&
    offer.write === true &&
    (opening.kind !== "link" || linkOnlyOpening);
  // Its app bar stands with the composer, as its conversation's header will draw it: a switch from
  // another conversation keeps a bar over the page from its first frame to the hand-over. Its
  // environment is the one its link opens, and until the link is made (a first visit in this tab)
  // the one the directory names for this project.
  const barEnvironment = useMemo(() => {
    if (environmentId !== null) return environmentId;
    for (const [listed, named] of directory) if (named?.projectId === projectId) return listed;
    return null;
  }, [directory, environmentId, projectId]);
  const watching = useMateWatching(barEnvironment);
  const barMate =
    standsInComposer && barEnvironment !== null ? zeropsMateAt(directory, barEnvironment) : null;
  const standInBar =
    barMate?.kind === "mate" &&
    barMate.mate.chief !== true &&
    !isChief &&
    barEnvironment !== null ? (
      <MateAppBarStandIn environmentId={barEnvironment} mate={barMate.mate} watching={watching} />
    ) : null;

  // A Mate whose key Zerops refused cannot connect until Zerops takes it or somebody hands it over (HQ's
  // `keyRefused`): its page says so, its hand-over the primary action for an owner or admin of the
  // organization (`handsOverMates`).
  const keyRefused =
    shown === undefined
      ? mateKeyRefused(
          projectPerson,
          named.name,
          handsOverMates(activeOrganization ?? undefined),
          candidate?.project.hq?.mate?.automated === true,
        )
      : null;
  const openHandOver = candidate === undefined ? undefined : mateActions.handOver(candidate);
  // Another organization has its project now: its page says what went and what stayed, and who may
  // delete it here.
  const movedSince = projectPerson?.elsewhereSince;
  const deletesMoved = handsOverMates(activeOrganization ?? undefined);
  const moved =
    movedSince === undefined
      ? null
      : mateMovedAwayWords({ mate: named.name, since: movedSince, deletes: deletesMoved });
  const movedAwayView =
    moved === null ? null : (
      <MateEmptyStateView
        mate={shownMate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
        coming={{
          kind: "unreachable",
          face: "sleep",
          severity: "info",
          headline: moved.headline,
          sentence: moved.sentence,
          below: deletesMoved ? (
            <Button
              disabled={deleteMoved === undefined}
              onClick={deleteMoved}
              size="md"
              variant="secondary"
            >
              Delete Mate
            </Button>
          ) : null,
        }}
      />
    );
  const keyRefusedView =
    keyRefused === null ? null : (
      <MateEmptyStateView
        mate={shownMate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
        coming={{
          kind: "unreachable",
          face: "sleep",
          severity: "danger",
          headline: keyRefused.headline,
          sentence: keyRefused.sentence,
          below: keyRefused.handOver ? (
            <Button
              disabled={openHandOver === undefined}
              onClick={openHandOver}
              size="md"
              variant="primary"
            >
              {HAND_OVER_VERB}
            </Button>
          ) : null,
        }}
      />
    );

  // What stands in the way of its conversation, whatever its link says.
  const closedView = movedAwayView ?? keyRefusedView;

  const chiefRefused =
    page?.kind === "unreachable" &&
    page.reachability?.kind === "refused-role" &&
    page.reachability.chiefOwnerName !== undefined;
  const chiefRegistration =
    offerChiefRegistration || registeringChief ? (
      <MateEmptyStateView
        mate={{ ...mate, name: project?.name ?? mate.name }}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
        coming={{
          kind: "unreachable",
          face: "sleep",
          headline: "Make this my Chief",
          sentence: chiefError ?? "Register this project as your Chief to open its conversation.",
          below: (
            <Button
              disabled={registeringChief}
              onClick={() => void registerChief()}
              size="md"
              variant="primary"
            >
              {registeringChief ? "Registering Chief…" : "Make this my Chief"}
            </Button>
          ),
        }}
      />
    ) : null;
  const showsDetailFailure =
    chiefRegistration === null &&
    closedView === null &&
    detailFailure !== null &&
    !projectUnavailable &&
    !chiefRefused;
  const route =
    showingDeletion || showsDetailFailure || chiefRegistration !== null || closedView !== null
      ? "blocked"
      : environmentId !== null && link.reachability?.kind === "ready" && page?.kind === "up"
        ? "linked"
        : page === undefined
          ? "loading"
          : "link";
  // A return to a conversation the page holds: it opens at once, its stage never waits.
  const conversationHeld = !fromBirth && detail !== null && detail.messages.length > 0;
  // An existing Mate whose conversation HQ names, nothing standing in its way: its route opens it
  // while its link is made.
  const ahead = useMemo(
    () =>
      hqMain === undefined ||
      birth.kind !== "none" ||
      fromBirth ||
      listedOnly ||
      shown !== undefined ||
      page?.kind === "coming" ||
      page?.kind === "no-container" ||
      page?.kind === "unreachable"
        ? null
        : (threadRef ??
          (environmentId === null || environmentId === hqMain.environmentId
            ? { environmentId: hqMain.environmentId, threadId: hqMain.threadId }
            : null)),
    [birth.kind, environmentId, fromBirth, hqMain, listedOnly, page?.kind, shown, threadRef],
  );
  const observed = {
    kind: "read",
    evidence: {
      route,
      project:
        conversationProject === undefined
          ? null
          : scopeProjectRef(conversationProject.environmentId, conversationProject.id),
      listed,
      thread: threadRef,
      detailReady: status === "live" || (!fromBirth && detail !== null),
      held: conversationHeld,
      ahead,
      emptyConversation: detail !== null && detail.messages.length === 0,
      named: namedThere,
      authSettled: empty.signInKnown,
      write: offer.write,
      signIn,
    },
  } as const;
  if (advanceMatePageOpening(opening, observed) !== opening) changeOpening(observed);

  const runOpening = useEffectEvent(async (stage: MatePageOpening, current: () => boolean) => {
    if (draftShown !== null) return;
    if (stage.kind === "starting-first-conversation") {
      if (pendingDraft.current?.stage !== stage) {
        pendingDraft.current = {
          stage,
          result: prepareDraft(stage.project, { destination: "prepare" }),
        };
      }
      const result = await pendingDraft.current.result;
      if (!current()) return;
      if (result === null) {
        // A conversation may have arrived while the draft was being prepared.
        const primary = resolvePrimaryConversation(
          readThreadShells().filter(
            (thread) => thread.environmentId === stage.project.environmentId,
          ),
        ).primary;
        if (primary === undefined) throw new Error("The first conversation could not be prepared.");
      }
      changeOpening({
        kind: "prepared",
        from: stage,
        draft:
          result === null
            ? null
            : {
                kind: "draft",
                id: result.draftId,
                thread: scopeThreadRef(stage.project.environmentId, result.threadId),
              },
      });
      return;
    }
    if (stage.kind !== "ready") return;
    // A draft stays under this page's address; a conversation the server holds takes its own.
    const place = readyConversationPlace(stage.conversation);
    const sourcePath = router.state.location.pathname;
    const destination =
      place.kind === "its-address" ? comingHandOverDestination(place.thread, task) : null;
    await Promise.all([
      destination === null ? undefined : router.preloadRoute(destination),
      chatViewReady(),
    ]);
    if (!current() || router.state.location.pathname !== sourcePath) return;
    const handOverId = fromBirth && destination !== null ? handingOver(place.thread) : undefined;
    try {
      takeMateConversation(
        projectId,
        place.kind === "in-place" ? place.thread : undefined,
      )?.(place.thread);
      if (place.kind === "in-place") setDraftShown(place.draftId);
      else if (destination !== null)
        await navigate({
          ...destination,
          ...(handOverId === undefined ? {} : { state: { mateHandOver: handOverId } }),
        });
    } finally {
      if (handOverId !== undefined && router.state.location.state.mateHandOver !== handOverId)
        useMateHandOver.getState().cancel(handOverId);
    }
  });
  useEffect(() => {
    if (opening.kind !== "starting-first-conversation" && opening.kind !== "ready") return;
    let current = true;
    void runOpening(opening, () => current).catch((error: unknown) => {
      if (current)
        changeOpening({
          kind: "failed",
          from: opening,
          words: failureWords(error, "The conversation could not be opened."),
        });
    });
    return () => {
      current = false;
    };
  }, [opening]);
  if (candidate !== undefined && deletion !== undefined && showingDeletion)
    return (
      <MateDeletionStage
        actions={mateActions}
        candidate={candidate}
        deletion={deletion}
        stage={deletionStage}
        failedContent={deletion.kind === "failed" ? view?.below : undefined}
        mate={{ ...mate, chief: isChief }}
        removeDisabled={retryingSetup}
      />
    );
  if (showsDetailFailure) {
    return <MateDetailFailure mate={mate} message={detailFailure.message} again={readAgain} />;
  }
  if (draftShown !== null) return <DraftConversation draftId={draftShown} />;
  return (
    // The person's Chief wears the product's mark here as in its conversation (`chief.ts`).
    <MateFaceAsMark.Provider value={isChief}>
      <MateComingFrame
        composer={
          chiefRegistration === null && closedView === null && standsInComposer ? (
            <ConversationFooterStandIn
              draft={draft}
              question={
                nothingAsked ? (
                  <MateQuestion
                    mate={{ ...shownMate, connected: true }}
                    question={mateQuestion(shownMate)}
                  />
                ) : undefined
              }
            />
          ) : null
        }
        bar={chiefRegistration === null && closedView === null ? standInBar : null}
        header={
          <MateComingHeader
            arriving={shown !== undefined && opening.kind === "link"}
            mate={{
              ...mate,
              name: chiefRegistration === null ? mate.name : (project?.name ?? mate.name),
              projectUrl: projectUnavailable ? undefined : mate.projectUrl,
              connected: stageAwake,
              chief: isChief,
            }}
            standsIn={standsInComposer ? { subject: standInSubject } : null}
          />
        }
      >
        {chiefRegistration ?? closedView ?? (
          <MatePageConversationStage
            opening={opening}
            name={named.name}
            mate={
              shownMate === null ? null : { ...shownMate, connected: stageAwake, chief: isChief }
            }
            refusal={linkVoice.surface === "none" ? undefined : linkVoice.refusal}
            empty={empty}
            offer={offer}
            focusOnArrival={made !== undefined}
            onRetry={() => {
              readAgain();
              if (environmentId !== null)
                mateFeeds?.retry({ family: "mateAgentAuth", environmentId, input: {} });
              changeOpening({ kind: "retry" });
            }}
            // Coming up, one bar stands through every step to its sign-in or its conversation.
            arrivalView={
              shown !== undefined || (opening.kind === "link" && !linkOnlyOpening) ? view : null
            }
            settles={settles}
            held={conversationHeld}
            nothingAsked={nothingAsked}
          />
        )}
      </MateComingFrame>
      {mateActions.dialogs}
    </MateFaceAsMark.Provider>
  );
}

/**
 * A Mate's own view around what it says: its header line over the place its empty conversation
 * will take — a New project's first Mate's before its project exists too, so the two paint one
 * frame across the hand-over between them.
 */
export function MateComingFrame({
  header,
  bar = null,
  composer = null,
  panel = null,
  panelTakesRow = false,
  children,
}: {
  readonly header: ReactNode;
  /**
   * Its Mate's app bar standing in (`MateAppBarStandIn`): then the header is the bar alone, across
   * it with its conversation's padding (`ChatView`), so the pill stands from the first frame where
   * the conversation's header draws it.
   */
  readonly bar?: ReactNode;
  /** What stands where its conversation's composer will (`ConversationFooterStandIn`). */
  readonly composer?: ReactNode;
  /**
   * Its conversation's right panel standing in beside it (`useConversationPanelStandIn`): the page
   * splits as the conversation will, from its first frame.
   */
  readonly panel?: ReactNode;
  /** The panel has the whole row, as the person left it: the column is there, no wider than nothing. */
  readonly panelTakesRow?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none md:h-dvh">
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Clipped across as the conversation's column is: a design taking the row leaves it none. */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col overflow-x-hidden bg-background text-foreground",
            panelTakesRow ? "w-0 flex-none" : "flex-1",
          )}
          data-zerops-surface="mate-coming-page"
        >
          <WorkspacePageHeader
            className={cn(
              "relative bg-toolbar text-toolbar-foreground",
              bar !== null && "pr-(--workspace-bar-end) pl-(--workspace-bar-start)",
            )}
            data-chat-header
          >
            {bar ?? header}
          </WorkspacePageHeader>
          <div className="relative flex min-h-0 flex-1 flex-col">
            {children}
            {composer}
          </div>
        </div>
        {panel}
      </div>
    </SidebarInset>
  );
}

/**
 * The header's line: the Mate's face and its name, and its project in Zerops — except while a new
 * Mate comes up, when the page waits on the Mate and the way into Zerops arrives with its
 * conversation's header.
 */
export function MateComingHeader({
  mate,
  standsIn = null,
  arriving = false,
  besidePanel = false,
}: {
  /** Its conversation's panel stands beside it, holding the layout controls (`MateComingFrame`). */
  readonly besidePanel?: boolean;
  /** A new Mate coming up: no way to its project yet. */
  readonly arriving?: boolean;
  readonly mate: Pick<
    ZeropsMateIdentity,
    "name" | "tint" | "shape" | "connected" | "arrivingUntil" | "chief"
  > & {
    readonly projectUrl: string | undefined;
  };
  /**
   * An existing Mate's conversation header, standing in until it connects: what the Mate is on
   * (its menu row's subject), a Chief's header menu and the panel toggles, each in its place and
   * inert, so the header stays as it is when the conversation takes over.
   */
  readonly standsIn?: { readonly subject: string | null } | null;
}) {
  return (
    <div className="@container/header-actions flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
      {/* The stage under it names the Mate, its face large: the header holds its place unnamed
          (the owner: the name up here while it is huge below is the same fact twice). */}
      <span className="min-w-0 flex-1" />
      <span className="flex size-4 shrink-0" />
      <div
        className={
          besidePanel
            ? "flex shrink-0 items-center justify-end gap-1 pr-0"
            : "flex shrink-0 items-center justify-end gap-1 pr-9.25 sm:pr-14.25"
        }
      >
        {standsIn === null || mate.chief !== true ? null : (
          <Button aria-label="More header actions" inert size="icon-sm" variant="sidebar">
            <EllipsisIcon />
          </Button>
        )}
        {mate.chief === true ? (
          // A Chief's way out is its organization, as its conversation's header offers it.
          <ChiefOverviewButton threadRef={null} />
        ) : arriving || mate.projectUrl === undefined ? null : (
          // It waits with the chat header's for the opening conversation (`index.css`).
          <ConversationOpeningWaits className="contents">
            <ZeropsProjectLink projectUrl={mate.projectUrl} />
          </ConversationOpeningWaits>
        )}
      </div>
      {standsIn === null || besidePanel ? null : <HeaderControlsStandIn />}
    </div>
  );
}

/**
 * A conversation header's own controls, the terminal's and the panel's toggles, where the
 * conversation's header draws them, inert. While an opening stage waits they wait with the rest of
 * the header (`ConversationOpeningWaits`) and arrive with the conversation: alone in an empty bar
 * they flashed as two stray buttons on every Mate opened (the owner, 2026-11-12).
 */
export function HeaderControlsStandIn() {
  return (
    <div
      className="absolute top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1 [-webkit-app-region:no-drag]"
      data-workspace-titlebar-controls
      inert
    >
      <ConversationOpeningWaits className="contents">
        <PanelLayoutControls
          liveAgentCount={0}
          onToggleRightPanel={nothing}
          onToggleTerminal={nothing}
          rightPanelAvailable
          rightPanelOpen={false}
          rightPanelShortcutLabel={null}
          terminalAvailable
          terminalOpen={false}
          terminalShortcutLabel={null}
        />
      </ConversationOpeningWaits>
    </div>
  );
}

const nothing = () => undefined;

/** The stage with nothing said on it: a link that is up, handing over to its conversation. */
const SILENT_STAGE: Exclude<MateVoice, { readonly surface: "none" }> = {
  surface: "stage",
  text: null,
  actions: [],
  processes: false,
};

/**
 * In the slot under the headline: nothing while it comes up, and for one that did not come, the
 * view's one verb: *Remove*, *Try again* where a press stopped at a step safe to ask again, or
 * *Go to projects* where the platform may have made it anyway.
 */
export function ComingBelow({
  coming,
  progress,
  removeDisabled = false,
  removeLabel = "Remove",
  onRemove,
  onTryAgain,
  onSetupAgain,
  ends,
  projects,
  setupFailureDetails,
  operationTrouble,
  attemptId,
  addCredit,
}: {
  readonly attemptId?: string | undefined;
  /** Where its organization's credit is added (`hqCreditUrl`), for a project refused for want of it. */
  readonly addCredit?: string | undefined;
  readonly operationTrouble?: MateOperationRefusal | null;
  readonly setupFailureDetails?: {
    readonly details: string;
    readonly status: string;
    readonly process: ActivityProcess;
    readonly projectUrl: string | undefined;
    readonly retrying: boolean;
  };
  readonly coming: MateComing | undefined;
  readonly progress: ArrivalProgress | undefined;
  readonly removeDisabled?: boolean | undefined;
  /** The word on its way out: *Remove*, or the birth's *Delete* where HQ offers that instead. */
  readonly removeLabel?: string | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly onTryAgain?: (() => void) | undefined;
  /** Reads its setup again, where the last read could not be it (`refreshMateSetup`). */
  readonly onSetupAgain?: () => void;
  /**
   * A creation that stopped before Zerops took it as far as this tab knows (`creationEnds`):
   * *Dismiss*, which takes it out of the menu — and, for an Add refused for certain, *Start over*
   * with its name to change.
   */
  readonly ends?:
    | { readonly onStartOver?: (() => void) | undefined; readonly onDismiss: () => void }
    | undefined;
  /** What *Go to projects* is: the router's link to the projects screen. */
  readonly projects?: ReactElement;
}): ReactNode {
  const verb =
    coming?.kind === "failed" && setupFailureDetails !== undefined ? (
      <>
        {onTryAgain === undefined ? null : (
          <Button
            variant="primary"
            size="md"
            disabled={setupFailureDetails.retrying}
            onClick={onTryAgain}
          >
            Try again
          </Button>
        )}
        {onRemove === undefined ? null : (
          <Button
            size={onTryAgain === undefined ? "md" : "sm"}
            disabled={removeDisabled || setupFailureDetails.retrying}
            onClick={onRemove}
            variant={onTryAgain === undefined ? "primary" : "ghost-muted"}
          >
            Remove
          </Button>
        )}
      </>
    ) : coming?.kind === "failed" ? (
      coming.verb === "remove" && onRemove !== undefined ? (
        <Button variant="primary" size="md" disabled={removeDisabled} onClick={onRemove}>
          {removeLabel}
        </Button>
      ) : coming.verb === "try-again" && onTryAgain !== undefined ? (
        <>
          <Button variant="primary" size="md" onClick={onTryAgain}>
            {MATE_STAND_UP_RETRY_LABEL}
          </Button>
          {ends?.onStartOver === undefined ? null : (
            <Button size="sm" onClick={ends.onStartOver} variant="ghost-muted">
              Start over
            </Button>
          )}
          {ends === undefined ? null : (
            <Button size="sm" onClick={ends.onDismiss} variant="ghost-muted">
              Dismiss
            </Button>
          )}
        </>
      ) : coming.verb === "add-credit" && addCredit !== undefined ? (
        <>
          <Button
            variant="primary"
            size="md"
            render={<a href={addCredit} rel="noreferrer" target="_blank" />}
          >
            Top up in HQ
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
          {/* Credit may come from another tab, another device or before a reload: *Try again*
              stands beside the way to HQ for as long as the refusal does. */}
          {onTryAgain === undefined ? null : (
            <Button variant="ghost-muted" size="sm" onClick={onTryAgain}>
              {MATE_STAND_UP_RETRY_LABEL}
            </Button>
          )}
          {ends?.onStartOver === undefined ? null : (
            <Button size="sm" onClick={ends.onStartOver} variant="ghost-muted">
              Start over
            </Button>
          )}
          {ends === undefined ? null : (
            <Button size="sm" onClick={ends.onDismiss} variant="ghost-muted">
              Dismiss
            </Button>
          )}
        </>
      ) : coming.verb === "go-to-projects" && projects !== undefined ? (
        <>
          <Button variant="primary" size="md" render={projects}>
            Go to projects
          </Button>
          {ends === undefined ? null : (
            <Button size="sm" onClick={ends.onDismiss} variant="ghost-muted">
              Dismiss
            </Button>
          )}
        </>
      ) : coming.verb === null && ends !== undefined ? (
        // Nothing to send again: an Add starts over, its name there to change.
        <>
          {ends.onStartOver === undefined ? null : (
            <Button variant="primary" size="md" onClick={ends.onStartOver}>
              Start over
            </Button>
          )}
          <Button
            size={ends.onStartOver === undefined ? "md" : "sm"}
            onClick={ends.onDismiss}
            variant={ends.onStartOver === undefined ? "primary" : "ghost-muted"}
          >
            Dismiss
          </Button>
        </>
      ) : null
    ) : null;
  // What the steps leave to read whole, under them and over the way on — each step keeps one line:
  // a stop's reason (one Zerops may have made says it in the sentence).
  const copy = mateArrivalNotice({
    coming,
    progress,
    refusal: operationTrouble,
    attemptId,
    details: setupFailureDetails?.details,
  });
  // Its setup that could not be read, while it comes up: why, and *Try again*, which reads it again.
  const setupFailure = coming?.kind === "coming" ? progress?.setupFailure : undefined;
  const read = setupFailure === undefined ? null : { text: SETUP_FAILURE_WORDS[setupFailure] };
  const setupVerb =
    setupFailure !== undefined && onSetupAgain !== undefined ? (
      <Button variant="primary" size="md" onClick={onSetupAgain}>
        Try again
      </Button>
    ) : null;
  const acts = verb ?? setupVerb;
  if (
    acts === null &&
    read === null &&
    copy.details === undefined &&
    setupFailureDetails === undefined
  ) {
    return null;
  }
  // Under the steps, where nothing is read yet: a stop, and *Try again* taking it back, never move
  // the rows they stand under.
  return (
    <div
      className="flex flex-col gap-5.5"
      data-zerops-surface={
        coming?.kind === "failed" ? "mate-coming-failed" : "mate-coming-progress"
      }
    >
      {setupFailureDetails === undefined && copy.details === undefined ? null : (
        <FailureDetails align="center">
          {copy.details === undefined ? null : <FailureWords words={copy.details} />}
          {setupFailureDetails?.status === "loading" ? (
            <Loading count={3} label="The setup log" shape="lines" />
          ) : null}
          {setupFailureDetails?.status === "error" ? (
            <Failure cause="The setup log couldn't be read." size="line" />
          ) : null}
          {/* The whole process stays in Platform: a quiet link inside the details, never a
              second primary beside the way on. */}
          {setupFailureDetails?.projectUrl === undefined ? null : (
            <Button
              render={<a href={setupFailureDetails.projectUrl} target="_blank" rel="noreferrer" />}
              size="sm"
              variant="link"
            >
              Open the process in Platform
              <ArrowUpRightIcon aria-hidden="true" />
            </Button>
          )}
        </FailureDetails>
      )}
      {/* Under the steps: what they leave to read whole (a stop's reason, a registration not
          finished) over the one way on. */}
      <div className="flex flex-col items-center gap-3">
        {read === null ? null : (
          <p
            className="text-center text-body leading-4.75 text-pretty text-muted-foreground"
            data-press-note=""
          >
            {read.text}
          </p>
        )}
        {acts === null ? null : <div className={ARRIVAL_ACTS_CLASS}>{acts}</div>}
      </div>
    </div>
  );
}

/** What a birth's notice reads beside its words. */
export interface ArrivalProgress {
  /** Why its setup can't be read (`useMateSetup`). */
  readonly setupFailure?: MateSetupFailure | undefined;
  /** The steps this tab runs for it, while it holds them (`creationSubsteps`). */
  readonly press?: ReadonlyArray<ArrivalSubstep> | undefined;
}
