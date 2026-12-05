import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentShellStatus } from "@t3tools/client-runtime/state/shell";
import type { OpeningEnd } from "@t3tools/client-runtime/zerops/environments";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import type { AnyRouter } from "@tanstack/react-router";
import { createContext, useContext } from "react";
import type { DraftId } from "./composerDraftStore";

type ThreadRouteTarget =
  | {
      kind: "server";
      threadRef: ScopedThreadRef;
    }
  | {
      kind: "draft";
      draftId: DraftId;
    };

type DraftThreadRouteState = {
  environmentId: EnvironmentId;
  promotedTo?: ScopedThreadRef | null;
};

type ThreadRouteRenderState = "loading" | "ready" | "missing";

/**
 * The thread gate (DESIGN §4.8): the thread is missing only when its environment's shell is
 * `live` and lacks it while the list that would name it has answered whole, or when the server
 * deleted its detail. A shell that is empty, cached or still synchronizing proves nothing absent,
 * nor does a live shell before an engine Mate's conversation rows first answer — the rows, not
 * the shell, list its conversations — so the route waits on its environment's reachability,
 * which the route gate above it shows.
 */
export function resolveThreadRouteRenderState(input: {
  shell: EnvironmentShellStatus;
  serverThreadShellExists: boolean;
  serverThreadDetailExists: boolean;
  serverThreadDetailDeleted: boolean;
  draftThreadExists: boolean;
  /** The list naming the environment's conversations has answered whole (`threadsListedAtom`). */
  threadsListed: boolean;
}): ThreadRouteRenderState {
  if (input.serverThreadDetailExists || input.draftThreadExists) {
    return "ready";
  }
  if (input.serverThreadDetailDeleted) {
    return "missing";
  }
  return input.shell === "live" && input.threadsListed && !input.serverThreadShellExists
    ? "missing"
    : "loading";
}

/**
 * How long a listed conversation's opening waits for its messages before the conversation opens
 * from its list entry (its header, its own "Loading messages…", a composer ready). Three times the
 * beat (1 s) after which the opening says its line: a reload's list entry and
 * messages come over the Mate's one socket, so messages not here by then are not coming soon — a
 * Mate stopped, a connection blocked — and the person gets a composer rather than a stage.
 */
export const THREAD_READ_PATIENCE_MS = 3_000;

/**
 * What a thread's route draws: the Mate's opening, the conversation, nothing where nobody lives,
 * or the opening's end without it — its absence read, or the route's deadline passed with nothing
 * naming it (`openingEndPhrase`).
 */
type ThreadRouteStage = "opening" | "conversation" | "quiet" | OpeningEnd;

/**
 * The thread route's stage. Arriving (no conversation on screen yet in this pane), it holds the
 * Mate's opening until the conversation's messages are read, so the conversation's first frame is
 * whole — header, messages and composer at once — rather than a header over an empty pane. A pane
 * already showing a conversation keeps it while the next one's messages are read (it repaints that
 * thread's last timeline meanwhile). Arriving, it also waits for HQ's answer, which names the
 * header and adds rows of its own. Where nobody lives, there is no Mate's view to hold; where the
 * messages or HQ's answer do not come, the opening hands over after a short wait; where nothing
 * names the thread by the route's deadline, the opening ends saying why: its Mate not answering,
 * or, where it answers, the conversation not found.
 */
export function resolveThreadRouteStage(input: {
  readonly renderState: ThreadRouteRenderState;
  readonly serverThreadShellExists: boolean;
  /** This pane has shown a conversation since the route mounted. */
  readonly conversationShown: boolean;
  /** The directory has decided no Mate lives in the route's environment. */
  readonly nobodyLivesHere: boolean;
  /**
   * Waiting on its messages is over: their read failed, or `THREAD_READ_PATIENCE_MS` passed since
   * the list named the thread.
   */
  readonly readGivenUp: boolean;
  /**
   * The route's deadline (`STILL_READING_PATIENCE_MS`) passed while nothing named the thread: no
   * row of it in its environment's shell and no detail of it.
   */
  readonly findGivenUp: boolean;
  /** Its environment's shell is live: its Mate answers, and has not named this conversation. */
  readonly shellLive: boolean;
  /**
   * HQ has answered for the directory (or refused, or stopped being asked often): until then the
   * header's identity and the rows HQ's facts add are the last visit's, and land after the reveal.
   */
  readonly directoryAnswered: boolean;
  /** The conversation is a draft just promoted on this screen: it is on screen already. */
  readonly promotedDraft: boolean;
}): ThreadRouteStage {
  const arriving =
    !input.conversationShown &&
    !input.promotedDraft &&
    !input.nobodyLivesHere &&
    !input.directoryAnswered &&
    !input.readGivenUp;
  if (input.renderState === "ready") return arriving ? "opening" : "conversation";
  if (input.renderState === "missing") return "missing";
  if (
    input.serverThreadShellExists &&
    (input.conversationShown || input.nobodyLivesHere || input.readGivenUp)
  ) {
    return "conversation";
  }
  if (input.nobodyLivesHere) return "quiet";
  if (input.findGivenUp && !input.serverThreadShellExists)
    return input.shellLive ? "not-found" : "not-answering";
  return "opening";
}

