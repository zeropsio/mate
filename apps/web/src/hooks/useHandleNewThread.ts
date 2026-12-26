import {
  scopedProjectKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { DEFAULT_RUNTIME_MODE, type ScopedProjectRef, type ThreadId } from "@t3tools/contracts";
import { resolvePrimaryConversation } from "@t3tools/client-runtime/zerops";
import { useParams, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import {
  composerDraftHasUserContent,
  markPromotedDraftThreadByRef,
  type DraftThreadState,
  useComposerDraftStore,
} from "../composerDraftStore";
import { newDraftId, type DraftId } from "../composerDraftId";
import { newThreadId } from "../lib/utils";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "../logicalProject";
import { readThreadShell, readThreadShells, useProjects, useThread } from "../state/entities";
import { buildThreadRouteParams, resolveThreadRouteTarget } from "../threadRoutes";
import { firstDraftIn, keptProject } from "../zerops/firstWords";
import { zeropsMateAt } from "../zerops/mateIdentities";
import { useZeropsMateDirectory } from "../zerops/useZeropsMates";
import { useClientSettings } from "./useSettings";

interface NewThreadWorkspaceOptions {
  branch?: string | null;
  worktreePath?: string | null;
}

// The workspace options the caller passed explicitly, shaped for the draft
// store: absent keys stay absent so they never overwrite existing draft
// state. Every reuse path applies exactly this set.
function pickExplicitWorkspaceOptions(options: NewThreadWorkspaceOptions | undefined) {
  return {
    ...(options?.branch !== undefined ? { branch: options.branch } : {}),
    ...(options?.worktreePath !== undefined ? { worktreePath: options.worktreePath } : {}),
  };
}

export function useNewThreadHandler() {
  const projects = useProjects();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  // Which environments a Mate lives in: there, a request for a new thread
  // opens the Mate's main chat instead.
  const mates = useZeropsMateDirectory();
  const router = useRouter();
  const getCurrentRouteTarget = useCallback(() => {
    const currentRouteParams = router.state.matches[router.state.matches.length - 1]?.params ?? {};
    return resolveThreadRouteTarget(currentRouteParams);
  }, [router]);

  return useCallback(
    (
      projectRef: ScopedProjectRef,
      options?: {
        branch?: string | null;
        worktreePath?: string | null;
        replace?: boolean;
        /** Prepare a draft for the Mate page, whose opening owns navigation. */
        destination?: "prepare";
        /**
         * Move the viewed draft's typed content (prompt + images) into the
         * draft this request lands on. Set by the draft repo picker: the
         * user started writing in the wrong project and the text should
         * follow them. Explicit new-thread surfaces leave this unset and
         * keep mint-fresh semantics.
         */
        carryComposerContent?: boolean;
        /**
         * Start over: create a thread even where a Mate lives. Set when the
         * Mate's conversation was just archived — the redirect below would
         * otherwise read a projection that may not know yet and reopen it.
         */
        fresh?: boolean;
      },
      // Which draft the thread ended up in, so a caller that has something to put in it — a
      // prepared checkout, a task to write — addresses that one rather than looking the project
      // up again and finding whichever draft it happens to hold.
    ): Promise<{ draftId: DraftId; threadId: ThreadId } | null> => {
      const {
        getComposerDraft,
        getDraftSessionByLogicalProjectKey,
        getDraftSession,
        getDraftThread,
        applyStickyState,
        moveComposerPromptAndImages,
        setDraftThreadContext,
        setLogicalProjectDraftThreadId,
        setModelSelection,
      } = useComposerDraftStore.getState();
      const currentRouteTarget = getCurrentRouteTarget();
      const openDraft = (draftId: DraftId) =>
        options?.destination === "prepare"
          ? Promise.resolve()
          : router.navigate({
              to: "/draft/$draftId",
              params: { draftId },
              replace: options?.replace ?? false,
            });
      // Where a Mate lives, a request for a new thread opens the Mate's main
      // chat — typed content following when the caller carries it — and
      // creates nothing: a Mate talks in one conversation, and a new one
      // takes its place only when the person starts over (`fresh`).
      // Where that is not known yet — a Zerops environment the candidate list
      // has not reached, or one whose server has not said where it runs — a
      // conversation already there opens too: opening one is undone by a
      // click, a stray chat is not. An environment whose server runs outside
      // Zerops is nobody's (`withEnvironmentsOutsideZerops`) and gets its
      // new thread.
      const mateConversation =
        options?.fresh !== true && zeropsMateAt(mates, projectRef.environmentId).kind !== "nobody"
          ? resolvePrimaryConversation(
              readThreadShells().filter(
                (thread) => thread.environmentId === projectRef.environmentId,
              ),
            ).primary
          : undefined;
      if (mateConversation !== undefined) {
        if (options?.destination === "prepare") return Promise.resolve(null);
        return (async () => {
          const ref = scopeThreadRef(projectRef.environmentId, mateConversation.id);
          if (
            options?.carryComposerContent === true &&
            currentRouteTarget?.kind === "draft" &&
            composerDraftHasUserContent(getComposerDraft(currentRouteTarget.draftId)) &&
            !composerDraftHasUserContent(getComposerDraft(ref))
          ) {
            moveComposerPromptAndImages(currentRouteTarget.draftId, ref);
          }
          await router.navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(ref),
            replace: options?.replace ?? false,
          });
          return null;
        })();
      }
      // A new thread carries the user's *working mode* from the thread being
      // viewed: model (including options like reasoning effort and context
      // window) and permission mode. Branch, worktree, and
      // env mode never carry implicitly — those come from the configured
      // defaults unless the caller passes them explicitly.
      const carrySourceShell =
        currentRouteTarget?.kind === "server"
          ? readThreadShell(currentRouteTarget.threadRef)
          : null;
      const carrySourceDraft =
        currentRouteTarget?.kind === "draft" ? getDraftSession(currentRouteTarget.draftId) : null;
      // Composer overrides win over the persisted thread state — they are
      // what the user currently sees in the composer controls.
      const carrySourceComposer = currentRouteTarget
        ? getComposerDraft(
            currentRouteTarget.kind === "server"
              ? currentRouteTarget.threadRef
              : currentRouteTarget.draftId,
          )
        : null;
      const composerActiveProvider = carrySourceComposer?.activeProvider ?? null;
      const composerModelSelection = composerActiveProvider
        ? (carrySourceComposer?.modelSelectionByProvider[composerActiveProvider] ?? null)
        : null;
      const carryModelSelection =
        composerModelSelection ?? carrySourceShell?.modelSelection ?? null;
      const carryRuntimeMode =
        carrySourceComposer?.runtimeMode ??
        carrySourceShell?.runtimeMode ??
        carrySourceDraft?.runtimeMode ??
        null;
      // Content only moves when the caller opted in and the user is looking
      // at a draft. The content check happens at move time, not here: the
      // paths below await, and text typed during those awaits must still
      // come along.
      const carryContentSourceDraftId =
        options?.carryComposerContent === true && currentRouteTarget?.kind === "draft"
          ? currentRouteTarget.draftId
          : null;
      const carryComposerContentTo = (destinationDraftId: DraftId) => {
        if (
          carryContentSourceDraftId &&
          carryContentSourceDraftId !== destinationDraftId &&
          // Never clobber a destination the user already invested in — the
          // move overwrites the destination prompt, so a concurrent repo
          // change that carried content first must win.
          !composerDraftHasUserContent(getComposerDraft(destinationDraftId)) &&
          composerDraftHasUserContent(getComposerDraft(carryContentSourceDraftId))
        ) {
          moveComposerPromptAndImages(carryContentSourceDraftId, destinationDraftId);
        }
      };
      const project = projects.find(
        (candidate) =>
          candidate.id === projectRef.projectId &&
          candidate.environmentId === projectRef.environmentId,
      );
      const logicalProjectKey = project
        ? deriveLogicalProjectKeyFromSettings(project, projectGroupingSettings)
        : scopedProjectKey(projectRef);
      const hasBranchOption = options?.branch !== undefined;
      const hasWorktreePathOption = options?.worktreePath !== undefined;
      // A Mate has one first conversation: written before the Mate named its project, it is found
      // again under whichever project it was kept.
      const storedDraftThread =
        getDraftSessionByLogicalProjectKey(logicalProjectKey) ??
        (options?.destination === "prepare" ? firstDraftIn(projectRef.environmentId) : null);
      const storedDraftThreadRef = storedDraftThread
        ? scopeThreadRef(storedDraftThread.environmentId, storedDraftThread.threadId)
        : null;
      const reusableStoredDraftThread =
        storedDraftThread !== null &&
        storedDraftThread.promotedTo == null &&
        storedDraftThreadRef !== null &&
        readThreadShell(storedDraftThreadRef) === null
          ? storedDraftThread
          : null;
      if (storedDraftThreadRef && reusableStoredDraftThread === null) {
        markPromotedDraftThreadByRef(storedDraftThreadRef);
      }
      // Reuse empty drafts. A draft with typed text or attachments keeps its
      // own route while this request creates another draft. A Mate nobody has
      // written to yet has no such route: its page opens on what was typed.
      const reusedDraftThread =
        reusableStoredDraftThread &&
        (options?.destination === "prepare" ||
          !composerDraftHasUserContent(getComposerDraft(reusableStoredDraftThread.draftId)))
          ? reusableStoredDraftThread
          : null;
      const latestActiveDraftThread: DraftThreadState | null = currentRouteTarget
        ? currentRouteTarget.kind === "server"
          ? getDraftThread(currentRouteTarget.threadRef)
          : getDraftSession(currentRouteTarget.draftId)
        : null;
      if (reusedDraftThread) {
        return (async () => {
          const isDraftAlreadyOpen =
            currentRouteTarget?.kind === "draft" &&
            currentRouteTarget.draftId === reusedDraftThread.draftId;
          const hasExplicitWorkspaceOption = hasBranchOption || hasWorktreePathOption;
          // Resurrecting an empty stored draft must not resurrect its stale
          // context: explicit workspace options win outright; otherwise the
          // env context resets to the configured defaults so drafts seeded
          // before a defaults change (or by the old carry-over behavior) stop
          // landing on "current checkout" branches forever. When the draft is
          // already open and no options were passed, leave it alone entirely —
          // the user may have just picked a branch in the composer.
          let workspaceContext: NewThreadWorkspaceOptions | null = null;
          if (hasExplicitWorkspaceOption) {
            workspaceContext = pickExplicitWorkspaceOptions(options);
          } else if (!isDraftAlreadyOpen && options?.destination !== "prepare") {
            workspaceContext = { branch: null, worktreePath: null };
          }
          if (workspaceContext) {
            setDraftThreadContext(reusedDraftThread.draftId, {
              ...workspaceContext,
              ...(carryRuntimeMode ? { runtimeMode: carryRuntimeMode } : {}),
            });
            if (carryModelSelection) {
              // The carried selection is a complete snapshot of the viewed
              // thread's model state: absent options mean "no options", not
              // "keep the stale draft's options".
              setModelSelection(reusedDraftThread.draftId, carryModelSelection, {
                replaceOptions: true,
              });
            }
          }
          // The workspace context must also ride along here: when projectRef
          // targets a different physical member of the logical project,
          // createDraftThreadState treats the remap as a project change and
          // would otherwise wipe branch/worktree, undoing the write above.
          setLogicalProjectDraftThreadId(
            logicalProjectKey,
            keptProject(projectRef, reusedDraftThread),
            reusedDraftThread.draftId,
            {
              threadId: reusedDraftThread.threadId,
              ...workspaceContext,
              ...(carryRuntimeMode && workspaceContext ? { runtimeMode: carryRuntimeMode } : {}),
            },
          );
          carryComposerContentTo(reusedDraftThread.draftId);
          const opened = {
            draftId: reusedDraftThread.draftId,
            threadId: reusedDraftThread.threadId,
          };
          // Navigating to the draft already open would push a duplicate
          // history entry.
          const routeTargetAfterWrites = getCurrentRouteTarget();
          if (
            routeTargetAfterWrites?.kind === "draft" &&
            routeTargetAfterWrites.draftId === reusedDraftThread.draftId
          ) {
            return opened;
          }
          await openDraft(reusedDraftThread.draftId);
          return opened;
        })();
      }

      if (
        latestActiveDraftThread &&
        currentRouteTarget?.kind === "draft" &&
        latestActiveDraftThread.logicalProjectKey === logicalProjectKey &&
        latestActiveDraftThread.promotedTo == null &&
        // Same content rule as above: a new-thread request while viewing an
        // invested draft mints a fresh one instead of repurposing it.
        !composerDraftHasUserContent(getComposerDraft(currentRouteTarget.draftId))
      ) {
        if (hasBranchOption || hasWorktreePathOption) {
          setDraftThreadContext(currentRouteTarget.draftId, pickExplicitWorkspaceOptions(options));
        }
        setLogicalProjectDraftThreadId(logicalProjectKey, projectRef, currentRouteTarget.draftId, {
          threadId: latestActiveDraftThread.threadId,
          createdAt: latestActiveDraftThread.createdAt,
          runtimeMode: latestActiveDraftThread.runtimeMode,
          ...pickExplicitWorkspaceOptions(options),
        });
        return Promise.resolve({
          draftId: currentRouteTarget.draftId,
          threadId: latestActiveDraftThread.threadId,
        });
      }

      const draftId = newDraftId();
      const threadId = newThreadId();
      const createdAt = new Date().toISOString();
      return (async () => {
        setLogicalProjectDraftThreadId(logicalProjectKey, projectRef, draftId, {
          threadId,
          createdAt,
          branch: options?.branch ?? null,
          worktreePath: options?.worktreePath ?? null,
          runtimeMode: carryRuntimeMode ?? DEFAULT_RUNTIME_MODE,
        });
        applyStickyState(draftId);
        if (carryModelSelection) {
          // After sticky state so the viewed thread's exact selection
          // (model + options like effort and context window) wins over the
          // globally sticky one. replaceOptions: the carried selection is a
          // complete snapshot — absent options mean "no options", not "keep
          // whatever sticky state just wrote".
          setModelSelection(draftId, carryModelSelection, { replaceOptions: true });
        }
        carryComposerContentTo(draftId);

        await openDraft(draftId);
        return { draftId, threadId };
      })();
    },
    [getCurrentRouteTarget, mates, projectGroupingSettings, projects, router],
  );
}

export function useHandleNewThread() {
  const routeTarget = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  const routeThreadRef = routeTarget?.kind === "server" ? routeTarget.threadRef : null;
  const activeThread = useThread(routeThreadRef);
  const getDraftThread = useComposerDraftStore((store) => store.getDraftThread);
  const activeDraftThread = useComposerDraftStore(() =>
    routeTarget
      ? routeTarget.kind === "server"
        ? getDraftThread(routeTarget.threadRef)
        : useComposerDraftStore.getState().getDraftSession(routeTarget.draftId)
      : null,
  );
  const projects = useProjects();
  const [firstProject] = projects;
  const handleNewThread = useNewThreadHandler();

  return {
    activeDraftThread,
    activeThread,
    defaultProjectRef: firstProject
      ? scopeProjectRef(firstProject.environmentId, firstProject.id)
      : null,
    handleNewThread,
    routeThreadRef,
  };
}
