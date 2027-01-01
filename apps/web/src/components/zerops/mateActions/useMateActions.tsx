import { readMateLink } from "~/zerops/accountEnvironments";
import { MateRestartError } from "~/zerops/mateRestartRefusal";
import {
  appEnvironments,
  hqOperationOf,
  type RepositoryPressRead,
  mateDeletionOfProject,
  mateGoing,
  type MateDeletion,
  operationFailureDetails,
  type AppEnvironmentsRead,
  pressNote,
  projectPressRefused,
} from "@t3tools/client-runtime/data";
import { mateServicesRead, orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { NO_MATE_ROWS, rowAppId, rowFace, rowName } from "~/zerops/mateRowFallback";
import { matePageOffers } from "~/components/settingsNext/mates/mates.logic";
/**
 * What can be done to a Mate, from wherever a Mate is listed.
 *
 * Nine verbs — *Start*, *Stop*, *Restart*, *Rename Mate*, *Change face…*,
 * *Hand over this Mate*, *Change project or role*, *Leave the project*,
 * *Delete {name}…* — and the server's version under them. Most lived inside
 * the projects screen's own row menu, wired to that page's state, so a
 * project's own page listed its Mates and could do nothing to any of them.
 *
 * None of them needs that page. They need the active organization, the
 * account's operations, the account's registry and the org's member list — all
 * context, all reachable from any surface. So they live here, once, in the
 * same shape as `useEnableRoute`: the writes, the busy
 * key, the trouble, the menu entries, and the dialogs the caller mounts.
 *
 * What is deliberately **not** here: *Open*, *Set up a Mate*, *Enable* and
 * *Remove*. Those are about connecting a container and provisioning a project
 * — the projects screen's own job, and its own state. A Mate's page opens a
 * Mate by being its conversation.
 *
 * *Delete {name}…* takes a working Mate off Zerops, its environment whole
 * (*Remove* takes only a project whose creation the platform failed); the last
 * Mate of a project the person may delete whole offers the Mate alone or the
 * whole project, in the project's own Delete (`deletionOffer`). Its
 * dialog stays open while the platform answers and says why it refused; once
 * it accepts, nothing this browser remembers of the Mate is left to paint on
 * a reload, its row reads *Deleting…* on every device until HQ releases it
 * (`mateDeletionOf`), and a viewer who was in its conversation is taken to the
 * next Mate of its project, or to the projects.
 *
 * *Rename Mate* sends the full name to HQ. The Mate takes that name once HQ confirms it in Zerops.
 * *Change face…* writes the Mate's face to HQ, where every surface reads it from, where HQ's rule
 * lets them: its dialog open until HQ answers, a refusal said there.
 * *Stop* stops the Mate's whole project, its computer and every service beside it, once the person
 * confirms what it ends; *Start* brings the project back whole.
 */
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  buildCanonicalGroupTree,
  hasMate,
  rankZeropsCandidateForListing,
  readZeropsMembership,
  renamedProjectName,
  type ZeropsMateFace,
} from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { heldOf } from "@t3tools/client-runtime/zerops/hq";
import { matePress, mateStartOwner } from "@t3tools/client-runtime/data/mateState";
import type { MateContainerLevel } from "@t3tools/client-runtime/zerops/environments";
import { useRouter } from "@tanstack/react-router";
import {
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { appLazy } from "~/lib/appChunks";

import {
  mateBirthMenuOffers,
  mateMenuOffers,
  stopAsked,
  type MateMenuIntent,
  type MateMenuOffer,
} from "./mateMenu.logic";
import { useMateStates } from "./useMateStates";
import type { HqMoveTo, HqMoveServices } from "@t3tools/shared/hqOffers";
import { formatMateFace } from "@t3tools/shared/mateFaces";
import { useMateOffers } from "~/zerops/useHqOffers";
import { useAccountDataOptional, useDetailDemand } from "~/zerops/ZeropsAccountData";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { ZeropsMenuEntry } from "../ZeropsProjectMenu";
import { mateDeletionInFlightWords } from "../ZeropsDeleteMateDialog.logic";
import { mateDeletionLine } from "../SidebarMateRow.logic";
import {
  deletionOffer,
  deletionProjectOf,
  keptWithoutMate,
  mateDeletionStart,
  type DeletionBecomes,
  type DeletionProject,
} from "../deletion.logic";
import {
  adoptedBirthDeleteBody,
  openBirthLeft,
  deleteMateServiceCount,
  deleteMateWords,
  deleteMovedMateWords,
  landingAfterDelete,
} from "../ZeropsDeleteMateDialog.logic";
import { emptyApplications } from "../projects/emptyApps.logic";
import { validateBotName } from "../ZeropsEnvironmentCreationDialog.logic";
import {
  moveAwaitsPlacement,
  moveChoices,
  movePlacementOf,
  type MoveStart,
  type MovePlacement,
} from "../ZeropsMoveToGroupDialog.logic";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import {
  initialStream,
  organizationMembers,
  shownHqProjectPeopleAtom,
  shownMateVisibilitiesAtom,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import { handOverCandidates, isLiveChief } from "~/zerops/mateHandOver.logic";
import { hqNavigationAtom } from "~/state/zerops";
import { useProjectDialog } from "~/zerops/inventoryContext";
import { useOfficialHq } from "~/zerops/accountHq";
import { captureAccountLifetime } from "~/zerops/accountLifetime";
import { setBellMate, useMateBells } from "~/zerops/bellMates";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import {
  useCandidateHolding,
  useTakenBotNames,
  useHeldZeropsDetailCandidates,
  usePageMate,
  useZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { mateMovedAwaySince } from "@t3tools/client-runtime/zerops/movedAway";
import { useRestartMate } from "~/zerops/mateRestart";
import { Atom } from "effect/reactivity";
import { useProjection } from "~/zerops/ZeropsAccountData";
import { useAccountOperations } from "~/zerops/accountOperations";
import { mateStageWrite } from "~/zerops/useMainPreviewUpdate";
import { pressTrouble, submitZeropsWrite, writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { appBirthsOf, sharedBirthsAtom } from "@t3tools/client-runtime/data";
import { useBirthActions } from "~/zerops/useBirthActions";
import { useSharedBirths } from "~/zerops/sharedBirths";
import { ZeropsOperationEndDialog } from "../ZeropsOperationEnd";
import { mateOperationEndTargetName } from "../ZeropsOperationEnd.logic";
import { noticeDoor } from "~/lib/notices";
import {
  pressOn,
  ownTrouble,
  pressWhy,
  hqWritesAway,
  UNREAD_PRESS,
  type ProjectPress,
} from "@t3tools/client-runtime/data";

const UNANSWERED = Atom.make<ProjectPress>(UNREAD_PRESS);
const NOT_AWAY = Atom.make<string | null>(null);

/** Which Mate a dialog is about, and which dialog it is. */
type MateDialog =
  | { readonly kind: "restart"; readonly candidate: ZeropsCandidatePresentation }
  | { readonly kind: "stop"; readonly candidate: ZeropsCandidatePresentation }
  /** The End HQ offers on its waiting operation `id` of `operationKind`. */
  | {
      readonly kind: "end-operation";
      readonly candidate: ZeropsCandidatePresentation;
      readonly id: string;
      readonly operationKind: string;
    }
  | { readonly kind: "rename"; readonly candidate: ZeropsCandidatePresentation }
  | {
      readonly kind: "face";
      readonly candidate: ZeropsCandidatePresentation;
      /** Saved or let go: it closes the way a dialog does, over the face it leaves. */
      readonly closing?: true;
    }
  | { readonly kind: "assign"; readonly candidate: ZeropsCandidatePresentation }
  | { readonly kind: "access"; readonly candidate: ZeropsCandidatePresentation }
  /** Where it may go is HQ's answer as the move opened (`move-offers`), never listed ahead. */
  | {
      readonly kind: "move";
      readonly candidate: ZeropsCandidatePresentation;
      readonly moveTo?: HqMoveTo;
      readonly services?: HqMoveServices;
      readonly refused?: import("@t3tools/shared/hqOffers").HqMoveRefusals;
      readonly reading?: boolean;
      readonly readError?: string;
      readonly retryRead?: boolean;
      /** HQ refused a start from this placement as changed: no press until navigation shows another. */
      readonly heldChanged?: HeldChanged;
    }
  | {
      readonly kind: "delete";
      readonly candidate: ZeropsCandidatePresentation;
      readonly birth?: true;
    };

/** HQ's `held_changed` answer to a move: what it said, and the placement it refused. */
interface HeldChanged {
  readonly said: string;
  readonly from: MovePlacement;
}

/**
 * Where a dialog's press stands — Delete's or Hand over's: the platform answering
 * it, or why it refused. One dialog is open at a time, and opening one starts it unpressed.
 */
interface DialogPress {
  readonly pending: boolean;
  readonly error: string | null;
}

/** HQ's refusal of a move whose project it holds elsewhere than the person reviewed. */
/** The actions' dialogs load the first time each is asked for. */
const RestartMateConfirmation = appLazy(() =>
  import("./MateVerbConfirmation").then((module) => ({ default: module.RestartMateConfirmation })),
);
const StopMateConfirmation = appLazy(() =>
  import("./MateVerbConfirmation").then((module) => ({ default: module.StopMateConfirmation })),
);
const ZeropsAssignMateDialog = appLazy(() =>
  import("../ZeropsAssignMateDialog").then((module) => ({
    default: module.ZeropsAssignMateDialog,
  })),
);
const ZeropsChangeFaceDialog = appLazy(() =>
  import("../ZeropsChangeFaceDialog").then((module) => ({
    default: module.ZeropsChangeFaceDialog,
  })),
);
const ZeropsDeleteDialog = appLazy(() =>
  import("../ZeropsDeleteDialog").then((module) => ({
    default: module.ZeropsDeleteDialog,
  })),
);
const ZeropsMoveToGroupDialog = appLazy(() =>
  import("../ZeropsMoveToGroupDialog").then((module) => ({
    default: module.ZeropsMoveToGroupDialog,
  })),
);
const ZeropsRenameDialog = appLazy(() =>
  import("../ZeropsRenameDialog").then((module) => ({ default: module.ZeropsRenameDialog })),
);
const ZeropsProjectAccessDialog = appLazy(() =>
  import("../ZeropsProjectAccessDialog").then((module) => ({
    default: module.ZeropsProjectAccessDialog,
  })),
);

const HELD_CHANGED = "held_changed";
/** A move HQ refused as `held_changed`: the dialog reads where it may go again. */
class MoveHeldChanged extends Error {}
const SERVICES_UNREAD = Atom.make(false);

const faceIntent = (orgId: string, projectId: string, face: string) =>
  ({ kind: "update-mate-face", orgId, projectId, face }) as const;
const NO_FACE_PRESS = Atom.make<RepositoryPressRead | null>(null);
/** What the face dialog says of its project's last face save (`progressOf`). */
function faceWords(progress: RepositoryPressRead | null): DialogPress {
  switch (progress?.stage) {
    case "sending":
      return { pending: true, error: null };
    case "refused":
      return {
        pending: false,
        error:
          progress.reason ??
          (progress.taken ? "This face couldn't be saved." : "This face wasn't sent. Try again."),
      };
    case "unconfirmed":
      return {
        pending: false,
        error:
          progress.next === undefined
            ? "The face may be saved. Check it before changing it again."
            : (progress.next ?? "Check whether this face is saved."),
      };
    default:
      return { pending: false, error: null };
  }
}
const EMPTY_ENVIRONMENTS: AppEnvironmentsRead = {
  environments: undefined,
  unread: [],
  jobsWhole: false,
};
const NO_DELETE_ENVIRONMENTS = Atom.make(EMPTY_ENVIRONMENTS);
const UNPRESSED: DialogPress = { pending: false, error: null };
const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

interface MateMenuActions {
  readonly setupOnly: boolean;
  readonly entries: ReadonlyArray<ZeropsMenuEntry>;
}

const NO_MENU: MateMenuActions = { setupOnly: false, entries: [] };

/** One message for a project retained by a Mate deletion. */
export function tellKept(
  project: DeletionProject,
  where: DeletionBecomes,
  openGit: (appId: string) => void,
) {
  if (where.place === "gone") return;
  noticeDoor.add({
    type: "info",
    title: project.name,
    description: where.line,
    ...(where.place === "git"
      ? { actionProps: { children: "Open its code", onClick: () => openGit(project.appId) } }
      : {}),
  });
}

/** The Mate a page is about (`MateActionsInput.page`), from HQ's word until its own reads answer. */
interface PageMate {
  /** Its row, once a read of its project answered. */
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly menu: MateMenuActions;
  /** Its project or its container is still being read. */
  readonly unread: boolean;
  /** Whether this person may edit its record is still being read. */
  readonly recordUnread: boolean;
}

export interface MateActions {
  readonly page: PageMate;
  /** The menu entries for one Mate: the verbs its state offers (`mateState`), and its version. */
  readonly actionsFor: (candidate: ZeropsCandidatePresentation) => MateMenuActions;
  readonly birthActionsFor: (birthId: string) => ReadonlyArray<ZeropsMenuEntry>;
  readonly start: (candidate: ZeropsCandidatePresentation) => void;
  /** Mounted once by the caller: rename, hand over, move. */
  readonly dialogs: ReactNode;
  /**
   * Opens the Mate's hand-over, for a surface that places the verb itself (a Mate whose key Zerops
   * refused): `undefined` where HQ does not say this person may hand it over.
   */
  readonly handOver: (candidate: ZeropsCandidatePresentation) => (() => void) | undefined;
  /** Which Mate has a write in flight, so its own row says so and takes no second press. */
  readonly busyKey: string | null;
  /** Why the last write failed; `null` when none did. */
  readonly trouble: string | null;
  /**
   * A Mate's deletion pressed from another surface's own delete dialog (a Stage's Remove, whose
   * Stage goes with its own Mate): the start, and where its press stands.
   */
  readonly deleteMate: (candidate: ZeropsCandidatePresentation) => void;
  readonly deletePress: { readonly pending: boolean; readonly error: string | null };
}

/**
 * The read a caller already holds, handed over rather than taken again here; without it, the
 * account's containers (`useZeropsContainers`).
 */
interface MateActionsInput {
  /** `candidate.key →` its container machine's level, from `useZeropsContainers`. */
  readonly levels?: ReadonlyMap<string, MateContainerLevel>;
  /** The project of the Mate a page is about, which the listing may not have read yet. */
  readonly page?: string;
}

export function useMateActions(input?: MateActionsInput): MateActions {
  const containers = useZeropsContainers();
  const levels = input?.levels ?? containers.levels;
  const { activeOrganization, user } = useZeropsSession();
  const operations = useAccountOperations();
  const hq = useOfficialHq();
  const bells = useMateBells();
  const atomRegistry = useContext(RegistryContext);
  const births = useSharedBirths();
  const birthActions = useBirthActions();
  const { refresh } = useZeropsDetailCandidates();
  const page = usePageMate(input?.page);
  const candidates = useHeldZeropsDetailCandidates(input?.page);
  const stateOf = useMateStates(levels, input?.page);
  const mateRows = useProjection(orgMateRows, activeOrganization?.id ?? null, NO_MATE_ROWS);
  const router = useRouter();
  const openMate = useOpenMate();
  const [press, setPress] = useState<DialogPress>(UNPRESSED);
  const [deletingBirth, setDeletingBirth] = useState<
    Extract<MateMenuIntent, { kind: "delete-birth" }>["birth"] | null
  >(null);
  const [endingBirth, setEndingBirth] = useState<
    Extract<MateMenuIntent, { kind: "end-birth" }>["birth"] | null
  >(null);
  // What became of the press of its Delete stands in the dialog still open.
  const deletingNow = births.find((birth) => birth.id === deletingBirth?.birthId);
  // A dialog holds its Mate's project as it opened: it closes once the grant withholds it.
  // Another organization's is lost to Zerops here for good, and its deletion is HQ's alone.
  const [dialog, setDialog, captureDialogReply] = useProjectDialog((open: MateDialog) =>
    mateMovedAwaySince(open.candidate) === undefined ? open.candidate.project.id : undefined,
  );
  const deleteAppId =
    dialog?.kind === "delete" ? rowAppId(mateRows, dialog.candidate.project.id) : undefined;
  const dialogAct =
    dialog?.kind === "rename"
      ? "mate_rename"
      : dialog?.kind === "stop"
        ? "mate_stop"
        : dialog?.kind === "restart"
          ? "mate_restart"
          : dialog?.kind === "assign"
            ? "mate_handover"
            : dialog?.kind === "delete"
              ? "mate_deletion"
              : dialog?.kind === "move"
                ? "project_move"
                : undefined;
  const dialogAnswer = useProjection(
    pressOn,
    !activeOrganization || !dialog || !dialogAct
      ? null
      : {
          orgId: activeOrganization.id,
          projectId: dialog.candidate.project.id,
          act: dialogAct,
          ...(dialogAct === "mate_restart" ? { serviceId: dialog.candidate.service?.id } : {}),
        },
    UNANSWERED,
  );
  const dialogHeld = pressWhy(dialogAnswer);
  // Refused after its answer was lost: the dialog still open says so.
  const dialogNote = projectPressRefused(dialogAnswer) ?? null;
  const detach = useProjection(
    pressOn,
    !activeOrganization || dialog?.kind !== "move"
      ? null
      : { orgId: activeOrganization.id, projectId: dialog.candidate.project.id, act: "detach" },
    UNANSWERED,
  );
  const mayDetach = detach.kind === "offered";
  const deleteEnvironments = useProjection(
    appEnvironments,
    activeOrganization === null || deleteAppId === undefined
      ? null
      : { orgId: activeOrganization.id, appId: deleteAppId },
    NO_DELETE_ENVIRONMENTS,
  );
  const facePress = faceWords(
    useAtomValue(
      dialog?.kind === "face" && activeOrganization !== null
        ? operations.progressOf(faceIntent(activeOrganization.id, dialog.candidate.project.id, ""))
        : NO_FACE_PRESS,
    ),
  );
  const [writingKey, setBusyKey] = useState<string | null>(null);
  // A page's Mate gets its row's key when its reads answer: a write pressed before that stays its own.
  const busyKey =
    writingKey !== null && writingKey === input?.page ? (page.mate?.key ?? writingKey) : writingKey;
  const [trouble, setTrouble] = useState<string | null>(null);
  const writing = useRef(new Set<string>());
  const choiceRead = useRef({ orgId: activeOrganization?.id, attempt: 0 });
  useEffect(() => {
    if (choiceRead.current.orgId === activeOrganization?.id) return;
    choiceRead.current = { orgId: activeOrganization?.id, attempt: choiceRead.current.attempt + 1 };
  }, [activeOrganization?.id]);
  // The same preference the projects screen's sort control writes — the
  // "move to" dialog's group choices should read the way the person set up
  // their own list, not a fixed order of their own.
  const projectOrder = useProjectOrderOptions();
  // What its deletion takes is counted from its project's whole services, asked for while the dialog is open.
  const deleting = dialog?.kind === "delete" ? dialog.candidate.project.id : null;
  const deletingHolding = useCandidateHolding(deleting ?? undefined);
  const deletingRead = useProjection(
    mateServicesRead,
    activeOrganization === null || deleting === null
      ? null
      : { orgId: activeOrganization.id, projectId: deleting },
    SERVICES_UNREAD,
  );

  const hqStructure = useAtomValue(hqNavigationAtom);
  const projectPeople = useAtomValue(shownHqProjectPeopleAtom);
  // Whether each Mate opens for the person, as HQ says it (`person.entry`); one not judged yet
  // is absent.
  const visibilities = useAtomValue(
    shownMateVisibilitiesAtom(candidates.map((candidate) => candidate.project.id).join(",")),
  );
  // An application HQ holds with no project is one too: a Mate may be moved into it, as the
  // projects page draws it (F29: a birth cut before its Mate was attached leaves its one empty).
  const groupTree = useMemo(
    () =>
      buildCanonicalGroupTree(candidates, {
        rank: rankZeropsCandidateForListing,
        ...projectOrder,
        apps: emptyApplications(hqStructure, activeOrganization?.id),
      }),
    [activeOrganization?.id, candidates, hqStructure, projectOrder],
  );
  const taken = useTakenBotNames();
  /** What is offered of each project and of the organization: drawn here, decided from Zerops roles. */
  const mateOffersOf = useMateOffers();
  /**
   * What a Mate's Delete offers (`deletionOffer`), from HQ's structure of the project it stands in:
   * the Mate alone, or — the last Mate of a project the person may delete whole — the choice.
   */
  const deletionOfferFor = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      const structure = hqStructure.orgId === activeOrganization?.id ? hqStructure.structure : null;
      const groupId = rowAppId(mateRows, candidate.project.id);
      const operation = structure?.apps.find(({ id }) => id === groupId)?.operation;
      const project = deletionProjectOf(
        structure,
        groupId,
        hqOperationOf(operation, "app_deletion"),
        groupId === deleteAppId ? deleteEnvironments : EMPTY_ENVIRONMENTS,
        appBirthsOf(births, groupId),
      );
      return {
        project,
        offer: deletionOffer({
          mate: {
            projectId: candidate.project.id,
            name: rowName(mateRows, candidate.project.id),
            ...(mateMovedAwaySince(candidate) === undefined ? {} : { elsewhere: true as const }),
          },
          project,
        }),
      };
    },
    [activeOrganization?.id, births, deleteAppId, deleteEnvironments, hqStructure, mateRows],
  );
  /**
   * Where a Mate may be moved, as HQ answered when the move opened (`moveTo`) and as it offers its
   * leaving (`detach`): each application listed, a new one, or none.
   */
  const moveChoicesFor = useCallback(
    (moveTo: HqMoveTo, refused?: import("@t3tools/shared/hqOffers").HqMoveRefusals) => {
      return moveChoices({
        moveTo,
        refused,
        detach: mayDetach,
        apps: groupTree.groups.map(({ group }) => ({ id: group.groupId, name: group.name })),
      });
    },
    [groupTree.groups, mayDetach],
  );
  const askMoveOffers = useAccountDataOptional()?.moveOffers;
  const askMove = useCallback(
    (
      candidate: ZeropsCandidatePresentation,
      /** HQ's refusal that has the destinations read again, said while they are. */
      heldChanged?: HeldChanged,
    ) => {
      const isCurrent = captureAccountLifetime();
      const attempt = ++choiceRead.current.attempt;
      setPress(heldChanged === undefined ? UNPRESSED : { pending: false, error: heldChanged.said });
      const stale = heldChanged === undefined ? {} : { heldChanged };
      setDialog({ kind: "move", candidate, reading: true, ...stale });
      const replyToDialog = captureDialogReply();
      const settle = (
        answer: Pick<
          Extract<MateDialog, { kind: "move" }>,
          "moveTo" | "refused" | "services" | "readError" | "retryRead"
        >,
      ) => {
        if (!isCurrent() || attempt !== choiceRead.current.attempt) return;
        replyToDialog({ kind: "move", candidate, ...stale, ...answer });
      };
      if (askMoveOffers === undefined) {
        settle({ readError: "Couldn't read where it can move.", retryRead: true });
        return;
      }
      askMoveOffers(candidate.project.id).then(
        (offers) => settle(offers),
        (fault: unknown) =>
          settle({ readError: zeropsErrorMessage(fault), retryRead: !definitiveRefusal(fault) }),
      );
    },
    [askMoveOffers, setDialog, captureDialogReply],
  );
  const account = useAccountDataOptional();
  // Whom a Mate may be handed to: the organization's members as Zerops answers the person's own
  // read, demanded while its picker is open. HQ alone decides who may hand over, and to whom.
  const handingOver = dialog?.kind === "assign" ? activeOrganization : null;
  useDetailDemand("organizationMembers", undefined, handingOver?.id ?? null);
  const members = useProjection(
    organizationMembers,
    handingOver === null ? null : { orgId: handingOver.id, clientId: handingOver.id },
    UNREAD_MEMBERS,
  );

  /** One write, with its busy key and its refusal, wherever it came from. */
  const write = useCallback(
    async (
      key: string,
      run: () => Promise<unknown>,
      after?: () => void,
      refused?: (reason: string, cause: unknown) => void,
    ) => {
      if (activeOrganization === null) return;
      const isCurrent = captureAccountLifetime();
      if (!isCurrent() || writing.current.has(key)) return;
      writing.current.add(key);
      setBusyKey(key);
      setTrouble(null);
      try {
        await run();
        if (isCurrent()) after?.();
      } catch (cause) {
        if (isCurrent()) {
          const reason = zeropsErrorMessage(cause);
          setTrouble(ownTrouble(reason) ?? null);
          refused?.(reason, cause);
        }
      } finally {
        writing.current.delete(key);
        if (isCurrent()) setBusyKey(null);
      }
    },
    [activeOrganization],
  );

  const pressProject = useCallback(
    async (
      projectId: string,
      press:
        | { readonly kind: "start-mate-stop" | "start-mate-start" }
        | { readonly kind: "start-mate-rename"; readonly name: string },
    ) => {
      if (activeOrganization === null) return;
      const orgId = activeOrganization.id;
      // A repeated press after a lost answer asks about the first operation (`press`).
      const { progress, evidence } = await operations.press((id) => ({
        ...press,
        orgId,
        projectId,
        id,
      }));
      if (progress.stage === "uncertain" || progress.stage === "unresolved")
        throw new Error("The request may have gone through. Try again to check.");
      const trouble = writeTrouble(progress, evidence);
      if (trouble !== null) throw new Error(trouble);
    },
    [activeOrganization, operations],
  );

  const start = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      const owner = mateStartOwner(candidate);
      if (owner === "hq") {
        void write(candidate.key, () =>
          pressProject(candidate.project.id, { kind: "start-mate-start" }),
        );
      } else if (owner === "zerops") {
        void write(candidate.key, async () => {
          await submitZeropsWrite(operations, activeOrganization?.id ?? null, {
            kind: "start-project",
            projectId: candidate.project.id,
          });
        });
      }
    },
    [activeOrganization, operations, pressProject, write],
  );

  /**
   * HQ stops the Mate's services. The dialog stays open until HQ answers the start.
   */
  const stop = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      if (activeOrganization === null || writing.current.has(candidate.key)) return;
      const replyToDialog = captureDialogReply();
      setPress({ pending: true, error: null });
      void write(
        candidate.key,
        () => pressProject(candidate.project.id, { kind: "start-mate-stop" }),
        () => replyToDialog(null),
        (reason) =>
          replyToDialog.ifCurrent(() =>
            setPress({ pending: false, error: ownTrouble(reason) ?? null }),
          ),
      );
    },
    [activeOrganization, pressProject, write, captureDialogReply],
  );

  const restartMate = useRestartMate();
  const restart = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      const serviceId = candidate.service?.id;
      if (activeOrganization === null || serviceId === undefined) return;
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      void restartMate({
        key: candidate.key,
        projectId: candidate.project.id,
        serviceId,
      }).then(
        () => {
          if (isCurrent()) {
            replyToDialog(null);
            refresh();
          }
        },
        (cause: unknown) => {
          // Receipt guidance belongs to the retained recovery outcome, including after close.
          if (!(cause instanceof MateRestartError) && isCurrent())
            setPress({ pending: false, error: pressTrouble(cause) });
        },
      );
    },
    [activeOrganization, refresh, restartMate, captureDialogReply],
  );

  /**
   * Renames the Mate's project in Zerops: `name` is the Mate's own, its project's is built from it
   * under its application (`renamedProjectName`).
   */
  const rename = useCallback(
    (candidate: ZeropsCandidatePresentation, name: string, fromDialog = false) => {
      if (activeOrganization === null || writing.current.has(candidate.key)) return;
      const full = renamedProjectName(candidate.project, name);
      if (full === undefined) {
        if (fromDialog) setDialog(null);
        return;
      }
      const replyToDialog = captureDialogReply();
      if (fromDialog) setPress({ pending: true, error: null });
      void write(
        candidate.key,
        () => pressProject(candidate.project.id, { kind: "start-mate-rename", name: full }),
        () => {
          if (fromDialog) replyToDialog(null);
        },
        (reason) => {
          if (fromDialog)
            replyToDialog.ifCurrent(() =>
              setPress({ pending: false, error: ownTrouble(reason) ?? null }),
            );
        },
      );
    },
    [activeOrganization, captureDialogReply, pressProject, setDialog, write],
  );

  /**
   * Hands a Mate over: one start at HQ (`start-mate-handover`) on the person's access token, which
   * records the person picked as its owner and replaces its key, with or without this tab; its row
   * says how that stands on every device (`mateHandOverOf`). No Zerops role is written. The dialog
   * stays open until HQ answers the start: a refusal is said there. A press again after an answer
   * that did not come asks HQ about the same start (`press`), sent again where it never arrived.
   */
  const assign = useCallback(
    (candidate: ZeropsCandidatePresentation, ownerUserId: string) => {
      if (activeOrganization === null) return;
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      if (!isCurrent() || writing.current.has(candidate.key)) return;
      writing.current.add(candidate.key);
      setBusyKey(candidate.key);
      setPress({ pending: true, error: null });
      const projectId = candidate.project.id;
      const orgId = activeOrganization.id;
      void operations
        .press((id) => ({ kind: "start-mate-handover", orgId, projectId, id, ownerUserId }))
        .then(
          ({ progress, evidence }) => {
            if (!isCurrent()) return;
            const trouble = writeTrouble(progress, evidence);
            if (trouble !== null) setPress({ pending: false, error: ownTrouble(trouble) ?? null });
            else replyToDialog(null);
          },
          (cause: unknown) => {
            if (isCurrent()) setPress({ pending: false, error: pressTrouble(cause) });
          },
        )
        .finally(() => {
          writing.current.delete(candidate.key);
          if (isCurrent()) setBusyKey(null);
        });
    },
    [activeOrganization, operations, captureDialogReply],
  );

  /** Opens a Mate's hand-over where its state offers it (`mateState`). */
  const handOver = useCallback(
    (candidate: ZeropsCandidatePresentation): (() => void) | undefined => {
      if (busyKey === candidate.key || !stateOf(candidate).verbs.assign) return undefined;
      return () => {
        setPress(UNPRESSED);
        setDialog({ kind: "assign", candidate });
      };
    },
    [busyKey, stateOf, setDialog],
  );

  /**
   * Into another application as what the person picked, a new one named in the same start, or out
   * of all: one start at HQ (`start-project-move`) on the person's access token, from the placement
   * the person reviewed. HQ places it in the start's write, then renames its project in Zerops
   * after its application, with or without this tab; its row says how that stands on every device
   * (`projectMoveOf`). The dialog stays open until HQ answers the start: a refusal is said there,
   * and HQ's answer that the placement changed meanwhile reads the destinations again and holds the
   * press until navigation shows the new placement. A press again after an answer that did not
   * come asks HQ about the same start (`press`), sent again where it never arrived.
   */
  const move = useCallback(
    (candidate: ZeropsCandidatePresentation, start: MoveStart) => {
      if (activeOrganization === null || writing.current.has(candidate.key)) return;
      const held = heldOf(candidate.project);
      const from = movePlacementOf(rowAppId(mateRows, candidate.project.id), held);
      if (from === undefined) {
        setPress({
          pending: false,
          error:
            held === "plain"
              ? "This project can't be moved."
              : "Still reading where this Mate stands.",
        });
        return;
      }
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      setPress({ pending: true, error: null });
      const orgId = activeOrganization.id;
      const projectId = candidate.project.id;
      void write(
        candidate.key,
        async () => {
          const { progress, evidence } = await operations.press((id) => ({
            kind: "start-project-move",
            orgId,
            projectId,
            id,
            from,
            ...start,
          }));
          const trouble = writeTrouble(progress, evidence);
          if (trouble === null) return;
          throw progress.stage === "refused" && progress.code === HELD_CHANGED
            ? new MoveHeldChanged(trouble)
            : new Error(trouble);
        },
        () => {
          replyToDialog.ifCurrent(() => setPress(UNPRESSED));
          replyToDialog(null);
          refresh();
        },
        (reason, cause) => {
          replyToDialog.ifCurrent(() => {
            setPress({ pending: false, error: ownTrouble(reason) ?? null });
            // HQ holds it elsewhere than reviewed: read where it stands and may go again.
            if (isCurrent() && cause instanceof MoveHeldChanged) {
              refresh();
              askMove(candidate, { said: reason, from });
            }
          });
        },
      );
    },
    [activeOrganization, askMove, mateRows, operations, refresh, captureDialogReply, write],
  );

  /** Whose Mate it is, where that is a colleague: "Ada's Mate", as its row says it. */
  const colleagueOf = useCallback(
    (candidate: ZeropsCandidatePresentation): string | undefined => {
      const owner = projectPeople[candidate.project.id]?.owner;
      return owner == null || owner.userId === user?.id ? undefined : owner.name;
    },
    [projectPeople, user?.id],
  );

  /**
   * Once the Mate is gone, where the viewer stands: read after the platform's
   * yes, as the route stands then. In its conversation, the next Mate of its
   * project this viewer opens; none, the projects.
   */
  const leaveDeleted = useCallback(
    (deleted: ZeropsCandidatePresentation) => {
      const leaf = router.state.matches[router.state.matches.length - 1];
      const params: Readonly<Record<string, string | undefined>> | undefined = leaf?.params;
      const route = params === undefined ? null : resolveThreadRouteTarget(params);
      const onScreen =
        route?.kind === "server"
          ? route.threadRef.environmentId
          : route?.kind === "draft"
            ? useComposerDraftStore.getState().getDraftSession(route.draftId)?.environmentId
            : undefined;
      // Its own page, which says where it went: nothing of it is left here once it is deleted.
      const onMovedPage =
        mateMovedAwaySince(deleted) !== undefined && params?.projectId === deleted.project.id;
      // Read at the press: the list of Mates' links moves at every step of every Mate's.
      const environmentId =
        deleted.environmentId ?? readMateLink(atomRegistry, deleted).environmentId;
      const groupId = rowAppId(mateRows, deleted.project.id);
      const siblings = (
        groupTree.groups.find((entry) => entry.group.groupId === groupId)?.environments ?? []
      )
        .flatMap(({ item }) => (item === undefined ? [] : [item]))
        .filter(hasMate);
      const landing = landingAfterDelete({
        deleted: deleted.project.id,
        viewing:
          onMovedPage || (onScreen !== undefined && onScreen === environmentId)
            ? deleted.project.id
            : undefined,
        siblings: siblings.map((mate) => ({
          projectId: mate.project.id,
          opens:
            (visibilities[mate.project.id] ?? "open") === "open" &&
            !mateGoing(mateDeletionOfProject(mate.project)),
        })),
      });
      if (landing.kind === "projects") {
        void router.navigate({ to: "/zerops" });
        return;
      }
      if (landing.kind === "mate") {
        const next = siblings.find((mate) => mate.project.id === landing.projectId);
        if (next !== undefined) openMate(next);
      }
    },
    [atomRegistry, groupTree.groups, mateRows, openMate, router, visibilities],
  );

  const notifyKept = useCallback(
    (project: DeletionProject, where: DeletionBecomes) =>
      tellKept(project, where, (appId) => void router.navigate({ to: "/git", search: { appId } })),
    [router],
  );

  const openDeletionPage = useCallback(
    (candidate: ZeropsCandidatePresentation, project: DeletionProject) => {
      void router.navigate({
        to: "/projects/$projectKey/delete",
        params: { projectKey: project.appId },
        search: { mate: candidate.project.id },
      });
    },
    [router],
  );

  /**
   * Deletes the Mate with one start at HQ (`start-mate-deletion`), on the person's access token,
   * under its press's id (`press`): HQ deletes its project, its key with it, and releases its
   * records. The dialog stays open until HQ answers the start: a refusal is said there, and a press
   * of the same deletion again after an answer that did not come asks HQ about that start. Once HQ took it, its row says
   * *Deleting…* on every device from HQ's navigation (`mateDeletionOf`) until HQ releases it, and
   * nothing more runs in this tab.
   */
  const deleteMate = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      if (activeOrganization === null) return;
      const key = candidate.key;
      if (writing.current.has(key)) return;
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      if (!isCurrent()) return;
      const orgId = activeOrganization.id;
      const { offer, project } = deletionOfferFor(candidate);
      // Its id is the press's (`press`): the same deletion after a lost answer asks about it again.
      const start = mateDeletionStart(offer, orgId, "");
      if (start === undefined) {
        if (project !== undefined) {
          replyToDialog(null);
          openDeletionPage(candidate, project);
        }
        return;
      }
      writing.current.add(key);
      setBusyKey(key);
      setPress({ pending: true, error: null });
      void (async () => {
        const { progress, evidence } = await operations.press((id) => ({ ...start, id }));
        const trouble =
          progress.stage === "refused" && progress.code === "operation_in_flight"
            ? mateDeletionInFlightWords(
                candidate.project.hq?.operation === undefined
                  ? undefined
                  : {
                      kind: candidate.project.hq.operation.kind,
                      stopped: candidate.project.hq.operation.failure !== undefined,
                    },
              )
            : writeTrouble(progress, evidence);
        if (trouble !== null) throw new Error(trouble);
      })()
        .finally(() => {
          writing.current.delete(key);
          if (isCurrent()) setBusyKey(null);
        })
        .then(
          () => {
            if (!isCurrent()) return;
            setPress(UNPRESSED);
            replyToDialog(null);
            leaveDeleted(candidate);
            if (start.keptGit === "keep" && project !== undefined)
              notifyKept(project, keptWithoutMate(project));
          },
          (cause: unknown) => {
            if (!isCurrent()) return;
            setPress({ pending: false, error: pressTrouble(cause) });
          },
        );
    },
    [
      activeOrganization,
      operations,
      leaveDeleted,
      captureDialogReply,
      deletionOfferFor,
      openDeletionPage,
      notifyKept,
    ],
  );

  /**
   * A Mate's Delete, as `deletionOffer` answers it: the Mate's own dialog, saying what of its project
   * stays; or — the last Mate of a project the person may delete whole, or one HQ is deleting — the
   * project's choice, or the addressable page for a project deletion already standing.
   */
  const openDelete = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      setPress(UNPRESSED);
      const { offer, project } = deletionOfferFor(candidate);
      if (
        project === undefined ||
        offer.kind === "mate" ||
        offer.kind === "last-mate-only" ||
        offer.kind === "moved-mate"
      ) {
        setDialog({ kind: "delete", candidate });
        return;
      }
      openDeletionPage(candidate, project);
    },
    [deletionOfferFor, openDeletionPage, setDialog],
  );

  /**
   * Writes the Mate's face to HQ, which every surface redraws from once its stream says so. The
   * dialog stays open until HQ answers: a refusal is said there, and nothing changes.
   */
  const saveFace = useCallback(
    (candidate: ZeropsCandidatePresentation, face: ZeropsMateFace) => {
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      Promise.resolve()
        .then(() => {
          if (!isCurrent()) return;
          if (activeOrganization === null) throw new Error("Choose an organization first.");
          const value = formatMateFace(face);
          const intent = faceIntent(activeOrganization.id, candidate.project.id, value);
          // The same face after a lost answer goes under its id again, asked about first (`run`).
          const { requestId } = operations.pressId(intent);
          return (async () => {
            await operations.run(intent, {
              orgId: activeOrganization.id,
              requestId,
              unobserved: "The face may be saved. Check it before changing it again.",
            });
          })();
        })
        .then(
          () => {
            if (!isCurrent()) return;
            // Still saying Saving… as it fades: the face it saved shows through it.
            replyToDialog({ kind: "face", candidate, closing: true });
          },
          // The face projection retains HQ refusal or the uncertain request for this dialog.
          () => undefined,
        );
    },
    [activeOrganization, operations, captureDialogReply],
  );

  const selectMenuIntent = useCallback(
    (intent: MateMenuIntent) => {
      switch (intent.kind) {
        case "none":
          return;
        case "open-in-platform":
          window.open(zeropsProjectUrl(intent.projectId), "_blank", "noopener,noreferrer");
          return;
        case "continue-operation": {
          const { key, ...operation } = intent;
          void write(key, async () => {
            const { progress, evidence } = await operations.submit(operation);
            const trouble = writeTrouble(progress, evidence);
            if (trouble !== null) throw new Error(trouble);
          });
          return;
        }
        case "end-operation":
          setDialog(intent);
          return;
        case "stage": {
          const { key, orgId, projectId, press } = intent;
          void write(key, () =>
            submitZeropsWrite(operations, orgId, mateStageWrite(press, projectId)),
          );
          return;
        }
        case "bell":
          if (hq !== null)
            void write(intent.key, () =>
              setBellMate(hq.orgId, hq.api, intent.projectId, intent.rings),
            );
          return;
        case "access":
          setDialog({ kind: "access", candidate: intent.candidate });
          return;
        case "end-birth":
          setEndingBirth(intent.birth);
          return;
        case "delete-birth":
          setPress(UNPRESSED);
          setDeletingBirth(intent.birth);
          return;
        case "delete-birth-project":
          setPress(UNPRESSED);
          setDialog({ kind: "delete", candidate: intent.candidate, birth: true });
          return;
        case "start":
          start(intent.candidate);
          return;
        case "restart":
        case "stop":
        case "rename":
        case "face":
        case "assign":
          setPress(UNPRESSED);
          setDialog({ kind: intent.kind, candidate: intent.candidate });
          return;
        case "move":
          askMove(intent.candidate);
          return;
        case "leave":
          setPress(UNPRESSED);
          setDialog({ kind: "move", candidate: intent.candidate, moveTo: {} });
          return;
        case "delete":
          openDelete(intent.candidate);
      }
    },
    [askMove, hq, openDelete, operations, setDialog, start, write],
  );

  const bindMenuOffer = useCallback(
    (entry: MateMenuOffer): ZeropsMenuEntry => {
      if ("separator" in entry) return entry;
      const { intent, ...action } = entry;
      return { ...action, onSelect: () => selectMenuIntent(intent) };
    },
    [selectMenuIntent],
  );

  const birthFor = useCallback((id: string) => births.find((birth) => birth.id === id), [births]);
  const birthActionsFor = useCallback(
    (id: string): ReadonlyArray<ZeropsMenuEntry> => {
      const birth = birthFor(id);
      if (birth === undefined) return [];
      const candidate = candidates.find((entry) => entry.project.id === birth.projectId);
      return mateBirthMenuOffers(birth, candidate, busyKey, activeOrganization?.id).map(
        bindMenuOffer,
      );
    },
    [activeOrganization?.id, bindMenuOffer, birthFor, busyKey, candidates],
  );

  const actionsFor = useCallback(
    (candidate: ZeropsCandidatePresentation): MateMenuActions => {
      const { setupOnly, entries } = mateMenuOffers(
        candidate,
        { groupId: rowAppId(mateRows, candidate.project.id) },
        mateDeletionOfProject(candidate.project),
        { open: births, candidates },
        busyKey,
        { orgId: activeOrganization?.id, state: stateOf(candidate) },
        {
          name: rowName(mateRows, candidate.project.id),
          version: mateRows[candidate.project.id]?.version,
        },
        bells === null ? undefined : bells[candidate.project.id]?.rings === true,
      );
      return {
        setupOnly,
        entries: entries.map(bindMenuOffer),
      };
    },
    [activeOrganization?.id, bells, bindMenuOffer, births, busyKey, candidates, mateRows, stateOf],
  );

  const close = useCallback(() => {
    choiceRead.current.attempt += 1;
    setDialog(null);
  }, [setDialog]);
  const stopSettled =
    dialog?.kind === "stop" &&
    stopAsked(press.pending, mateRows[dialog.candidate.project.id]?.stop);
  useEffect(() => {
    if (!stopSettled) return;
    setTrouble(null);
    close();
  }, [close, stopSettled]);
  const deletion =
    dialog?.kind === "delete" ? mateDeletionOfProject(dialog.candidate.project) : undefined;
  // What the Mate's own dialog says stays of its project, and whether it is the project's last.
  const mateOffer =
    dialog?.kind === "delete" ? deletionOfferFor(dialog.candidate).offer : undefined;
  const mateStays =
    mateOffer?.kind === "mate" || mateOffer?.kind === "last-mate-only"
      ? mateOffer.stays
      : undefined;
  // The Stage whose project this Mate's workspace is: it goes with the Mate. Its page heads it by
  // the Mate's own placement name (`placeLine`'s nameOf), so the dialog names it so too,
  // never by HQ's environment name.
  const deletingStage =
    dialog?.kind === "delete" &&
    deleteEnvironments.environments?.some(
      (entry) =>
        entry.tier === "stage" &&
        entry.target.kind === "zerops" &&
        entry.target.projectId === dialog.candidate.project.id,
    ) === true
      ? rowName(mateRows, dialog.candidate.project.id)
      : undefined;
  const deletionLine = mateDeletionLine(deletion);
  const failedDeletion =
    deletion?.kind === "failed" && deletionLine?.kind === "deletion-failed"
      ? { line: deletionLine.text, details: operationFailureDetails(deletion.failure) }
      : undefined;
  // The Mate a Move dialog is about as it stands now: a placement changed meanwhile included.
  const movingCandidate =
    dialog?.kind === "move"
      ? (candidates.find((entry) => entry.project.id === dialog.candidate.project.id) ??
        dialog.candidate)
      : undefined;
  const movingAppId =
    movingCandidate === undefined ? undefined : rowAppId(mateRows, movingCandidate.project.id);
  // The role HQ places it in (dev or a dev/stage) is its placement's kind, which its row does not
  // carry.
  const movingRole =
    movingCandidate === undefined ? undefined : readZeropsMembership(movingCandidate.project).role;
  const endingName =
    dialog?.kind === "end-operation"
      ? mateOperationEndTargetName(
          dialog.operationKind,
          rowName(mateRows, dialog.candidate.project.id),
          mateRows[dialog.candidate.project.id]?.application?.name,
        )
      : undefined;
  // One wait for the dialogs' code, each loaded the first time it is asked for: one stands at a time.
  const dialogs = (
    <Suspense fallback={null}>
      {dialog?.kind === "end-operation" ? (
        <ZeropsOperationEndDialog
          kind={dialog.operationKind}
          name={
            endingName === undefined
              ? "this project"
              : dialog.operationKind === "app_deletion"
                ? `project ${endingName}`
                : endingName
          }
          onEnd={() => {
            const orgId = activeOrganization?.id;
            if (orgId === undefined) return;
            void write(dialog.candidate.key, async () => {
              const { progress, evidence } = await operations.submit({
                kind: "end-operation",
                orgId,
                id: dialog.id,
                projectId: dialog.candidate.project.id,
              });
              const trouble = writeTrouble(progress, evidence);
              if (trouble !== null) throw new Error(trouble);
            });
          }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open
        />
      ) : null}
      {endingBirth !== null ? (
        <ZeropsOperationEndDialog
          kind="birth"
          name={endingBirth.name}
          onEnd={() => {
            if (activeOrganization?.id !== endingBirth.orgId) return;
            void write(endingBirth.key, async () => {
              const { progress, evidence } = await operations.submit({
                kind: "end-operation",
                orgId: endingBirth.orgId,
                id: endingBirth.birthId,
                appId: endingBirth.appId,
                birthId: endingBirth.birthId,
              });
              const trouble = writeTrouble(progress, evidence);
              if (trouble !== null) throw new Error(trouble);
            });
          }}
          onOpenChange={(open) => {
            if (!open) setEndingBirth(null);
          }}
          open
        />
      ) : null}
      {dialog?.kind === "restart" ? (
        <RestartMateConfirmation
          held={dialogHeld}
          projectId={dialog.candidate.project.id}
          name={rowName(mateRows, dialog.candidate.project.id)}
          pending={press.pending}
          error={press.error}
          onCancel={close}
          onConfirm={() => {
            restart(dialog.candidate);
          }}
        />
      ) : null}
      {dialog?.kind === "stop" ? (
        <StopMateConfirmation
          held={dialogHeld}
          projectId={dialog.candidate.project.id}
          name={rowName(mateRows, dialog.candidate.project.id)}
          pending={press.pending}
          error={press.error}
          onCancel={close}
          onConfirm={() => {
            stop(dialog.candidate);
          }}
        />
      ) : null}
      {dialog?.kind === "rename" ? (
        <ZeropsRenameDialog
          initialValue={rowName(mateRows, dialog.candidate.project.id)}
          pending={press.pending}
          error={press.error}
          key={`rename-agent:${dialog.candidate.key}`}
          label="Mate's name"
          onCancel={close}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onSubmit={(name) => rename(dialog.candidate, name, true)}
          open
          submitLabel="Rename"
          title={`Rename ${rowName(mateRows, dialog.candidate.project.id)}`}
          holds={() =>
            dialogHeld === undefined ? undefined : (
              <span data-zerops-surface="rename-held" role="status">
                {dialogHeld}
              </span>
            )
          }
          validate={(value) =>
            validateBotName(value, taken, {
              current: rowName(mateRows, dialog.candidate.project.id),
              appName: mateRows[dialog.candidate.project.id]?.application?.name,
            })
          }
        />
      ) : null}
      {dialog?.kind === "face" ? (
        <ZeropsChangeFaceDialog
          error={facePress.error}
          // The face it wears now, a write landed since the dialog opened included.
          face={rowFace(mateRows, dialog.candidate.project.id)}
          key={`face:${dialog.candidate.key}`}
          name={rowName(mateRows, dialog.candidate.project.id)}
          onCancel={() => {
            setDialog({ ...dialog, closing: true });
          }}
          onOpenChange={(open) => {
            if (!open) setDialog({ ...dialog, closing: true });
          }}
          onOpenChangeComplete={(open) => {
            if (!open) close();
          }}
          onSave={(face) => {
            saveFace(dialog.candidate, face);
          }}
          open={dialog.closing !== true}
          pending={facePress.pending}
        />
      ) : null}
      {dialog?.kind === "access" ? (
        <Suspense fallback={null}>
          <ZeropsProjectAccessDialog
            key={`access:${dialog.candidate.key}`}
            name={rowName(mateRows, dialog.candidate.project.id)}
            onClose={close}
            projectId={dialog.candidate.project.id}
          />
        </Suspense>
      ) : null}
      {dialog?.kind === "assign" ? (
        <ZeropsAssignMateDialog
          held={dialogHeld}
          error={press.error}
          key={`assign:${dialog.candidate.key}`}
          candidates={handOverCandidates(members.members, {
            grants: (
              candidates.find(({ project }) => project.id === dialog.candidate.project.id) ??
              dialog.candidate
            ).project.userRoles,
            ownerUserId: projectPeople[dialog.candidate.project.id]?.ownerUserId ?? undefined,
            keyRefused: projectPeople[dialog.candidate.project.id]?.keyRefused,
            chief: isLiveChief(projectPeople, dialog.candidate.project.id),
          })}
          readingOrganization={
            members.status === "loading" && members.members.length === 0
              ? activeOrganization?.name
              : undefined
          }
          readFailed={
            members.status === "failed" && activeOrganization !== null
              ? {
                  organization: activeOrganization.name,
                  onReadAgain: () =>
                    account?.retryDetail({
                      family: "organizationMembers",
                      ownerId: activeOrganization.id,
                    }),
                }
              : undefined
          }
          onCancel={close}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onSubmit={(ownerUserId) => {
            assign(dialog.candidate, ownerUserId);
          }}
          pending={press.pending}
          projectName={rowName(mateRows, dialog.candidate.project.id)}
        />
      ) : null}
      {dialog?.kind === "move" && movingCandidate !== undefined ? (
        <ZeropsMoveToGroupDialog
          held={dialogHeld}
          detachHeld={pressWhy(detach)}
          projectId={movingCandidate.project.id}
          offers={hasMate(movingCandidate) ? (dialog.services ?? {}) : undefined}
          currentGroupId={movingAppId}
          currentRole={movingRole}
          choices={
            dialog.moveTo === undefined
              ? { apps: [], newApp: [], none: false }
              : moveChoicesFor(dialog.moveTo, dialog.refused)
          }
          reading={
            dialog.reading === true ||
            moveAwaitsPlacement(
              dialog.heldChanged?.from,
              movePlacementOf(movingAppId, heldOf(movingCandidate.project)),
            )
          }
          readError={dialog.readError}
          onReadAgain={
            dialog.retryRead ? () => askMove(movingCandidate, dialog.heldChanged) : undefined
          }
          pending={press.pending}
          error={press.error ?? dialogNote}
          key={`move:${dialog.candidate.key}:${dialog.moveTo === undefined ? "reading" : "read"}:${movingAppId}:${movingRole}`}
          onCancel={close}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onSubmit={(start) => {
            move(movingCandidate, start);
          }}
          open
          name={rowName(mateRows, movingCandidate.project.id)}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ZeropsDeleteDialog
          error={press.error ?? dialogNote}
          held={
            dialog.birth
              ? births.some(
                  (birth) =>
                    birth.projectId === dialog.candidate.project.id && birth.deletes === "project",
                )
                ? undefined
                : UNREAD_PRESS.why
              : dialogHeld
          }
          note={dialog.birth ? undefined : pressNote(dialogAnswer)}
          subject="Mate"
          failed={failedDeletion}
          key={`delete:${dialog.candidate.key}`}
          name={rowName(mateRows, dialog.candidate.project.id)}
          onCancel={close}
          onConfirm={() => {
            deleteMate(dialog.candidate);
          }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open
          pending={press.pending}
          asksName={mateOffer?.kind !== "moved-mate"}
          words={
            mateOffer?.kind === "moved-mate"
              ? deleteMovedMateWords(
                  rowName(mateRows, dialog.candidate.project.id),
                  mateOffer.opensCode,
                )
              : deleteMateWords({
                  name: rowName(mateRows, dialog.candidate.project.id),
                  environment: rowName(mateRows, dialog.candidate.project.id),
                  services: deletingRead
                    ? deleteMateServiceCount(
                        candidates.find((row) => row.project.id === deleting) ?? dialog.candidate,
                        deletingHolding.services,
                      )
                    : undefined,
                  owner: colleagueOf(dialog.candidate),
                  stays: mateStays,
                  stage: deletingStage,
                })
          }
        />
      ) : null}
      {deletingBirth === null ? null : (
        <ZeropsDeleteDialog
          error={
            press.error ??
            (deletingNow?.deletes === "birth" ? (deletingNow.deleteSaid ?? null) : null)
          }
          held={deletingNow?.deletes === "held" ? deletingNow.deleteSaid : undefined}
          subject="Mate"
          key={`delete-birth:${deletingBirth.birthId}`}
          name={deletingBirth.name}
          onCancel={() => setDeletingBirth(null)}
          onOpenChange={(open) => {
            if (!open) setDeletingBirth(null);
          }}
          onConfirm={() => {
            const open = deletingBirth;
            if (activeOrganization?.id !== open.orgId || user === null) {
              setPress({ pending: false, error: "This sign-in has changed." });
              return;
            }
            const current = atomRegistry
              .get(sharedBirthsAtom(user.id))
              .open.find((birth) => birth.id === open.birthId);
            if (current?.deletes !== "birth") {
              setPress({ pending: false, error: "The birth or your access has changed." });
              return;
            }
            const isCurrent = captureAccountLifetime();
            setPress({ pending: true, error: null });
            void birthActions.deleteBirthOnly(open.birthId).then(
              () => {
                if (isCurrent()) {
                  setPress(UNPRESSED);
                  setDeletingBirth(null);
                }
              },
              (cause: unknown) => {
                if (isCurrent()) setPress({ pending: false, error: pressTrouble(cause) });
              },
            );
          }}
          open
          pending={press.pending}
          words={{
            title: `Delete ${deletingBirth.name}?`,
            body: deletingBirth.adopted
              ? adoptedBirthDeleteBody(openBirthLeft(births, deletingBirth.birthId))
              : "This removes the unfinished setup from the application. A project may still exist in Platform.",
            submit: `Delete ${deletingBirth.name}`,
            pending: "Deleting…",
          }}
        />
      )}
    </Suspense>
  );

  const pageOffers = input?.page === undefined ? undefined : mateOffersOf(input.page);
  return {
    page: {
      candidate: page.candidate,
      menu: page.mate === undefined ? NO_MENU : actionsFor(page.mate),
      unread: page.mate?.presence === "unknown",
      recordUnread:
        page.mate !== undefined &&
        pageOffers?.held === true &&
        pageOffers.edit.kind === "unknown" &&
        !mateGoing(mateDeletionOfProject(page.mate.project)),
    },
    actionsFor,
    birthActionsFor,
    start,
    dialogs,
    handOver,
    busyKey,
    trouble,
    deleteMate,
    deletePress: press,
  };
}

/** Whether an HQ answer failed for good (`StreamFault` outcome `definitive-refusal`). */
function definitiveRefusal(fault: unknown): boolean {
  return (
    typeof fault === "object" &&
    fault !== null &&
    (fault as { readonly outcome?: unknown }).outcome === "definitive-refusal"
  );
}

/**
 * The own Mate of a project's Stage, for the Stage's Remove: HQ removes that Stage only with its
 * Mate (`mate_inside`), so the Stage's own delete dialog names the Mate and its press deletes it.
 * Its name as the menu names it, its deletion, the one answer about the press and where that press stands. `undefined` where the project holds no Mate.
 */
export function useOwnMateDelete(projectId: string):
  | {
      readonly name: string;
      readonly deletion: MateDeletion;
      readonly press: ProjectPress;
      readonly remove: () => void;
      readonly pending: boolean;
      readonly refused: string | undefined;
    }
  | undefined {
  // HQ's own word of it where Zerops no longer lists its project to this organization.
  const { mate: candidate } = usePageMate(projectId);
  const actions = useMateActions({ page: projectId });
  const { activeOrganization } = useZeropsSession();
  const mateRows = useProjection(orgMateRows, activeOrganization?.id ?? null, NO_MATE_ROWS);
  const away = useProjection(hqWritesAway, activeOrganization?.id ?? null, NOT_AWAY);
  // A Stage's project is a held Zerops project too: only HQ's Mate record makes it a Mate.
  if (candidate === undefined || mateRows[projectId]?.mate !== true) return undefined;
  const entry = matePageOffers(actions.actionsFor(candidate).entries).delete;
  return {
    name: rowName(mateRows, candidate.project.id),
    deletion: mateDeletionOfProject(candidate.project),
    press:
      entry === undefined
        ? { kind: "absent", why: "" }
        : matePress(candidate, away === null ? undefined : { why: away }, "mate_deletion"),
    remove: () => {
      if (entry !== undefined && entry.disabled !== true) actions.deleteMate(candidate);
    },
    pending: actions.deletePress.pending,
    refused: actions.deletePress.error ?? undefined,
  };
}
