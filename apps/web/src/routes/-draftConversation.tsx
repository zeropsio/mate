import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import ChatViewBoundary from "~/components/ChatViewBoundary";
import {
  resolveDraftPromotionNavigationTarget,
  threadHasStarted,
} from "~/components/ChatView.logic";
import {
  markPromotedDraftThreadByRef,
  useBackgroundDraftSubmissionPending,
  useComposerDraftStore,
} from "~/composerDraftStore";
import type { DraftId } from "~/composerDraftId";
import { SidebarInset } from "~/components/ui/sidebar";
import { waitForDraftHeroTransition } from "~/components/chat/draftHeroTransition";
import { useOptimisticMessages } from "~/components/chat/useOptimisticMessages";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useThread, useThreadRefs } from "~/state/entities";
import { useMateStandUpHandOver } from "~/zerops/useMateStandUp";

/**
 * A conversation not yet on its server, held by this browser (`composerDraftStore`), under whatever
 * address shows it: a new thread's `/draft/$draftId`, or a new Mate's own view, which keeps its
 * `/mate/$projectId` while the first ask is written. Once the server holds it, the conversation's
 * own address (`/$environmentId/$threadId`) takes the route, so the address bar never keeps an id
 * only this browser resolves; one this browser no longer holds leads home.
 */
export function DraftConversation({ draftId }: { readonly draftId: DraftId }) {
  const navigate = useNavigate();
  const draftSession = useComposerDraftStore((store) => store.getDraftSession(draftId));
  const [optimisticMessages, setOptimisticMessages] = useOptimisticMessages(
    draftSession
      ? scopedThreadKey(scopeThreadRef(draftSession.environmentId, draftSession.threadId))
      : null,
  );
  const threadRefs = useThreadRefs();
  const inferredThreadRef = draftSession
    ? (threadRefs.find(
        (ref) =>
          ref.environmentId === draftSession.environmentId &&
          ref.threadId === draftSession.threadId,
      ) ?? null)
    : null;
  const serverThreadRef = draftSession?.promotedTo ?? inferredThreadRef;
  const serverThread = useThread(serverThreadRef);
  const serverThreadStarted = threadHasStarted(serverThread);
  const backgroundSubmissionPending = useBackgroundDraftSubmissionPending(serverThreadRef);
  // A new Mate's opening draft waits on its person's stand-up, which its server sends into a
  // conversation of its own: the draft hands over to it once it is there.
  const typed = useComposerDraftStore(
    (store) => (store.getComposerDraft(draftId)?.prompt ?? "").trim().length > 0,
  );
  const standUpThreadRef = useMateStandUpHandOver(
    draftSession ? { key: draftId, environmentId: draftSession.environmentId, typed } : null,
  );
  const canonicalThreadRef =
    resolveDraftPromotionNavigationTarget({
      serverThreadRef,
      serverThreadStarted,
      backgroundSubmissionPending,
      serverThreadMessages: serverThread?.messages ?? [],
      pendingMessageIds: optimisticMessages.map((message) => message.id),
    }) ?? (optimisticMessages.length === 0 ? standUpThreadRef : null);

  useEffect(() => {
    if (!inferredThreadRef || draftSession?.promotedTo) {
      return;
    }
    markPromotedDraftThreadByRef(inferredThreadRef);
  }, [draftSession?.promotedTo, inferredThreadRef]);

  useEffect(() => {
    if (!canonicalThreadRef) {
      return;
    }

    let cancelled = false;
    void waitForDraftHeroTransition().then(() => {
      if (cancelled) {
        return;
      }
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(canonicalThreadRef),
        replace: true,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [canonicalThreadRef, navigate]);

  // A draft this browser no longer holds leads home, never to an empty page.
  useEffect(() => {
    if (draftSession || canonicalThreadRef) return;
    void navigate({ to: "/", replace: true });
  }, [canonicalThreadRef, draftSession, navigate]);

  if (!draftSession) {
    return null;
  }

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none md:h-dvh">
      <ChatViewBoundary
        draftId={draftId}
        environmentId={draftSession.environmentId}
        threadId={draftSession.threadId}
        routeKind="draft"
        optimisticMessages={optimisticMessages}
        setOptimisticMessages={setOptimisticMessages}
        forceExpandedMobileComposer
      />
    </SidebarInset>
  );
}
