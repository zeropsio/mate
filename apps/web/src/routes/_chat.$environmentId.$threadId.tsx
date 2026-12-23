import { useAtomValue } from "@effect/atom-react";
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import {
  openingEndPhrase,
  openingMayEnd,
  reachabilityRefusalWords,
} from "@t3tools/client-runtime/zerops/environments";
import { STILL_READING_PATIENCE_MS } from "@t3tools/client-runtime/zerops/projections";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import ChatViewBoundary from "../components/ChatViewBoundary";
import { taskCardSearch } from "../components/chat/taskCardSearch";
import { designLinkSearch } from "../components/zerops/designs/app/designLink";
import { threadHasStarted } from "../components/ChatView.logic";
import { finalizePromotedDraftThreadByRef, useComposerDraftStore } from "../composerDraftStore";
import {
  resolveThreadRouteRenderState,
  resolveThreadRouteStage,
  useOpenMate,
} from "../threadRoutes";
import { resolveThreadSyncPhase } from "../threadSync";
import { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { SidebarInset } from "~/components/ui/sidebar";
import { LazyOpeningView } from "~/components/zerops/MateLinkStageLazy";
import { Loading } from "~/components/ui/loading";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { ObserveAuthorizationKeeper } from "~/zerops/useObserveAuthorization";
import { useShownThreadShell, useKnownAtOnce } from "~/zerops/knownAtOnce";
import { useThreadDetail, useThreadStatus } from "../state/entities";
import { useEnvironmentQuery } from "../state/query";
import { environmentShell } from "../state/shell";
import { useEnvironmentThread } from "../state/threads";
import { RouteGateWords } from "./-routeGate";
import { useEnvironmentReachability, useRouteMate } from "./-environmentTargets";

function ChatThreadRoutePending() {
  const { draftId, threadRef, projectId } = useOpenMate();
  const mate = useZeropsMate(threadRef?.environmentId ?? NO_ENVIRONMENT);
  const standIn = (
    <SidebarInset className="h-svh min-h-0 overflow-hidden md:h-dvh">
      <Loading label="The conversation" shape="room" />
    </SidebarInset>
  );
  return threadRef === null || draftId !== null || mate.kind === "nobody" ? (
    standIn
  ) : (
    <LazyOpeningView projectId={projectId} standIn={standIn} threadRef={threadRef} />
  );
}

/**
 * The conversation this route draws. The address leaves it a moment before the next page is ready:
 * until that page takes its place the conversation stands, never an empty column between the two,
 * and the page's transition has something to leave (`pageTransitions.ts`).
 */
function useStandingMate(): ReturnType<typeof useOpenMate> {
  const named = useOpenMate();
  const [stood, setStood] = useState(named);
  if (named.threadRef !== null && named !== stood) setStood(named);
  return named.threadRef === null && named.draftId === null ? stood : named;
}

function ChatThreadRouteView() {
  const openMate = useStandingMate();
  const { projectId, serviceId } = openMate;
  // The draft route owns its handover even if the previous server route is still mounted.
  const threadRef = openMate.draftId === null ? openMate.threadRef : null;
  const shell = useEnvironmentQuery(
    threadRef === null ? null : environmentShell.stateAtom(threadRef.environmentId),
  );
  const serverThreadShell = useShownThreadShell(threadRef);
  const knownAhead = useKnownAtOnce();
  const serverThreadDetail = useThreadDetail(threadRef);
  const serverThreadStatus = useThreadStatus(threadRef);
  const draftThreadExists = useComposerDraftStore((store) =>
    threadRef ? store.getDraftThreadByRef(threadRef) !== null : false,
  );
  const draftThread = useComposerDraftStore((store) =>
    threadRef ? store.getDraftThreadByRef(threadRef) : null,
  );
  const shellStatus = shell.data?.status ?? "empty";
  const renderState = resolveThreadRouteRenderState({
    serverThreadShellExists: serverThreadShell !== null,
    serverThreadDetailExists: serverThreadDetail !== null,
    serverThreadDetailDeleted: serverThreadStatus === "deleted",
    draftThreadExists,
    threadsListed: useAtomValue(
      threadRef === null ? NOT_LISTED : environmentShell.threadsListedAtom(threadRef.environmentId),
    ),
  });
  const threadSyncPhase = resolveThreadSyncPhase({
    detailExists: serverThreadDetail !== null,
    shellExists: serverThreadShell !== null,
    status: serverThreadStatus,
  });
  const serverThreadStarted = threadHasStarted(serverThreadDetail);
  const routeMate = useZeropsMate(threadRef?.environmentId ?? NO_ENVIRONMENT);
  const reachability = useEnvironmentReachability(threadRef?.environmentId ?? null);
  // HQ's words where it refused the last attempt to enter the Mate, said under an opening's end.
  const refusal = reachabilityRefusalWords(reachability);
  const [conversationShown, setConversationShown] = useState(false);
  // Its messages' read failed: the conversation opens from its list entry.
  const readFailed = Option.isSome(
    useEnvironmentThread(threadRef?.environmentId ?? null, threadRef?.threadId ?? null).error,
  );
  const { stopped } = useRouteMate(projectId, serviceId);
  // The stage's one wait: for a thread nothing names yet, the route's deadline, after which the
  // opening ends. A verdict with words of its own (not answering, restarting, stopped) keeps saying
  // them with its way out: only a wait the gate says may end runs the deadline (`openingMayEnd`).
  const finding =
    serverThreadShell === null &&
    serverThreadDetail === null &&
    renderState === "loading" &&
    routeMate.kind !== "nobody" &&
    openingMayEnd(reachability, stopped);
  const findGivenUp = usePatienceSpent(
    threadRef === null || !finding ? null : `${threadRef.environmentId}/${threadRef.threadId}`,
    STILL_READING_PATIENCE_MS,
  );
  const stage = resolveThreadRouteStage({
    renderState,
    serverThreadShellExists: serverThreadShell !== null,
    conversationShown: conversationShown || knownAhead,
    nobodyLivesHere: routeMate.kind === "nobody",
    readFailed,
    findGivenUp,
    shellLive: shellStatus === "live",
  });
  // Once shown, the pane keeps its conversation through a switch to one still being read.
  if (stage === "conversation" && !conversationShown) setConversationShown(true);
  useEffect(() => {
    if (!threadRef || !serverThreadStarted || !draftThread) {
      return;
    }
    finalizePromotedDraftThreadByRef(threadRef);
  }, [draftThread, serverThreadStarted, threadRef]);
  // Once per arrival at a thread: a resync that briefly takes the content away
  // records nothing again, so `t` after a reload is the reload's latency.
  const contentReady = renderState === "ready";
  const environmentId = threadRef?.environmentId;
  const threadId = threadRef?.threadId;
  const arrivalRef = useRef<{ thread: string; marked: boolean } | null>(null);
  useEffect(() => {
    if (environmentId === undefined || threadId === undefined) return;
    const thread = `${environmentId}/${threadId}`;
    if (arrivalRef.current?.thread !== thread) arrivalRef.current = { thread, marked: false };
    if (!contentReady || arrivalRef.current.marked) return;
    arrivalRef.current.marked = true;
    mateDiagnostics.record({ kind: "thread-content", environmentId, threadId });
  }, [contentReady, environmentId, threadId]);

  if (!threadRef) {
    return null;
  }

  // Its conversation not read yet (a reload, before the catalog names its thread or its messages
  // arrive): the Mate's own view, its header's place held until the directory names who lives
  // here, until the whole conversation takes over — never a blank pane, never a guessed face.
  if (stage === "opening") {
    return (
      <LazyOpeningView
        projectId={projectId}
        standIn={
          <SidebarInset className="h-svh min-h-0 overflow-hidden md:h-dvh">
            <Loading label="The conversation" shape="room" />
          </SidebarInset>
        }
        threadRef={threadRef}
      />
    );
  }

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none md:h-dvh">
      <ObserveAuthorizationKeeper environmentId={threadRef.environmentId} />
      {stage === "conversation" ? (
        <ChatViewBoundary
          waiting={<ChatThreadRoutePending />}
          environmentId={threadRef.environmentId}
          threadId={threadRef.threadId}
          routeKind="server"
          threadSyncPhase={threadSyncPhase}
        />
      ) : stage === "quiet" ? null : (
        <RouteGateWords
          phrase={openingEndPhrase(stage, refusal)}
          projectId={null}
          environmentId={threadRef.environmentId}
        />
      )}
    </SidebarInset>
  );
}

const NO_ENVIRONMENT = EnvironmentId.make("none");
const NOT_LISTED = Atom.make(false).pipe(Atom.withLabel("thread-route:not-listed"));

/** Whether `ms` has passed since `key` began to be waited on; a new key (or none) starts over. */
function usePatienceSpent(key: string | null, ms: number): boolean {
  const [spent, setSpent] = useState<string | null>(null);
  useEffect(() => {
    if (key === null) return;
    const timer = window.setTimeout(() => setSpent(key), ms);
    return () => window.clearTimeout(timer);
  }, [key, ms]);
  return key !== null && spent === key;
}

export const Route = createFileRoute("/_chat/$environmentId/$threadId")({
  // The task whose card the conversation opens at (`taskCardReveal`), and a design's screen it
  // opens beside it (`designLinkSearch`).
  validateSearch: (raw: Record<string, unknown>) => ({
    ...taskCardSearch(raw),
    ...designLinkSearch(raw),
  }),
  component: ChatThreadRouteView,
  pendingComponent: ChatThreadRoutePending,
  // This small wrapper stays ready during draft promotion. ChatViewBoundary owns the lazy
  // chat code inside the inset, so the router never hides the draft to load another wrapper.
  codeSplitGroupings: [],
});