export function buildThreadRouteParams(ref: ScopedThreadRef): {
  environmentId: EnvironmentId;
  threadId: ThreadId;
} {
  return {
    environmentId: ref.environmentId,
    threadId: ref.threadId,
  };
}

export function buildDraftThreadRouteParams(draftId: DraftId): {
  draftId: DraftId;
} {
  return { draftId };
}

export function resolveThreadRouteRef(
  params: Partial<Record<"environmentId" | "threadId", string | undefined>>,
): ScopedThreadRef | null {
  if (!params.environmentId || !params.threadId) {
    return null;
  }

  return scopeThreadRef(params.environmentId as EnvironmentId, params.threadId as ThreadId);
}

export function resolveThreadRouteTarget(
  params: Partial<Record<"environmentId" | "threadId" | "draftId", string | undefined>>,
): ThreadRouteTarget | null {
  if (params.environmentId && params.threadId) {
    return {
      kind: "server",
      threadRef: scopeThreadRef(params.environmentId as EnvironmentId, params.threadId as ThreadId),
    };
  }

  if (!params.draftId) {
    return null;
  }

  return {
    kind: "draft",
    draftId: params.draftId as DraftId,
  };
}

type OpenMateTarget = ThreadRouteTarget | { kind: "mate"; projectId: string };

/** The destination is known before its guard commits the next set of matches. */
export function selectOpenMatePathname(state: AnyRouter["state"]): string {
  return state.location.pathname;
}

export function matchOpenMateRoute(
  pathname: string,
  match: AnyRouter["getMatchedRoutes"],
): OpenMateTarget | null {
  const { foundRoute, routeParams } = match(pathname);
  if (routeParams["**"]) return null;
  switch (foundRoute?.id) {
    case "/_chat/$environmentId/$threadId":
    case "/_chat/draft/$draftId":
      return resolveThreadRouteTarget(routeParams);
    case "/_chat/mate/$projectId":
      return { kind: "mate", projectId: routeParams.projectId! };
    case "/_chat/mate/new/$birthId":
      return { kind: "mate", projectId: routeParams.birthId! };
    default:
      return null;
  }
}

export interface OpenMateRoute {
  /** The menu reveals once per Mate. Threads and drafts in the same Mate share its key. */
  readonly conversationKey: string | null;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly draftId: DraftId | null;
  readonly projectId: string | null;
  readonly serviceId: string | undefined;
  readonly resolving: boolean;
}

export function resolveOpenMateConversation(
  target: OpenMateTarget | null,
  draftThread: DraftThreadRouteState | null,
) {
  const draftId = target?.kind === "draft" ? target.draftId : null;
  const threadRef =
    target?.kind === "server" ? target.threadRef : (draftThread?.promotedTo ?? null);
  const environmentId = threadRef?.environmentId ?? draftThread?.environmentId ?? null;
  const projectId = target?.kind === "mate" ? target.projectId : null;
  return {
    conversationKey: projectId ?? environmentId,
    environmentId,
    threadRef,
    draftId,
    projectId,
  };
}

const OpenMateContext = createContext<OpenMateRoute>({
  conversationKey: null,
  environmentId: null,
  threadRef: null,
  draftId: null,
  projectId: null,
  serviceId: undefined,
  resolving: false,
});
export const OpenMateRouteProvider = OpenMateContext.Provider;

/** The signed-in root supplies one conversation for the shell, menu and route views. */
export function useOpenMate(): OpenMateRoute {
  return useContext(OpenMateContext);
}
