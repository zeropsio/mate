import { useAtomValue } from "@effect/atom-react";
import { hqNavigationAnswered, shownHqMenuNavigationAtom } from "@t3tools/client-runtime/data";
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
import { taskCardSearch } from "../components/chat/taskCardReveal";
import { threadHasStarted } from "../components/ChatView.logic";
import { finalizePromotedDraftThreadByRef, useComposerDraftStore } from "../composerDraftStore";
import {
  resolveThreadRouteRef,
  resolveThreadRouteRenderState,
  resolveThreadRouteStage,
  THREAD_READ_PATIENCE_MS,
} from "../threadRoutes";
import { resolveThreadSyncPhase } from "../threadSync";
import { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { SidebarInset } from "~/components/ui/sidebar";
import { MateOpeningView } from "~/components/zerops/MateLinkStage";
import { Loading } from "~/components/ui/loading";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { workSearch } from "~/zerops/mainViewSwitch";
import { ObserveAuthorizationKeeper } from "~/zerops/useObserveAuthorization";
import { useThreadDetail, useThreadShell, useThreadStatus } from "../state/entities";
import { useEnvironmentQuery } from "../state/query";
import { environmentShell } from "../state/shell";
import { useEnvironmentThread } from "../state/threads";
import { RouteGateWords } from "./-routeGate";
import {
  useEnvironmentReachability,
  useRouteMate,
  useRouteMateProject,
} from "./-environmentTargets";

function ChatThreadRoutePending() {
  const threadRef = Route.useParams({ select: (params) => resolveThreadRouteRef(params) });
  const mate = useZeropsMate(threadRef?.environmentId ?? NO_ENVIRONMENT);
  const { projectId } = useRouteMateProject(threadRef?.environmentId ?? null);
  return threadRef === null || mate.kind === "nobody" ? (
    <SidebarInset className="h-svh min-h-0 overflow-hidden md:h-dvh">
      <Loading label="The conversation" shape="room" />
    </SidebarInset>
  ) : (
    <MateOpeningView threadRef={threadRef} projectId={projectId} />
  );
}

function ChatThreadRouteView() {
  const threadRef = Route.useParams({
    select: (params) => resolveThreadRouteRef(params),
  });
  const shell = useEnvironmentQuery(
    threadRef === null ? null : environmentShell.stateAtom(threadRef.environmentId),
  );
  const serverThreadShell = useThreadShell(threadRef);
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
    shell: shellStatus,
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
  // Its messages' read failed, or the list has named the thread for a while without them.
  const readFailed = Option.isSome(
    useEnvironmentThread(threadRef?.environmentId ?? null, threadRef?.threadId ?? null).error,
  );
  // HQ's answer names the header and adds rows of its own: an arrival waits for it too.
  const directoryAnswered = useAtomValue(shownHqMenuNavigationAtom, hqNavigationAnswered);
  // The route's Mate by the same project the root's gate reads (`useRouteMateProject`).
  const mateProject = useRouteMateProject(threadRef?.environmentId ?? null);
  const { stopped } = useRouteMate(mateProject.projectId, mateProject.serviceId);
  // The stage's one wait: for a named thread's messages and HQ's answer, the read's short
  // patience; for a thread nothing names yet, the route's deadline, after which the opening ends.
  // A verdict with words of its own (not answering, restarting, stopped) keeps saying them with
  // its way out: only a wait the gate says may end runs the deadline (`openingMayEnd`).
  const named = serverThreadShell !== null || serverThreadDetail !== null;
  const awaited = named
    ? !conversationShown && (serverThreadDetail === null || !directoryAnswered)
      ? "read"
      : null
    : renderState === "loading" &&
        routeMate.kind !== "nobody" &&
        openingMayEnd(reachability, stopped)
      ? "find"
      : null;
  const patienceSpent = usePatienceSpent(
    threadRef === null || awaited === null
      ? null
      : `${awaited}:${threadRef.environmentId}/${threadRef.threadId}`,
    awaited === "find" ? STILL_READING_PATIENCE_MS : THREAD_READ_PATIENCE_MS,
  );
  const stage = resolveThreadRouteStage({
    renderState,
    serverThreadShellExists: serverThreadShell !== null,
    conversationShown,
    nobodyLivesHere: routeMate.kind === "nobody",
    readGivenUp: readFailed || (awaited === "read" && patienceSpent),
    findGivenUp: awaited === "find" && patienceSpent,
    shellLive: shellStatus === "live",
    directoryAnswered,
    promotedDraft: draftThreadExists,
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
    return <MateOpeningView threadRef={threadRef} projectId={mateProject.projectId} />;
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
  // The task whose card the conversation opens at (`taskCardReveal`).
  validateSearch: (raw) => ({ ...taskCardSearch(raw), ...workSearch(raw) }),
  component: ChatThreadRouteView,
  pendingComponent: ChatThreadRoutePending,
  // This small wrapper stays ready during draft promotion. ChatViewBoundary owns the lazy
  // chat code inside the inset, so the router never hides the draft to load another wrapper.
  codeSplitGroupings: [],
});
