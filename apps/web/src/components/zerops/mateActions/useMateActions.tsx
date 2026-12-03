import { MateRestartError } from "~/zerops/mateRestartRefusal";
import {
  appEnvironments,
  faceAction,
  hqOperationOf,
  mateDeletionOfProject,
  mateProjectChangeOf,
  mateRestartOf,
  mateHandOverOf,
  mateGoing,
  NO_FACE_ACTION,
  operationFailureDetails,
  projectMoveOf,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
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
  assignCandidateMateTints,
  buildCanonicalGroupTree,
  changedMateFace,
  hasMate,
  kindOfRole,
  projectNameInApp,
  rankZeropsCandidateForListing,
  readZeropsMembership,
  renamedProjectName,
  type ZeropsMembership,
  type ZeropsMateFace,
} from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { heldOf } from "@t3tools/client-runtime/zerops/hq";
import { mateStartOwner, type MateContainerLevel } from "@t3tools/client-runtime/zerops/mateState";
import { useRouter } from "@tanstack/react-router";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { moveAttemptFor, type MoveAttempt } from "./moveAttempt";
import { useMateStates } from "./useMateStates";
import { RestartMateConfirmation, StopMateConfirmation } from "./MateVerbConfirmation";
import type { HqMoveTo } from "@t3tools/shared/hqOffers";
import { useMateOffers } from "~/zerops/useHqOffers";
import { useAccountDataOptional, useDetailDemand } from "~/zerops/ZeropsAccountData";
import { useComposerDraftStore } from "~/composerDraftStore";
import { toastManager } from "~/lib/toasts";
import type { ZeropsMenuEntry } from "../ZeropsProjectMenu";
import { ZeropsAssignMateDialog } from "../ZeropsAssignMateDialog";
import { ZeropsChangeFaceDialog } from "../ZeropsChangeFaceDialog";
import { CHANGE_FACE_VERB, mateFaceOf } from "../ZeropsChangeFaceDialog.logic";
import { ZeropsDeleteMateDialog } from "../ZeropsDeleteMateDialog";
import { mateDeletionLine } from "../SidebarMateRow.logic";
import {
  deletionOffer,
  deletionProjectOf,
  deletionStart,
  deletionReview,
  everythingStays,
  sameDeletionStart,
  type DeletionProject,
} from "../deletion.logic";
import {
  adoptedBirthDeleteBody,
  openBirthLeft,
  deleteMateServiceCount,
  deleteMateVerb,
  deleteMateWords,
  landingAfterDelete,
} from "../ZeropsDeleteMateDialog.logic";
import { ZeropsMoveToGroupDialog } from "../ZeropsMoveToGroupDialog";
import { ZeropsProjectAccessDialog } from "../ZeropsProjectAccessDialog";
import { MateIdentitySheet } from "../project/MateIdentitySheet";
import { emptyApplications } from "../projects/emptyApps.logic";
import { ZeropsRenameDialog } from "../ZeropsRenameDialog";
import { validateBotName } from "../ZeropsEnvironmentCreationDialog.logic";
import {
  moveAwaitsPlacement,
  moveChoices,
  movePlacementOf,
  type MoveMembership,
  type MovePlacement,
} from "../ZeropsMoveToGroupDialog.logic";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import {
  initialStream,
  organizationMembers,
  shownHqProjectPeopleAtom,
  shownMateVisibilitiesAtom,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import { HAND_OVER_VERB, handOverCandidates } from "~/zerops/mateHandOver.logic";
import { hqNavigationAtom } from "~/state/zerops";
import { useProjectDialog } from "~/zerops/inventoryContext";
import { captureAccountLifetime, currentAccountEpoch } from "~/zerops/accountLifetime";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useProjectOrderOptions } from "~/zerops/projectOrderPreference";
import {
  useTakenBotNames,
  useZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { useRestartMate } from "~/zerops/mateRestart";
import { Atom } from "effect/reactivity";
import { useProjection } from "~/zerops/ZeropsAccountData";
import { randomUUID } from "~/lib/utils";
import { useAccountOperations } from "~/zerops/accountOperations";
import { submitZeropsWrite, writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { sharedBirthsAtom, type SharedBirth } from "@t3tools/client-runtime/data";
import { useBirthActions } from "~/zerops/useBirthActions";
import { sharedBirthPresentation, useSharedBirths } from "~/zerops/sharedBirths";
import { ZeropsOperationEndDialog } from "../ZeropsOperationEnd";
import { endProjectOperationIntent, mateOperationEndTargetName } from "../ZeropsOperationEnd.logic";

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
  | { readonly kind: "identity"; readonly candidate: ZeropsCandidatePresentation }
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
const HELD_CHANGED = "held_changed";
/** A move HQ refused as `held_changed`: the dialog reads where it may go again. */
class MoveHeldChanged extends Error {}
type FaceRequestIntent = { readonly requestId: string; readonly face: string };
const faceRequests = Atom.family((key: string) =>
  Atom.make<FaceRequestIntent | null>(null).pipe(
    Atom.keepAlive,
    Atom.withLabel(`face-intent:${key}`),
  ),
);
const NO_FACE_REQUEST = Atom.make<FaceRequestIntent | null>(null);
const EMPTY_FACE_ACTION = Atom.make(NO_FACE_ACTION);
const EMPTY_ENVIRONMENTS: AppEnvironmentsRead = { environments: undefined, unread: [] };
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

const MATE_ACTION_BUSY = "Another action for this Mate is in progress.";
const RENAME_HELD_BY_CONTAINER = "Finish or end the current start or stop first.";

function disabledBecause(why: string | undefined) {
  return why === undefined ? {} : { disabled: true, why };
}

/** One message for a project retained by a Mate deletion. */
export function tellKept(
  project: DeletionProject,
  where: ReturnType<typeof deletionReview>["becomes"],
  openGit: (appId: string) => void,
) {
  if (where.place === "gone") return;
  toastManager.add({
    type: "info",
    title: project.name,
    description: where.line,
    ...(where.place === "git"
      ? { actionProps: { children: "Open in Git", onClick: () => openGit(project.appId) } }
      : {}),
  });
}

export interface MateActions {
  /** The menu entries for one Mate: the verbs its state offers (`mateState`), and its version. */
  readonly actionsFor: (
    candidate: ZeropsCandidatePresentation,
    tags: ZeropsMembership,
    /** Entries the surface adds to the quick group — the update control's. */
    extraQuick?: ReadonlyArray<ZeropsMenuEntry>,
  ) => MateMenuActions;
  readonly birthFor: (birthId: string) => SharedBirth | undefined;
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
}

/** The two reads a caller already holds, handed over rather than taken again here. */
interface MateActionsInput {
  /** `candidate.key → "0.11.25"`, from `useZeropsContainers`. */
  readonly serverVersions: ReadonlyMap<string, string>;
  /** `candidate.key →` its container machine's level, from `useZeropsContainers`. */
  readonly levels: ReadonlyMap<string, MateContainerLevel>;
  readonly settings?: boolean | undefined;
}

export function useMateActions({
  serverVersions,
  levels,
  settings,
}: MateActionsInput): MateActions {
  const { activeOrganization, user } = useZeropsSession();
  const operations = useAccountOperations();
  const atomRegistry = useContext(RegistryContext);
  const births = useSharedBirths();
  const birthActions = useBirthActions();
  const { listing, refresh } = useZeropsDetailCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const stateOf = useMateStates(levels);
  const router = useRouter();
  const openMate = useOpenMate();
  const { linkTarget } = useEnvironmentLinks();
  const [press, setPress] = useState<DialogPress>(UNPRESSED);
  const [deletingBirth, setDeletingBirth] = useState<{
    readonly birthId: string;
    readonly orgId: string;
    /** It adopted an existing project: its body reads what it left from HQ's birth as it stands. */
    readonly adopted: boolean;
    readonly name: string;
  } | null>(null);
  const [endingBirth, setEndingBirth] = useState<{
    readonly birthId: string;
    readonly appId: string;
    readonly orgId: string;
    readonly key: string;
    readonly name: string;
  } | null>(null);
  // A dialog holds its Mate's project as it opened: it closes once the grant withholds it.
  const [dialog, setDialog, captureDialogReply] = useProjectDialog(
    (open: MateDialog) => open.candidate.project.id,
  );
  const deleteAppId =
    dialog?.kind === "delete" ? readZeropsMembership(dialog.candidate.project).groupId : undefined;
  const deleteEnvironments = useProjection(
    appEnvironments,
    activeOrganization === null || deleteAppId === undefined
      ? null
      : { orgId: activeOrganization.id, appId: deleteAppId },
    NO_DELETE_ENVIRONMENTS,
  );
  const faceRequest = useAtomValue(
    (dialog?.kind === "face" || dialog?.kind === "identity") && activeOrganization !== null
      ? faceRequests(
          JSON.stringify([
            currentAccountEpoch(),
            activeOrganization.id,
            dialog.candidate.project.id,
          ]),
        )
      : NO_FACE_REQUEST,
  );
  const facePress = useProjection(faceAction, faceRequest?.requestId ?? null, EMPTY_FACE_ACTION);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const writing = useRef(new Set<string>());
  const projectPresses = useRef(new Map<string, string>());
  // A move's start id by its project and body, until HQ answered it.
  const moveAttempts = useRef(new Map<string, MoveAttempt>());
  const handOverAttempts = useRef(new Map<string, MoveAttempt>());
  const deletionRequests = useRef(new Map<string, NonNullable<ReturnType<typeof deletionStart>>>());
  const choiceRead = useRef({ orgId: activeOrganization?.id, attempt: 0 });
  useEffect(() => {
    if (choiceRead.current.orgId === activeOrganization?.id) return;
    choiceRead.current = { orgId: activeOrganization?.id, attempt: choiceRead.current.attempt + 1 };
  }, [activeOrganization?.id]);
  // The same preference the projects screen's sort control writes — the
  // "move to" dialog's group choices should read the way the person set up
  // their own list, not a fixed order of their own.
  const projectOrder = useProjectOrderOptions();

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
  // Every Mate's tint as every surface draws it: the face a Change face dialog opens on.
  const tints = useMemo(() => assignCandidateMateTints(candidates), [candidates]);
  /** What is offered of each project and of the organization: drawn here, decided from Zerops roles. */
  const mateOffersOf = useMateOffers();
  /**
   * What a Mate's Delete offers (`deletionOffer`), from HQ's structure of the project it stands in:
   * the Mate alone, or — the last Mate of a project the person may delete whole — the choice.
   */
  const deletionOfferFor = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      const structure = hqStructure.orgId === activeOrganization?.id ? hqStructure.structure : null;
      const { groupId } = readZeropsMembership(candidate.project);
      const operation = structure?.apps.find(({ id }) => id === groupId)?.operation;
      const project = deletionProjectOf(
        structure,
        groupId,
        hqOperationOf(operation, "app_deletion"),
        groupId === deleteAppId ? deleteEnvironments : EMPTY_ENVIRONMENTS,
      );
      return {
        project,
        offer: deletionOffer({
          mate: { projectId: candidate.project.id, name: projectNameInApp(candidate.project) },
          project,
        }),
      };
    },
    [activeOrganization?.id, deleteAppId, deleteEnvironments, hqStructure],
  );
  /**
   * Where a Mate may be moved, as HQ answered when the move opened (`moveTo`) and as it offers its
   * leaving (`detach`): each application listed, a new one, or none.
   */
  const moveChoicesFor = useCallback(
    (
      candidate: ZeropsCandidatePresentation,
      moveTo: HqMoveTo,
      refused?: import("@t3tools/shared/hqOffers").HqMoveRefusals,
    ) => {
      const offers = mateOffersOf(candidate.project.id);
      return moveChoices({
        moveTo,
        refused,
        detach: offers?.held === true && offers.detach.kind === "allowed",
        apps: groupTree.groups.map(({ group }) => ({ id: group.groupId, name: group.name })),
      });
    },
    [groupTree.groups, mateOffersOf],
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
          "moveTo" | "refused" | "readError" | "retryRead"
        >,
      ) => {
        if (!isCurrent() || attempt !== choiceRead.current.attempt) return;
        replyToDialog({ kind: "move", candidate, ...stale, ...answer });
      };
      if (askMoveOffers === undefined) {
        settle({ readError: "HQ is not available to read destinations.", retryRead: true });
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
          setTrouble(reason);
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
      const key = JSON.stringify([currentAccountEpoch(), orgId, projectId, press]);
      const previous = projectPresses.current.get(key);
      const id = previous ?? randomUUID();
      // A repeated press after a lost answer asks about the first operation.
      const { progress, evidence } =
        previous === undefined
          ? await operations.submit({ ...press, orgId, projectId, id }, id)
          : (await operations.askAgain(id),
            { progress: operations.readProgress(id), evidence: null });
      if (progress.stage === "uncertain" || progress.stage === "unresolved") {
        projectPresses.current.set(key, id);
        throw new Error("HQ may have taken the request. Try again to check.");
      }
      projectPresses.current.delete(key);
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
        (reason) => replyToDialog.ifCurrent(() => setPress({ pending: false, error: reason })),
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
        status: candidate.service?.status,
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
            setPress({ pending: false, error: zeropsErrorMessage(cause) });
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
    (candidate: ZeropsCandidatePresentation, name: string, closeOnSuccess: boolean) => {
      if (activeOrganization === null || writing.current.has(candidate.key)) return;
      const full = renamedProjectName(candidate.project, name);
      if (full === undefined) {
        if (closeOnSuccess) setDialog(null);
        return;
      }
      const replyToDialog = captureDialogReply();
      setPress({ pending: true, error: null });
      void write(
        candidate.key,
        () => pressProject(candidate.project.id, { kind: "start-mate-rename", name: full }),
        () => {
          if (closeOnSuccess) replyToDialog(null);
          else replyToDialog.ifCurrent(() => setPress(UNPRESSED));
        },
        (reason) => {
          replyToDialog.ifCurrent(() => setPress({ pending: false, error: reason }));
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
   * that did not come sends the same id with the same body, which HQ answers again.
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
      const attempt = moveAttemptFor(
        handOverAttempts.current.get(projectId),
        ownerUserId,
        randomUUID,
      );
      handOverAttempts.current.set(projectId, attempt);
      void operations
        .submit({
          kind: "start-mate-handover",
          orgId: activeOrganization.id,
          projectId,
          id: attempt.id,
          ownerUserId,
        })
        .then(
          ({ progress, evidence }) => {
            if (
              progress.stage !== "uncertain" &&
              handOverAttempts.current.get(projectId) === attempt
            )
              handOverAttempts.current.delete(projectId);
            if (!isCurrent()) return;
            const trouble = writeTrouble(progress, evidence);
            if (trouble !== null) setPress({ pending: false, error: trouble });
            else replyToDialog(null);
          },
          (cause: unknown) => {
            if (isCurrent()) setPress({ pending: false, error: zeropsErrorMessage(cause) });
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
   * press until navigation shows the new placement. A press again
   * after an answer that did not come sends the same id with the same body, which HQ answers again.
   */
  const move = useCallback(
    (candidate: ZeropsCandidatePresentation, membership: MoveMembership) => {
      if (activeOrganization === null || writing.current.has(candidate.key)) return;
      const held = heldOf(candidate.project);
      const from = movePlacementOf(readZeropsMembership(candidate.project).groupId, held);
      if (from === undefined) {
        setPress({
          pending: false,
          error:
            held === "plain"
              ? "HQ does not offer moving this project."
              : "HQ must read this Mate’s placement before Move.",
        });
        return;
      }
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      setPress({ pending: true, error: null });
      const orgId = activeOrganization.id;
      const projectId = candidate.project.id;
      const start = {
        from,
        to: {
          appId: membership.kind === "group" ? membership.appId : null,
          kind: membership.kind === "none" ? ("mate" as const) : kindOfRole(membership.role),
        },
        ...(membership.kind === "new" ? { newApp: { name: membership.name } } : {}),
      };
      const attempt = moveAttemptFor(
        moveAttempts.current.get(projectId),
        JSON.stringify(start),
        randomUUID,
      );
      const { id } = attempt;
      moveAttempts.current.set(projectId, attempt);
      void write(
        candidate.key,
        async () => {
          const { progress, evidence } = await operations.submit({
            kind: "start-project-move",
            orgId,
            projectId,
            id,
            ...start,
          });
          if (progress.stage !== "uncertain" && moveAttempts.current.get(projectId) === attempt)
            moveAttempts.current.delete(projectId);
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
            setPress({ pending: false, error: reason });
            // HQ holds it elsewhere than reviewed: read where it stands and may go again.
            if (isCurrent() && cause instanceof MoveHeldChanged) {
              refresh();
              askMove(candidate, { said: reason, from });
            }
          });
        },
      );
    },
    [activeOrganization, askMove, operations, refresh, captureDialogReply, write],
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
      const environmentId = deleted.environmentId ?? linkTarget(deleted);
      const { groupId } = readZeropsMembership(deleted.project);
      const siblings = (
        groupTree.groups.find((entry) => entry.group.groupId === groupId)?.environments ?? []
      )
        .flatMap(({ item }) => (item === undefined ? [] : [item]))
        .filter(hasMate);
      const landing = landingAfterDelete({
        deleted: deleted.project.id,
        viewing:
          onScreen !== undefined && onScreen === environmentId ? deleted.project.id : undefined,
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
    [groupTree.groups, linkTarget, openMate, router, visibilities],
  );

  const notifyKept = useCallback(
    (project: DeletionProject, where: ReturnType<typeof deletionReview>["becomes"]) =>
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
   * with a fresh operation id: HQ deletes its project, its key with it, and releases its records. The dialog stays open until HQ answers
   * the start: a refusal is said there, and a press again after an answer that did not come sends
   * the same id with the same body, which HQ answers again. Once HQ took it, its row says
   * *Deleting…* on every device from HQ's navigation (`mateDeletionOf`) until HQ releases it, and
   * nothing more runs in this tab.
   */
  const deleteMate = useCallback(
    (candidate: ZeropsCandidatePresentation) => {
      if (activeOrganization === null) return;
      const projectId = candidate.project.id;
      const key = candidate.key;
      if (writing.current.has(key)) return;
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      if (!isCurrent()) return;
      const orgId = activeOrganization.id;
      const previous = deletionRequests.current.get(projectId);
      const shownId = candidate.project.hq?.operation?.id;
      const { offer, project } = deletionOfferFor(candidate);
      let start = deletionStart({
        orgId,
        id: previous !== undefined && previous.id !== shownId ? previous.id : randomUUID(),
        offer,
      });
      if (start === undefined) {
        if (project !== undefined) {
          replyToDialog(null);
          openDeletionPage(candidate, project);
        }
        return;
      }
      if (previous !== undefined && !sameDeletionStart(previous, start))
        start = { ...start, id: randomUUID() };
      deletionRequests.current.set(projectId, start);
      writing.current.add(key);
      setBusyKey(key);
      setPress({ pending: true, error: null });
      void (async () => {
        const { progress, evidence } = await operations.submit(start);
        const trouble = writeTrouble(progress, evidence);
        if (trouble !== null) throw new Error(trouble);
        deletionRequests.current.delete(projectId);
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
            if (start.kind === "start-mate-deletion") {
              leaveDeleted(candidate);
              if (start.keptGit === "keep" && project !== undefined)
                notifyKept(
                  project,
                  deletionReview({ project, holdings: undefined, choice: everythingStays(project) })
                    .becomes,
                );
            }
          },
          (cause: unknown) => {
            if (!isCurrent()) return;
            setPress({ pending: false, error: zeropsErrorMessage(cause) });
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
      if (project === undefined || offer.kind === "mate" || offer.kind === "last-mate-only") {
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
    (candidate: ZeropsCandidatePresentation, face: ZeropsMateFace, closeOnSuccess = true) => {
      const isCurrent = captureAccountLifetime();
      const replyToDialog = captureDialogReply();
      Promise.resolve()
        .then(() => {
          if (!isCurrent()) return;
          if (activeOrganization === null) throw new Error("Choose an organization first.");
          const value = changedMateFace(readZeropsMembership(candidate.project).face, face);
          const key = JSON.stringify([
            currentAccountEpoch(),
            activeOrganization.id,
            candidate.project.id,
          ]);
          const selected = atomRegistry.get(faceRequests(key));
          const previous =
            selected?.face === value &&
            !["done", "refused"].includes(operations.readProgress(selected.requestId).stage)
              ? selected.requestId
              : undefined;
          const requestId = previous ?? randomUUID();
          atomRegistry.set(faceRequests(key), { requestId, face: value });
          return (async () => {
            if (previous !== undefined) await operations.askAgain(requestId);
            if (!isCurrent()) return;
            await operations.run(
              {
                kind: "update-mate-face",
                orgId: activeOrganization.id,
                projectId: candidate.project.id,
                face: value,
              },
              {
                orgId: activeOrganization.id,
                requestId,
                unobserved: "HQ may have saved the face. Ask HQ again before changing it.",
              },
            );
          })();
        })
        .then(
          () => {
            if (!isCurrent() || !closeOnSuccess) return;
            // Still saying Saving… as it fades: the face it saved shows through it.
            replyToDialog({ kind: "face", candidate, closing: true });
          },
          // The face projection retains HQ refusal or the uncertain request for this dialog.
          () => undefined,
        );
    },
    [activeOrganization, atomRegistry, operations, captureDialogReply],
  );

  const changeFace = useCallback(
    (candidate: ZeropsCandidatePresentation): (() => void) | undefined => {
      if (busyKey === candidate.key || stateOf(candidate).verbs.face !== "offered") {
        return undefined;
      }
      return () => {
        setPress(UNPRESSED);
        setDialog({ kind: "face", candidate });
      };
    },
    [busyKey, stateOf, setDialog],
  );

  const birthFor = useCallback((id: string) => births.find((birth) => birth.id === id), [births]);
  const birthActionsFor = useCallback(
    (id: string): ReadonlyArray<ZeropsMenuEntry> => {
      const birth = birthFor(id);
      if (birth === undefined) return [];
      const candidate = candidates.find((entry) => entry.project.id === birth.projectId);
      const key = candidate?.key ?? `birth:${birth.projectId ?? birth.id}`;
      const orgId = activeOrganization?.id;
      const busy = disabledBecause(busyKey === key ? MATE_ACTION_BUSY : undefined);
      return [
        // HQ's operation waiting for this person, its maker: their current token resumes it there.
        ...(orgId !== undefined &&
        sharedBirthPresentation(birth).actions.includes("continue-operation")
          ? [
              {
                id: "continue-operation",
                label: sharedBirthPresentation(birth).press,
                ...busy,
                onSelect: () => {
                  void write(key, async () => {
                    const { progress, evidence } = await operations.submit({
                      kind: "continue-operation",
                      orgId,
                      id: birth.deletion?.id ?? birth.id,
                      ...(birth.deletion !== undefined && birth.projectId !== null
                        ? { projectId: birth.projectId }
                        : {}),
                    });
                    const trouble = writeTrouble(progress, evidence);
                    if (trouble !== null) throw new Error(trouble);
                  });
                },
              },
            ]
          : []),
        ...(orgId !== undefined && sharedBirthPresentation(birth).actions.includes("end-operation")
          ? [
              {
                id: "end-operation",
                label: "End",
                variant: "destructive" as const,
                ...busy,
                onSelect: () => {
                  if (birth.deletion !== undefined && candidate !== undefined) {
                    setDialog({
                      kind: "end-operation",
                      candidate,
                      id: birth.deletion.id,
                      operationKind: "birth_deletion",
                    });
                    return;
                  }
                  setEndingBirth({
                    birthId: birth.id,
                    appId: birth.appId,
                    orgId,
                    key,
                    name: birth.intent?.placement.name ?? "Mate",
                  });
                },
              },
            ]
          : []),
        // Which request Delete sends is HQ's offer: the birth alone, or its project's deletion.
        ...(birth.deletion === undefined && birth.offers.includes("delete")
          ? [
              {
                id: "delete",
                label: "Delete",
                variant: "destructive" as const,
                ...busy,
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDeletingBirth({
                    birthId: birth.id,
                    orgId: activeOrganization?.id ?? "",
                    adopted: birth.adopted === true,
                    name: birth.intent?.placement.name ?? "Mate",
                  });
                },
              },
            ]
          : []),
        ...(birth.deletion === undefined &&
        birth.offers.includes("delete_project") &&
        candidate !== undefined
          ? [
              {
                id: "delete",
                label: "Delete",
                variant: "destructive" as const,
                ...busy,
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDialog({ kind: "delete", candidate, birth: true });
                },
              },
            ]
          : []),
      ];
    },
    [activeOrganization?.id, birthFor, busyKey, candidates, operations, setDialog, write],
  );

  const actionsFor = useCallback(
    (
      candidate: ZeropsCandidatePresentation,
      tags: ZeropsMembership,
      extraQuick: ReadonlyArray<ZeropsMenuEntry> = [],
    ): MateMenuActions => {
      const busyReason = busyKey === candidate.key ? MATE_ACTION_BUSY : undefined;
      const busy = disabledBecause(busyReason);
      // HQ's deletion of it waiting for its maker's fresh token: Continue, to its maker alone;
      // nothing else, as a Mate on its way off Zerops offers nothing.
      const endOn = (
        id: string,
        operationKind: string,
        standing: Parameters<typeof endProjectOperationIntent>[0],
      ) => {
        const intent = endProjectOperationIntent(
          standing,
          activeOrganization?.id,
          candidate.project.id,
        );
        return intent === undefined
          ? []
          : [
              {
                id,
                label: "End",
                variant: "destructive" as const,
                ...busy,
                onSelect: () =>
                  setDialog({ kind: "end-operation", candidate, id: intent.id, operationKind }),
              },
            ];
      };
      const deletion = mateDeletionOfProject(candidate.project);
      if (deletion.kind === "waiting") {
        const orgId = activeOrganization?.id;
        return {
          setupOnly: true,
          entries: [
            ...(deletion.yours && orgId !== undefined
              ? [
                  {
                    id: "continue-operation",
                    label: deletion.press,
                    ...busy,
                    onSelect: () => {
                      void write(candidate.key, async () => {
                        const { progress, evidence } = await operations.submit({
                          kind: "continue-operation",
                          orgId,
                          id: deletion.id,
                          projectId: candidate.project.id,
                        });
                        const trouble = writeTrouble(progress, evidence);
                        if (trouble !== null) throw new Error(trouble);
                      });
                    },
                  },
                ]
              : []),
            ...endOn("end-deletion", deletion.operationKind, deletion),
          ],
        };
      }
      const { menu, verbs, operates } = stateOf(candidate);
      if (menu === "none") return { setupOnly: false, entries: [] };
      if (menu === "outside") {
        return {
          setupOnly: true,
          entries: [
            {
              id: "open-in-platform",
              label: "Open in Platform",
              onSelect: () => {
                window.open(
                  zeropsProjectUrl(candidate.project.id),
                  "_blank",
                  "noopener,noreferrer",
                );
              },
            },
          ],
        };
      }
      if (menu === "birth") {
        const birth = births.find((birth) => birth.projectId === candidate.project.id);
        if (birth === undefined) return { setupOnly: true, entries: [] };
        return {
          setupOnly: true,
          entries: [
            ...birthActionsFor(birth.id),
            ...(birth.deleteHeld === true
              ? [
                  {
                    id: "delete-held",
                    label: "Delete",
                    variant: "destructive" as const,
                    disabled: true,
                    why: "Available once its setup finishes or stops",
                    onSelect: () => {},
                  },
                ]
              : []),
          ],
        };
      }
      // HQ's move, restart or hand-over of it, running or waiting for a fresh token: no second one
      // meanwhile, and the Continue HQ offers the reader gives it theirs.
      const moving = projectMoveOf(candidate.project);
      const moveRuns = moving.kind === "going" || moving.kind === "waiting";
      const moveBusyReason = moveRuns ? "Finish or end the current move first." : busyReason;
      const restarting = mateRestartOf(candidate.project);
      const restartRuns = restarting.kind === "going" || restarting.kind === "waiting";
      const change = mateProjectChangeOf(candidate.project.hq?.operation);
      const changeRuns = change?.open === true;
      const canRetry = operates && change?.standing.kind === "failed";
      const handingOver = mateHandOverOf(candidate.project);
      const handOverRuns = handingOver.kind === "going" || handingOver.kind === "waiting";
      const containerBusy = disabledBecause(
        changeRuns || restartRuns
          ? "Finish or end the current container operation first."
          : busyReason,
      );
      const orgId = activeOrganization?.id;
      const continueOn = (id: string, standing: typeof restarting) =>
        standing.kind === "waiting" && standing.yours && orgId !== undefined
          ? {
              id,
              label: standing.press,
              ...busy,
              onSelect: () => {
                void write(candidate.key, async () => {
                  const { progress, evidence } = await operations.submit({
                    kind: "continue-operation",
                    orgId,
                    id: standing.id,
                    projectId: candidate.project.id,
                  });
                  const trouble = writeTrouble(progress, evidence);
                  if (trouble !== null) throw new Error(trouble);
                });
              },
            }
          : undefined;
      const continueMove =
        moving.kind === "renamed-since" ? undefined : continueOn("continue-move", moving);
      const continueRestart = continueOn("continue-restart", restarting);
      const continueChange =
        change === undefined ? undefined : continueOn("continue-mate-change", change.standing);
      const continueHandOver = continueOn("continue-handover", handingOver);
      const deleteAction = verbs.delete
        ? {
            id: "delete",
            label: deleteMateVerb(projectNameInApp(candidate.project)),
            variant: "destructive" as const,
            ...busy,
            onSelect: () => {
              openDelete(candidate);
            },
          }
        : undefined;
      // A Mate still coming up holds Delete alone.
      if (menu === "setup")
        return { setupOnly: true, entries: deleteAction === undefined ? [] : [deleteAction] };
      const openFace = settings === true ? undefined : changeFace(candidate);
      const renameHeld = changeRuns ? RENAME_HELD_BY_CONTAINER : busyReason;
      const identityHeld =
        verbs.face === "offered"
          ? busyReason
          : verbs.rename
            ? renameHeld
            : "Waiting for HQ to confirm access to change the face.";
      const serverVersion = serverVersions.get(candidate.key);
      const quick: Array<ZeropsMenuEntry> = [];
      if (verbs.start || (canRetry && change?.kind === "mate_start")) {
        quick.push({
          id: "start",
          label: "Start",
          ...containerBusy,
          onSelect: () => start(candidate),
        });
      }
      if (verbs.restart) {
        quick.push({
          id: "restart",
          label: "Restart",
          ...containerBusy,
          onSelect: () => {
            setPress(UNPRESSED);
            setDialog({ kind: "restart", candidate });
          },
        });
      }
      if (verbs.stop || (canRetry && change?.kind === "mate_stop")) {
        quick.push({
          id: "stop",
          label: "Stop",
          ...containerBusy,
          onSelect: () => {
            setPress(UNPRESSED);
            setDialog({ kind: "stop", candidate });
          },
        });
      }
      quick.push(...extraQuick);
      const entries: ZeropsMenuEntry[] = [
        ...quick,
        ...(quick.length > 0 ? [{ id: "quick", separator: true } as const] : []),
        ...(settings === true && (verbs.rename || verbs.face !== "no")
          ? [
              {
                id: "identity",
                label: "Name and face",
                ...disabledBecause(identityHeld),
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDialog({ kind: "identity", candidate });
                },
              },
            ]
          : []),
        ...(settings !== true && verbs.rename
          ? [
              {
                id: "rename-agent",
                label: "Rename Mate",
                ...disabledBecause(renameHeld),
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDialog({ kind: "rename", candidate });
                },
              },
            ]
          : []),
        ...(openFace !== undefined
          ? [{ id: "face", label: CHANGE_FACE_VERB, ...busy, onSelect: openFace }]
          : settings !== true && verbs.face === "held"
            ? [
                {
                  id: "face",
                  label: CHANGE_FACE_VERB,
                  disabled: true,
                  why: "Waiting for HQ to confirm access to change the face.",
                  onSelect: () => {},
                },
              ]
            : []),
        ...(verbs.assign
          ? [
              {
                id: "assign",
                label: HAND_OVER_VERB,
                ...disabledBecause(
                  handOverRuns ? "Finish or end the current handover first." : busyReason,
                ),
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDialog({ kind: "assign", candidate });
                },
              },
            ]
          : []),
        // Who reaches the Mate's project: anyone may look, an owner or admin changes it there.
        ...(verbs.access
          ? [
              {
                id: "access",
                label: "Project access…",
                ...busy,
                onSelect: () => {
                  setDialog({ kind: "access", candidate });
                },
              },
            ]
          : []),
        ...(continueMove === undefined ? [] : [continueMove]),
        ...endOn("end-move", "project_move", moving),
        ...(continueRestart === undefined ? [] : [continueRestart]),
        ...endOn("end-restart", "mate_restart", restarting),
        ...(continueChange === undefined ? [] : [continueChange]),
        ...(change === undefined ? [] : endOn("end-mate-change", change.kind, change.standing)),
        ...(continueHandOver === undefined ? [] : [continueHandOver]),
        ...endOn("end-handover", "mate_handover", handingOver),
        ...(verbs.move !== "no"
          ? [
              {
                id: "move",
                label: tags.groupId === undefined ? "Move to a project" : "Change project or role",
                ...disabledBecause(
                  moveBusyReason ??
                    (verbs.move === "held"
                      ? "Waiting for HQ to confirm access to move this Mate."
                      : undefined),
                ),
                onSelect: () => askMove(candidate),
              },
            ]
          : []),
        ...(verbs.leave !== "no"
          ? [
              {
                id: "leave",
                label: "Leave the project",
                ...disabledBecause(
                  moveBusyReason ??
                    (verbs.leave === "held"
                      ? "Waiting for HQ to confirm access to leave this project."
                      : undefined),
                ),
                onSelect: () => {
                  setPress(UNPRESSED);
                  setDialog({ kind: "move", candidate, moveTo: {} });
                },
              },
            ]
          : []),
        // What takes the Mate away for good: last of the verbs, a line apart, in red.
        ...(deleteAction !== undefined
          ? [{ id: "delete-apart", separator: true } as const, deleteAction]
          : []),
        // The server's version, off the card and into the menu: a fact worth
        // finding, never a line under the Mate's name.
        ...(serverVersion === undefined
          ? []
          : [
              { id: "version", separator: true } as const,
              {
                id: "server-version",
                label: `Server ${serverVersion}`,
                disabled: true,
                onSelect: () => {},
              },
            ]),
      ];
      return { setupOnly: false, entries };
    },
    [
      activeOrganization?.id,
      askMove,
      birthActionsFor,
      births,
      busyKey,
      operations,
      write,
      changeFace,
      serverVersions,
      setDialog,
      settings,
      start,
      stateOf,
      openDelete,
    ],
  );

  const close = useCallback(() => {
    choiceRead.current.attempt += 1;
    setDialog(null);
  }, [setDialog]);
  const identity =
    dialog?.kind === "identity"
      ? (candidates.find(({ key }) => key === dialog.candidate.key) ?? dialog.candidate)
      : undefined;
  const identityVerbs = identity === undefined ? undefined : stateOf(identity).verbs;
  const validateName = (candidate: ZeropsCandidatePresentation, value: string) =>
    validateBotName(value, taken, {
      current: projectNameInApp(candidate.project),
      appName: readZeropsMembership(candidate.project).label,
    });
  const deletion =
    dialog?.kind === "delete" ? mateDeletionOfProject(dialog.candidate.project) : undefined;
  // What the Mate's own dialog says stays of its project, and whether it is the project's last.
  const mateOffer =
    dialog?.kind === "delete" ? deletionOfferFor(dialog.candidate).offer : undefined;
  const mateStays =
    mateOffer?.kind === "mate" || mateOffer?.kind === "last-mate-only"
      ? mateOffer.stays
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
  const movingMembership =
    movingCandidate === undefined ? undefined : readZeropsMembership(movingCandidate.project);
  const endingName =
    dialog?.kind === "end-operation"
      ? mateOperationEndTargetName(
          dialog.operationKind,
          projectNameInApp(dialog.candidate.project),
          readZeropsMembership(dialog.candidate.project).label,
        )
      : undefined;
  const dialogs = (
    <>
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
          projectId={dialog.candidate.project.id}
          name={projectNameInApp(dialog.candidate.project)}
          environmentId={dialog.candidate.environmentId ?? linkTarget(dialog.candidate)}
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
          projectId={dialog.candidate.project.id}
          name={projectNameInApp(dialog.candidate.project)}
          environmentId={dialog.candidate.environmentId ?? linkTarget(dialog.candidate)}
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
          initialValue={projectNameInApp(dialog.candidate.project)}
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
          title={`Rename ${projectNameInApp(dialog.candidate.project)}`}
          validate={(value) => validateName(dialog.candidate, value)}
        />
      ) : null}
      {identity === undefined || identityVerbs === undefined ? null : (
        <MateIdentitySheet
          key={identity.key}
          name={projectNameInApp(identity.project)}
          onClose={close}
          pending={press.pending || facePress.pending}
          {...(identityVerbs.rename
            ? {
                rename: {
                  validate: (value) => validateName(identity, value),
                  change: (value) => rename(identity, value, false),
                  error: press.error,
                  hold:
                    mateProjectChangeOf(identity.project.hq?.operation)?.open === true
                      ? RENAME_HELD_BY_CONTAINER
                      : undefined,
                },
              }
            : {})}
          {...(identityVerbs.face === "no"
            ? {}
            : {
                face: {
                  value: mateFaceOf(tints, identity.project),
                  error: facePress.error,
                  ...(identityVerbs.face === "offered"
                    ? { change: (face) => saveFace(identity, face, false) }
                    : {}),
                },
              })}
        />
      )}
      {dialog?.kind === "face" ? (
        <ZeropsChangeFaceDialog
          error={facePress.error}
          face={mateFaceOf(
            tints,
            // The face it wears now, a write landed since the dialog opened included.
            candidates.find((entry) => entry.project.id === dialog.candidate.project.id)?.project ??
              dialog.candidate.project,
          )}
          key={`face:${dialog.candidate.key}`}
          name={projectNameInApp(dialog.candidate.project)}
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
        <ZeropsProjectAccessDialog
          key={`access:${dialog.candidate.key}`}
          name={projectNameInApp(dialog.candidate.project)}
          onClose={close}
          projectId={dialog.candidate.project.id}
        />
      ) : null}
      {dialog?.kind === "assign" ? (
        <ZeropsAssignMateDialog
          error={press.error}
          key={`assign:${dialog.candidate.key}`}
          candidates={handOverCandidates(members.members, {
            grants: (candidates.find(({ key }) => key === dialog.candidate.key) ?? dialog.candidate)
              .project.userRoles,
            ownerUserId: projectPeople[dialog.candidate.project.id]?.owner?.userId,
            keyRefused: projectPeople[dialog.candidate.project.id]?.keyRefused,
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
          projectName={projectNameInApp(dialog.candidate.project)}
        />
      ) : null}
      {dialog?.kind === "move" && movingCandidate !== undefined ? (
        <ZeropsMoveToGroupDialog
          currentGroupId={movingMembership?.groupId}
          currentRole={movingMembership?.role}
          choices={
            dialog.moveTo === undefined
              ? { apps: [], newApp: [], none: false }
              : moveChoicesFor(movingCandidate, dialog.moveTo, dialog.refused)
          }
          reading={
            dialog.reading === true ||
            moveAwaitsPlacement(
              dialog.heldChanged?.from,
              movePlacementOf(movingMembership?.groupId, heldOf(movingCandidate.project)),
            )
          }
          readError={dialog.readError}
          onReadAgain={
            dialog.retryRead ? () => askMove(movingCandidate, dialog.heldChanged) : undefined
          }
          pending={press.pending}
          error={press.error}
          key={`move:${dialog.candidate.key}:${dialog.moveTo === undefined ? "reading" : "read"}:${movingMembership?.groupId}:${movingMembership?.role}`}
          onCancel={close}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onSubmit={(membership) => {
            move(movingCandidate, membership);
          }}
          open
          name={projectNameInApp(movingCandidate.project)}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ZeropsDeleteMateDialog
          error={press.error}
          failed={failedDeletion}
          key={`delete:${dialog.candidate.key}`}
          name={projectNameInApp(dialog.candidate.project)}
          onCancel={close}
          onConfirm={() => {
            deleteMate(dialog.candidate);
          }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open
          pending={press.pending}
          words={deleteMateWords({
            name: projectNameInApp(dialog.candidate.project),
            environment: projectNameInApp(dialog.candidate.project),
            services: deleteMateServiceCount(dialog.candidate),
            owner: colleagueOf(dialog.candidate),
            stays: mateStays,
          })}
        />
      ) : null}
      {deletingBirth === null ? null : (
        <ZeropsDeleteMateDialog
          error={press.error}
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
            if (current === undefined || !current.offers.includes("delete")) {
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
                if (isCurrent()) setPress({ pending: false, error: zeropsErrorMessage(cause) });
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
    </>
  );

  return {
    actionsFor,
    birthFor,
    birthActionsFor,
    start,
    dialogs,
    handOver,
    busyKey,
    trouble,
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
