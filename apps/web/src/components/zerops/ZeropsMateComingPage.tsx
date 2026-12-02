import type { MateContainerLevel } from "@t3tools/client-runtime/zerops/mateState";
import { useClientSettings } from "~/hooks/useSettings";
import { useMateRecovery } from "~/zerops/useMateRecovery";
import { useHqMateRefusal } from "~/zerops/useHqMateRefusal";
import {
  birthPress,
  mateDeletionOfProject,
  operationFailureDetails,
  recoveryNotice,
  type MateDeletion,
} from "@t3tools/client-runtime/data";
import { ConversationOpeningWaits } from "../chat/ConversationOpeningStage";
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
  setupFailure as setupFailureProjection,
  setupFailureLogQuery,
  setupFailureReason,
} from "@t3tools/client-runtime/data";
import type { ActivityProcess } from "@t3tools/client-runtime/zerops/activity/dto";
import { birthFaceOf } from "@t3tools/client-runtime/zerops/hq";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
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
 * (`MateEmptyStateView`, the "Arrival" board's Direction A) — saying it is coming up, how long is
 * left, and the Mate's own steps in the slot as one progress row (`arrivalSteps`). A Mate that did
 * not come says so, with the page's *Remove*; a step past its cap, with its *Keep waiting*. Once
 * it is up — connected, its main conversation and the agents' sign-in read — the words hand over
 * in place: the face wakes, "Connect your AI provider" takes the headline's place and the sign-in
 * takes the steps' (`ZeropsAgentSignIn`). Then the conversation takes the route, painting that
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
import { useProjectCapabilities, useRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useMateOffers, useOrgOffers } from "~/zerops/useHqOffers";
import { mayRemoveMate, NO_CONTAINER_LINE } from "./ZeropsProjectRow.logic";
import {
  comingDeletionStage,
  comingHandOverDestination,
  type ComingDeletionStage,
} from "./ZeropsMateComingPage.logic";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { useOwnChief } from "~/zerops/ownChief";
import { ChiefOverviewButton } from "./chief/ChiefOverviewButton";
import { MateFaceAsMark } from "./primitives";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  assignCandidateMateTints,
  nameUnderApp,
  readZeropsMembership,
  resolvePrimaryConversation,
  type ZeropsMateFace,
  readMateFace,
} from "@t3tools/client-runtime/zerops";
import type { SharedBirth } from "@t3tools/client-runtime/data";
import { applyProjectCreationVerdict } from "@t3tools/client-runtime/zerops/candidates";
import {
  reachabilityCountsDown,
  type MateVoice,
} from "@t3tools/client-runtime/zerops/environments";
import {
  birthRuntimesFacts,
  type BirthLineProgress,
} from "@t3tools/client-runtime/zerops/birthProgress";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { stageSpeaks } from "~/zerops/mateOpeningStage";
import { ConversationFooterStandIn } from "./ConversationFooterStandIn";
import { LadderFilm } from "./ladderFilm";
import { useLadderFilmVisit } from "./ladderFilm/visit";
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
import { useAccountEnvironments, useConnectMate } from "~/zerops/accountEnvironments";
import {
  firstBuildState,
  LISTING_CATCH_UP_MS,
  listingLacksCreation,
  mateConnectKey,
  mateConversationEnvironment,
  mateFeedReadsAtom,
  type MateComing,
  type MateComingInput,
} from "@t3tools/client-runtime/data";
import { mateOpeningPhrase } from "~/zerops/mateComing";
import {
  mateStageAwake,
  zeropsMateAt,
  zeropsMateIdentityOf,
  type ZeropsMateIdentity,
} from "~/zerops/mateIdentities";
import { readMateMemory, rememberedMateOf } from "~/zerops/mateIdentityMemory";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { takeMateConversation } from "~/zerops/mateOpening";
import {
  ARRIVAL_PACE_MS,
  arrivalLink,
  arrivalRow,
  arrivalSteps,
  onSetupClock,
  SETUP_FAILURE_WORDS,
  type ArrivalSubstep,
  arrivalOffer,
} from "~/zerops/mateArrival";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { MATE_STAND_UP_RETRY_LABEL } from "~/zerops/mateStandUp";
import { useCreations } from "~/zerops/creations";
import { useMateHandOver } from "~/zerops/newMate";
import {
  comingPlanned,
  creationSubsteps,
  madeOf,
  newProjectProgress,
} from "~/zerops/newProjectBirth";
import {
  mateNoticeVoice,
  mateArrivalNotice,
  type MateOperationRefusal,
} from "~/zerops/mateNoticeVoice";
import { useProjectActivity } from "~/zerops/activity/useProjectActivity";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import {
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
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { MatePageConversationStage } from "./MatePageConversationStage";
import { useUsualAgent } from "~/zerops/useUsualAgent";
import { useZeropsBirthProgress } from "~/zerops/useZeropsBirthProgress";
import {
  useHeldZeropsDetailCandidates,
  useZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { useProjectCreations } from "~/zerops/useProjectCreations";
import { useProjectServices } from "~/zerops/ZeropsAccountData";
import { MateRestartError } from "~/zerops/mateRestartRefusal";
import { useRestartMate, useReviveFailedMate } from "~/zerops/mateRestart";
import { refreshMateSetup, useMateSetup } from "~/zerops/useMateSetup";
import { useMateActions } from "./mateActions/useMateActions";
import type { MateSetup, MateSetupFailure } from "@t3tools/client-runtime/zerops/mateSetup";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { handsOverMates } from "@t3tools/shared/zeropsRoles";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { MateDetailFailure } from "./MateDetailFailure";
import { useMateDetailRead } from "~/zerops/accountEnvironments";
import { ARRIVAL_ACTS_CLASS, MateLinkLine, MateOpeningLine } from "./MateLinkLine";
import { ZeropsProjectLink } from "./ZeropsProjectLink";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { HAND_OVER_VERB, mateKeyRefused } from "~/zerops/mateHandOver.logic";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { PanelLayoutControls } from "../chat/PanelLayoutControls";
import { EllipsisIcon } from "lucide-react";
import { useZeropsThreadActivity } from "~/zerops/useZeropsAgentActivity";
import { useComposerDraftStore } from "~/composerDraftStore";
import { Progress } from "../ui/progress";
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

/** The coming page does not read a server version for its actions. */
const NO_VERSIONS: ReadonlyMap<string, string> = new Map();
/** No container levels: this page's menu verbs are its birth's and Delete, neither a level's. */
const NO_LEVELS: ReadonlyMap<string, MateContainerLevel> = new Map();

/** The slate face a Mate wears where nobody picked one. */
const NO_FACE: ZeropsMateFace = { tint: "slate", shape: "squircle" };

const NO_SETUP_FAILURE = Atom.make<ActivityProcess | undefined>(undefined);

const EMPTY_SHELL_STATUS =
  Atom.make<import("@t3tools/client-runtime/state/shell").EnvironmentShellStatus>("empty");

export function ZeropsMateComingPage({
  projectId,
  task,
}: {
  readonly projectId: string;
  /** The task whose card the conversation it hands over to opens at (`?task=`). */
  readonly task?: string | undefined;
}) {
  const { open, readyProjectIds } = useSharedBirthState();
  const birth = open.find((entry) => entry.projectId === projectId);
  // A setup under way shows its progress, step by step, whoever runs it — HQ too; only one HQ
  // stopped is the birth's own card, with what it needs (the owner, 2026-11-12: "it used to have
  // like a nice progress screen"; 2026-11-20: "not the progress for the full time?"). One whose
  // container is in trouble is the Mate's own page, with its own verbs.
  if (birth !== undefined && sharedBirthPresentation(birth).stopped)
    return <SharedBirthStage birth={birth} />;
  return (
    <ExistingMateComingPage
      projectId={projectId}
      birthId={birth?.id}
      birthReady={readyProjectIds.includes(projectId)}
      birthStartedAt={birth?.startedAt}
      press={birth === undefined ? undefined : birthPress(birth)}
      task={task}
    />
  );
}

/** A birth's own detail reads the same progress and actions as its row on every device. */
export function SharedBirthStage({
  birth,
  film,
}: {
  readonly birth: SharedBirth;
  readonly film?: ReactNode;
}) {
  const actions = useMateActions({ serverVersions: NO_VERSIONS, levels: NO_LEVELS });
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
  const { attention } = presentation;
  const failure = birth.deletion === undefined ? birth.failure : birth.deletion.failure;
  const zeropsAnswer = failure === undefined ? null : operationFailureDetails(failure);
  const birthBelow = (withoutDelete: boolean) => (
    <div className="flex flex-wrap justify-center gap-2">
      {zeropsAnswer === null ? null : (
        <FailureDetails align="center">{zeropsAnswer}</FailureDetails>
      )}
      {birth.adopted === true && presentation.actions.includes("delete") ? (
        <p className="w-full">
          Delete removes the identified Mate key and imported service. The project and its existing
          services stay.
        </p>
      ) : null}
      {!withoutDelete && actions.trouble !== null ? (
        <p className="w-full">{actions.trouble}</p>
      ) : null}
      {actions.birthActionsFor(birth.id).map((action) =>
        "separator" in action || (withoutDelete && action.id === "delete") ? null : (
          <Button
            disabled={action.disabled}
            key={action.id}
            onClick={action.onSelect}
            variant={action.variant === "destructive" ? "destructive-ghost" : "primary"}
          >
            {action.label}
          </Button>
        ),
      )}
    </div>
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
    <MateComingFrame header={<MateComingHeader mate={{ ...mate, projectUrl: undefined }} />}>
      <MateEmptyStateView
        coming={{
          kind: attention ? "failed" : "coming",
          headline: mate.name,
          sentence: presentation.line,
          severity: attention ? "attention" : "info",
          below:
            presentation.stopped || film == null ? (
              birthBelow(false)
            ) : (
              <>
                <ComingBelow
                  coming={undefined}
                  film={film}
                  mate={mate}
                  nowMs={undefined}
                  progress={undefined}
                />
                {birthBelow(false)}
              </>
            ),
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
      : actions
          .actionsFor(candidate, readZeropsMembership(candidate.project))
          .entries.find((entry) => entry.id === stage.action);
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
  birthId,
  birthReady,
  birthStartedAt,
  press,
  task,
}: {
  readonly projectId: string;
  /** The task whose card the conversation it hands over to opens at (`?task=`). */
  readonly task: string | undefined;
  /** Its open birth at HQ, whose offers are its page's way out while HQ refuses its link. */
  readonly birthId: string | undefined;
  readonly birthReady: boolean;
  /** When HQ accepted its open birth: the setup's one clock, from HQ's run through the hello. */
  readonly birthStartedAt: number | undefined;
  /**
   * HQ's open birth brings its container up (`birthPress`): through its steps and while no
   * container is listed yet, it is being brought up.
   */
  readonly press: MateComingInput["press"];
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // The birth's start, kept while this page stands: HQ ends the birth at the Mate's hello, and the
  // conversation still opens after it on the same clock.
  const [setupClock, setSetupClock] = useState(birthStartedAt);
  if (birthStartedAt !== undefined && birthStartedAt !== setupClock) setSetupClock(birthStartedAt);
  const navigate = useNavigate();
  const router = useRouter();
  const ladderFilmVisit = useLadderFilmVisit();
  const prepareDraft = useNewThreadHandler();
  const pendingDraft = useRef<{
    readonly stage: MatePageOpening;
    readonly result: ReturnType<typeof prepareDraft>;
  } | null>(null);
  const mateFeeds = useAtomValue(mateFeedReadsAtom);
  const { activeOrganization, user } = useZeropsSession();
  const viewer = user?.id;
  // Which agent this project's other Mates use, read while it comes up: its sign-in is ready in it.
  useUsualAgent(projectId);
  const { listing, wholeForPerson, refresh: rereadListing } = useZeropsDetailCandidates();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const listed = held.rows.find((candidate) => candidate.project.id === projectId);
  const account = useAccountDataOptional();
  const project = useAtomValue(listedProjectAtom(projectId));
  const ownershipAnswered = useAtomValue(hqMateAnsweredAtom(projectId));
  const operations = useAccountOperationsOptional();
  const maySetUpChief = useRoleOffers().setUpChief;
  const projectCapabilities = useProjectCapabilities(projectId);
  const mateOffersOf = useMateOffers();
  const createOffer = useOrgOffers()("create_app");
  const [registeringChief, setRegisteringChief] = useState(false);
  const [chiefError, setChiefError] = useState<string | null>(null);
  // Seen and never opened: HQ's verdict for the person (`person.entry`).
  const listedOnly = useAtomValue(shownMateVisibilityAtom(projectId)) === "listed";
  const { services } = useProjectServices(projectId);
  // The New project or the Add this tab made whose Mate this is, while the tab holds it.
  const creations = useCreations();
  const made = useMemo(
    () => (birthReady ? undefined : madeOf(creations, projectId)),
    [birthReady, creations, projectId],
  );
  // The platform's verdict on its creation, read while it may still be refused (H20).
  const verdicts = useProjectCreations(listed === undefined ? [] : [listed]);
  const candidate = useMemo(
    () =>
      listed === undefined
        ? undefined
        : applyProjectCreationVerdict(listed, verdicts.get(projectId)),
    [listed, projectId, verdicts],
  );
  const deletion = candidate === undefined ? undefined : mateDeletionOfProject(candidate.project);
  const deletionStage = comingDeletionStage(deletion, mayRemoveMate(mateOffersOf(projectId)));
  const showingDeletion = deletionStage.takesPage;
  // Made here, and not connected since: its press is over and its container on its way.
  const creation = candidate?.group === "connected" ? undefined : made;
  const { health } = useZeropsContainers();
  const containerHealth = candidate === undefined ? undefined : health.get(candidate.key);
  // Made here and still not listed a minute on: its organization's projects are read once more —
  // a deletion the socket pushed leaves the listing's time at its last full read.
  const unlisted = creation !== undefined && listed === undefined;
  // From the press of Create or Add.
  const madeAt = creation?.startedAt;
  const reread = useRef(false);
  useEffect(() => {
    if (!unlisted || madeAt === undefined || reread.current) return;
    const timer = setTimeout(
      () => {
        reread.current = true;
        rereadListing();
      },
      Math.max(0, madeAt + LISTING_CATCH_UP_MS + 1_000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [madeAt, rereadListing, unlisted]);
  // Made here, and gone before it ever connected: a whole listing read well after lacks it.
  const listingLacksIt =
    creation !== undefined &&
    listingLacksCreation({
      listed: listed !== undefined,
      complete: held.complete,
      listedAtMs: listing.state === "known" ? listing.asOf.atMs : undefined,
      madeAtMs: creation.startedAt,
    });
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
  const { processes: firstBuildProcesses } = useProjectActivity(firstBuilding ? projectId : null);
  // A press of it in another browser, as HQ holds it: the container can still be coming up.
  const orgId = useAccountOrgId();
  const failedProcess = useProjection(
    setupFailureProjection,
    orgId === null || (creation === undefined && !firstBuilding)
      ? null
      : { orgId, projectId, serviceId: candidate?.service?.id },
    NO_SETUP_FAILURE,
  );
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
  const tints = useMemo(() => assignCandidateMateTints(held.rows), [held.rows]);
  const mate = useMemo((): ZeropsMateIdentity => {
    const connected = candidate?.group === "connected";
    const body = candidate === undefined ? undefined : zeropsMateIdentityOf(candidate, tints);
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
      // Listed before HQ places it: no application to cut its name under, but its creation knows
      // it, so its name is its own all along.
      if (readZeropsMembership(candidate.project).groupId !== undefined || app === undefined)
        return listed;
      // Its headline keeps saying where it comes up: the listing knows no application yet.
      return {
        ...listed,
        name: nameUnderApp(candidate.project.name, app),
        project: listed.project ?? app,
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
    tints,
    viewer,
    hqStructure,
    hqAnswered,
  ]);
  // Who its stage draws: nobody while nothing names it — the face's seat held empty, never a face
  // its name's arrival replaces.
  const shownMate = mate.name === "" ? null : mate;
  const isChief = mate.chief === true || ownChief === projectId;

  // Up: its main conversation, read live, and its agents' sign-in — what the conversation paints
  // first, painted here first. Its environment is the one its machine opens, or its row's once
  // connected. This page keeps a Mate's conversations current only while it is open: one started
  // elsewhere is the main chat HQ names for this project — only ever in the environment its own
  // link opens, so its address never lands on another Mate's conversation.
  const environmentId = mateConversationEnvironment(link, candidate);
  const threads = useThreadShells();
  const hqMain = useHqMainChats()(projectId);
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
  const detail = useThreadDetail(threadRef);
  const projects = useProjects();
  const conversationProject = projects.find((project) => project.environmentId === environmentId);
  const fromBirth = setupClock !== undefined || made !== undefined;
  // The Mate on screen: its socket goes first, though this path names no environment.
  usePreferredConnection(showingDeletion ? null : environmentId);
  const shellStatus = useAtomValue(
    environmentId === null
      ? EMPTY_SHELL_STATUS
      : Atom.map(environmentShell.stateValueAtom(environmentId), (state) => state.status),
  );
  const { coming, page, arrival, projectUnavailable } = mateArrival({
    press,
    candidate,
    setUpFailed: made?.failed?.reason,
    nowMs: Date.now(),
    created: made !== undefined,
    madeAt: made?.startedAt,
    listingLacksIt,
    link,
    setupFailure: failedProcess,
    firstBuild: firstBuilding
      ? firstBuildState(firstBuildProcesses, candidate?.service?.id)
      : undefined,
    listing: { complete: held.complete, wholeForPerson, lacksCreation: listingLacksIt },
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
  // On screen, it holds the screen's lease while the view stands (A9).
  const { failure: detailFailure, again: readAgain } = useMateDetailRead(projectId);
  const environments = useAccountEnvironments();
  useEffect(() => {
    if (environments === null) return;
    environments.setOnScreen(projectId);
    return () => environments.setOnScreen(null);
  }, [environments, projectId]);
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
    refusal: linkRefusal,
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
    maySetUp:
      maySetUpChief && createOffer.kind === "allowed" && operations !== null && orgId !== null,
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
      account?.retryDetail({ family: "hqMate", ownerId: projectId });
      readAgain();
      const key = link.key ?? candidate?.key;
      if (key !== undefined) void connect({ key });
    } catch (cause) {
      if (current())
        setChiefError(cause instanceof Error ? cause.message : "Chief could not be registered.");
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
  const { setup, failure: setupFailure } = useMateSetup(
    { projectId, origin: setupOrigin },
    `${link.environmentId ?? ""}|${containerHealth ?? ""}`,
  );
  // What it brings, named before its project lists them: its creation's, until the project's own
  // read or its setup answers.
  const planned = useMemo(() => comingPlanned(made), [made]);
  const madeSince = made?.startedAt;
  // How far it has got, as the projects page's card draws it.
  const progress = useZeropsBirthProgress(
    candidate === undefined && made === undefined
      ? null
      : {
          candidate: candidate ?? {
            key: projectId,
            project: {
              id: projectId,
              name: mate.name,
              status: "NEW",
              ...(madeSince === undefined ? {} : { created: new Date(madeSince).toISOString() }),
            },
            group: "provisioning",
          },
          health: containerHealth,
          connecting: candidate?.connection?.phase === "connecting",
          runtimes: birthRuntimesFacts({
            planned: planned.runtimes,
            setup: setup?.runtimes,
            services,
          }),
        },
    coming?.kind === "failed",
  );
  // A New project's first Mate: the project's own steps stay before the Mate's, done, as its view
  // drew them before the platform took the Mate's project — one line, one clock, from the press.
  // Made here, the steps this tab runs stay under the project's row until the hand-over.
  // Its running step and its sentence count on its row's clock: from the first press — the
  // creation's, which this tab holds from Create or Add until it connects, so the clock reads the
  // same across the hand-over (run 2, 2026-10-16: 0:05, then 0:00 at the hand-over).
  const setupSince = made?.startedAt;
  // The steps this tab runs, as the creation's view drew them.
  const pressSteps = made === undefined ? undefined : creationSubsteps(made);
  // The row's clock is the setup's where a birth stands — this tab's creation, else HQ's birth,
  // the whole way from HQ's run to the conversation (each step's own start restarted it at every
  // step, 2026-11-25) — and none otherwise: the row then counts the step under way
  // (`arrivalRow`), never the birth's start the progress carries (a restarting Mate's page read
  // 559 h, 2026-11-20).
  const birthSince = setupSince ?? setupClock;
  const lineProgress: ArrivalProgress | undefined =
    progress === null
      ? undefined
      : {
          ...onSetupClock(
            withoutBirthStart(
              made === undefined || made.adds !== undefined
                ? progress.progress
                : newProjectProgress(made, progress.progress, progress.nowMs),
            ),
            birthSince,
          ),
          ...(setup === undefined ? {} : { setup }),
          ...(setupFailure === undefined ? {} : { setupFailure }),
          ...(pressSteps === undefined ? {} : { press: pressSteps }),
          ...(empty.agentReady ? { agentReady: true } : {}),
          ...(linkWord.refused === null ? {} : { linkRefused: true }),
        };

  const mateActions = useMateActions({ serverVersions: NO_VERSIONS, levels: NO_LEVELS });

  const deleteEntry =
    candidate === undefined || !mayRemoveMate(mateOffersOf(projectId))
      ? undefined
      : mateActions
          .actionsFor(candidate, readZeropsMembership(candidate.project))
          .entries.find((entry) => entry.id === "delete");
  const exitEntry =
    linkWord.exit === "entry"
      ? deleteEntry
      : birthId === undefined
        ? undefined
        : mateActions.birthActionsFor(birthId).find((entry) => entry.id === "delete");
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
                details: error instanceof Error ? error.message : String(error),
              }),
            )
            .finally(() => setRetryingSetup(false));
        };
  const failedReason =
    arrival?.kind !== "failed" || failedProcess === undefined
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
  const filmInSlot =
    ladderFilmVisit !== undefined &&
    (opening.kind === "link" ||
      opening.kind === "loading" ||
      opening.kind === "starting-first-conversation") &&
    shown?.kind !== "failed" &&
    page?.kind !== "unreachable" &&
    page?.kind !== "no-container";
  const view: MateEmptyComing | null =
    (page !== undefined && shown !== undefined) || filmInSlot
      ? mate.name.length === 0 && !filmInSlot
        ? null
        : {
            kind: shown?.kind ?? "coming",
            pressed: made !== undefined,
            sentence: arrivalWords.secondary,
            below: (
              <ComingBelow
                operationTrouble={operationTrouble}
                attemptId={failedProcess?.id}
                coming={shown}
                film={filmInSlot ? <LadderFilm /> : undefined}
                mate={mate}
                nowMs={progress?.nowMs}
                onRemove={deletion?.kind === "failed" ? undefined : removeEntry?.onSelect}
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
              below: (
                <Button render={<Link to="/zerops" />} size="md" variant="primary">
                  Go to projects
                </Button>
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
    ladderFilmVisit === undefined &&
    (opening.kind === "loading" || opening.kind === "link" || opening.kind === "ready") &&
    shown === undefined &&
    page?.kind !== "unreachable" &&
    page?.kind !== "no-container";
  // What the Mate is on, as its menu row says it: its conversation's own once its conversations
  // are read, else HQ's last word of it.
  const standInSubject = liveActivity?.subject ?? toldActivity?.subject ?? null;

  // A Mate whose key Zerops refused cannot connect until somebody hands it over (HQ's
  // `keyRefused`): its page says so, its hand-over the primary action for an owner or admin of the
  // organization (`handsOverMates`).
  const keyRefused =
    shown === undefined
      ? mateKeyRefused(projectPerson, named.name, handsOverMates(activeOrganization ?? undefined))
      : null;
  const openHandOver = candidate === undefined ? undefined : mateActions.handOver(candidate);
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
    keyRefusedView === null &&
    detailFailure !== null &&
    !projectUnavailable &&
    !chiefRefused;
  const route =
    showingDeletion || showsDetailFailure || chiefRegistration !== null || keyRefusedView !== null
      ? "blocked"
      : environmentId !== null && link.reachability?.kind === "ready" && page?.kind === "up"
        ? "linked"
        : page === undefined
          ? "loading"
          : "link";
  const observed = {
    kind: "read",
    evidence: {
      route,
      project:
        conversationProject === undefined
          ? null
          : scopeProjectRef(conversationProject.environmentId, conversationProject.id),
      shellLive: shellStatus === "live",
      thread: threadRef,
      detailReady: status === "live" || (!fromBirth && detail !== null),
      emptyConversation: detail !== null && detail.messages.length === 0,
      named: namedThere,
      authSettled: empty.signInKnown,
      write: offer.write,
      signIn,
    },
  } as const;
  if (advanceMatePageOpening(opening, observed) !== opening) changeOpening(observed);

  const runOpening = useEffectEvent(async (stage: MatePageOpening, current: () => boolean) => {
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
    const conversation = stage.conversation;
    const sourcePath = router.state.location.pathname;
    const destination =
      conversation.kind === "existing"
        ? comingHandOverDestination(conversation.thread, task)
        : { to: "/draft/$draftId" as const, params: { draftId: conversation.id }, replace: true };
    await Promise.all([router.preloadRoute(destination), chatViewReady()]);
    if (!current() || router.state.location.pathname !== sourcePath) return;
    const handOverId =
      fromBirth && conversation.kind === "existing" ? handingOver(conversation.thread) : undefined;
    try {
      takeMateConversation(projectId)?.(conversation.thread);
      await navigate({
        ...destination,
        ...(handOverId === undefined && ladderFilmVisit === undefined
          ? {}
          : { state: { mateHandOver: handOverId, ladderFilmVisit } }),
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
          words: error instanceof Error ? error.message : "The conversation could not be opened.",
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
  return (
    // The person's Chief wears the product's mark here as in its conversation (`chief.ts`).
    <MateFaceAsMark.Provider value={isChief}>
      <MateComingFrame
        composer={
          chiefRegistration === null && keyRefusedView === null && standsInComposer ? (
            <ConversationFooterStandIn draft={draft} />
          ) : null
        }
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
        {chiefRegistration ?? keyRefusedView ?? (
          <MatePageConversationStage
            opening={opening}
            name={named.name}
            mate={shownMate === null ? null : { ...shownMate, connected: stageAwake }}
            activity={liveActivity ?? toldActivity}
            timestampFormat={timestampFormat}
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
            arrivalView={filmInSlot || (opening.kind === "link" && !linkOnlyOpening) ? view : null}
            showQuestion={ladderFilmVisit !== undefined && opening.kind === "ready"}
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
  composer = null,
  panel = null,
  children,
}: {
  readonly header: ReactNode;
  /** What stands where its conversation's composer will (`ConversationFooterStandIn`). */
  readonly composer?: ReactNode;
  /**
   * Its conversation's right panel standing in beside it (`useConversationPanelStandIn`): the page
   * splits as the conversation will, from its first frame.
   */
  readonly panel?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none md:h-dvh">
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground"
          data-zerops-surface="mate-coming-page"
        >
          <WorkspacePageHeader
            className="relative bg-toolbar text-toolbar-foreground"
            data-chat-header
          >
            {header}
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
   * (its menu row's subject), the header's menu and the panel toggles, each in its place and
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
        {standsIn === null ? null : (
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
 * The sentence under the headline while it comes up: how long is left, measured from the press;
 * one that did not come, why.
 */
/**
 * In the slot while it comes up: the Mate's own steps (`arrivalSteps`) as one progress row whose
 * words replace themselves in place (`arrivalRow`) — and under it, for one that did not come, the view's one verb: *Remove*, *Try again* where a press
 * stopped at a step safe to ask again, or *Go to projects* where the platform may have made it
 * anyway.
 */
export function ComingBelow({
  coming,
  film,
  progress,
  nowMs,
  mate,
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
  /** What plays in the arrival's slot while the new project's Mate comes up. */
  readonly film?: ReactNode;
  readonly progress: ArrivalProgress | undefined;
  readonly nowMs: number | undefined;
  readonly mate: Pick<ZeropsMateIdentity, "name" | "project">;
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
  // The stopped row names the step it stopped on.
  const row =
    progress === undefined || nowMs === undefined
      ? null
      : arrivalRow(arrivalSteps(progress, mate), progress.steps, progress.startedAt);
  const renderSurface =
    film == null
      ? undefined
      : (meter: ReactNode) => (
          <Card
            className="overflow-hidden rounded-none border-x-0 has-[[data-slot=meter]]:border-t-0 @min-[720px]/arrival-film:rounded-sheet @min-[720px]/arrival-film:border-x"
            variant="flat"
          >
            {meter}
            {film}
          </Card>
        );
  const steps =
    row === null ? (
      (renderSurface?.(null) ?? null)
    ) : (
      // The slot centres its words; the row's own read from its start edge.
      <div className="w-full text-start">
        <Progress
          at={row.at}
          endedAtMs={row.endedAtMs}
          identity={attemptId ?? ""}
          label={`${mate.name} coming up`}
          nowMs={nowMs}
          // The waits have different lengths, so elapsed time paces the bar.
          paceMs={ARRIVAL_PACE_MS}
          renderSurface={renderSurface}
          startedAtMs={row.startedAtMs}
          steps={row.steps}
          view={
            row.state === "failed"
              ? { state: "failed", cause: `${row.steps[row.at] ?? mate.name} didn't finish.` }
              : row.state === "done"
                ? { state: "done", result: row.steps[row.at] ?? "" }
                : undefined
          }
        />
      </div>
    );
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
            size="sm"
            disabled={removeDisabled || setupFailureDetails.retrying}
            onClick={onRemove}
            variant="secondary"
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
            <Button size="sm" onClick={ends.onStartOver} variant="secondary">
              Start over
            </Button>
          )}
          {ends === undefined ? null : (
            <Button size="sm" onClick={ends.onDismiss} variant="ghost">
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
            Add credit in HQ
          </Button>
          {/* Credit may come from another tab, another device or before a reload: *Try again*
              stands beside the way to HQ for as long as the refusal does. */}
          {onTryAgain === undefined ? null : (
            <Button variant="secondary" size="sm" onClick={onTryAgain}>
              {MATE_STAND_UP_RETRY_LABEL}
            </Button>
          )}
          {ends?.onStartOver === undefined ? null : (
            <Button size="sm" onClick={ends.onStartOver} variant="secondary">
              Start over
            </Button>
          )}
          {ends === undefined ? null : (
            <Button size="sm" onClick={ends.onDismiss} variant="ghost">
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
            <Button size="sm" onClick={ends.onDismiss} variant="ghost">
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
          <Button size="sm" onClick={ends.onDismiss} variant="ghost">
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
    return steps === null ? null : (
      <div
        className={renderSurface === undefined ? undefined : "@container/arrival-film"}
        data-arrival-film={renderSurface === undefined ? undefined : ""}
        data-zerops-surface="mate-coming-progress"
      >
        {steps}
      </div>
    );
  }
  // Under the steps, where nothing is read yet: a stop, and *Try again* taking it back, never move
  // the rows they stand under.
  return (
    <div
      className={
        renderSurface === undefined
          ? "flex flex-col gap-5.5"
          : "@container/arrival-film flex flex-col gap-5.5"
      }
      data-arrival-film={renderSurface === undefined ? undefined : ""}
      data-zerops-surface={
        coming?.kind === "failed" ? "mate-coming-failed" : "mate-coming-progress"
      }
    >
      {steps}
      {setupFailureDetails === undefined && copy.details === undefined ? null : (
        <FailureDetails align="center">
          {copy.details === undefined ? null : <FailureWords words={copy.details} />}
          {setupFailureDetails?.status === "loading" ? (
            <Loading count={3} label="The setup log" shape="lines" />
          ) : null}
          {setupFailureDetails?.status === "error" ? (
            <Failure
              cause="The setup log couldn't be read. Open the process in Platform."
              size="line"
            />
          ) : null}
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
        {acts === null && setupFailureDetails?.projectUrl === undefined ? null : (
          <div className={ARRIVAL_ACTS_CLASS}>
            {acts}
            {setupFailureDetails?.projectUrl === undefined ? null : (
              <Button
                render={
                  <a href={setupFailureDetails.projectUrl} target="_blank" rel="noreferrer" />
                }
                size="md"
                variant="primary"
              >
                Open the process in Platform
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** What the arrival's steps read: the birth's line, with what the Mate's own setup says. */
export type ArrivalProgress = BirthLineProgress & {
  readonly setup?: MateSetup | undefined;
  /** Why its setup can't be read (`useMateSetup`). */
  readonly setupFailure?: MateSetupFailure | undefined;
  /** The steps this tab runs for it, while it holds them (`creationSubsteps`). */
  readonly press?: ReadonlyArray<ArrivalSubstep> | undefined;
  /** It runs on an agent that needs no sign-in, ready (`MateEmptyState.agentReady`). */
  readonly agentReady?: boolean | undefined;
  /** HQ refused its hello (`arrivalLink`). */
  readonly linkRefused?: boolean | undefined;
};

/** A birth's line without the start it derives (`governingStartedAt`), which is no run's clock. */
function withoutBirthStart({
  startedAt: _birthStart,
  ...line
}: BirthLineProgress): BirthLineProgress {
  return line;
}
