import type {
  EnvironmentId,
  ScopedProjectRef,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  resolvePrimaryConversation,
  type ZeropsConversationCandidate,
} from "@t3tools/client-runtime/zerops";
import type { DraftId } from "~/composerDraftId";
import {
  mateSignInNeeded,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";

type DraftConversation = {
  readonly kind: "draft";
  readonly id: DraftId;
  readonly thread: ScopedThreadRef;
};
type ExistingConversation = { readonly kind: "existing"; readonly thread: ScopedThreadRef };
type Conversation = DraftConversation | ExistingConversation;

type OpeningStage =
  | { readonly kind: "loading" | "link" | "blocked" | "waiting-for-operator" }
  | { readonly kind: "starting-first-conversation"; readonly project: ScopedProjectRef }
  | { readonly kind: "needs-sign-in"; readonly conversation: Conversation | null }
  | { readonly kind: "ready"; readonly conversation: Conversation }
  | { readonly kind: "failed"; readonly words: string };

export type MatePageOpening = OpeningStage & { readonly draft: DraftConversation | null };

export const initialMatePageOpening: MatePageOpening = { kind: "loading", draft: null };

/**
 * Where a door goes: nowhere for a Mate already going away; straight to its conversation where the
 * page's own machine, given what the door holds, hands over to it at once; else into the page,
 * which decides.
 */
export type MatePageDoor =
  | { readonly kind: "going" }
  | { readonly kind: "page" }
  | { readonly kind: "conversation"; readonly thread: ScopedThreadRef };

/**
 * The door asks the page's machine (`advanceMatePageOpening`), never a rule of its own: a return to a
 * conversation the page would hold opens it without the page's route between, so the conversation
 * already on screen and the ones kept beside it stay mounted. Evidence a door cannot read stays
 * unproven (`route: "loading"`, or `"blocked"` where it may block), and only a conversation known already opens.
 */
export function matePageDoor(input: {
  readonly going: boolean;
  readonly evidence?: OpeningEvidence | null;
}): MatePageDoor {
  if (input.going) return { kind: "going" };
  if (input.evidence == null) return { kind: "page" };
  const opened = advanceMatePageOpening(initialMatePageOpening, {
    kind: "read",
    evidence: input.evidence,
  });
  return opened.kind === "ready" && opened.conversation.kind === "existing"
    ? { kind: "conversation", thread: opened.conversation.thread }
    : { kind: "page" };
}

/**
 * The conversation a Mate's page opens in its environment, as the page picks it: the primary one this
 * tab lists there, else the main chat HQ names in that environment.
 */
export function matePrimaryThread<
  T extends ZeropsConversationCandidate & {
    readonly environmentId: EnvironmentId;
    readonly id: ThreadId;
  },
>(
  environmentId: EnvironmentId | null,
  threads: ReadonlyArray<T>,
  hqMain: ScopedThreadRef | undefined,
): ScopedThreadRef | null {
  if (environmentId === null) return null;
  const primaryId =
    resolvePrimaryConversation(threads.filter((thread) => thread.environmentId === environmentId))
      .primary?.id ?? (hqMain?.environmentId === environmentId ? hqMain.threadId : undefined);
  return primaryId === undefined ? null : scopeThreadRef(environmentId, primaryId);
}

export interface OpeningEvidence {
  readonly route: "loading" | "link" | "blocked" | "linked";
  readonly project: ScopedProjectRef | null;
  /** The list naming the Mate's conversations has answered whole (`threadsListedAtom`). */
  readonly listed: boolean;
  readonly thread: ScopedThreadRef | null;
  /** The conversation a Mate that is no birth is known to have, nothing standing in its way. */
  readonly ahead: ScopedThreadRef | null;
  /**
   * Where the first words of a Mate nobody has written to may be written before its link is made:
   * its project, or its place until the Mate names it. Null where something stands in the way.
   */
  readonly firstWords: ScopedProjectRef | null;
  readonly detailReady: boolean;
  /** The page holds the conversation's words from before: a return, never a birth's first read. */
  readonly held: boolean;
  readonly emptyConversation: boolean;
  readonly named: boolean;
  readonly authSettled: boolean;
  readonly write: boolean | undefined;
  readonly signIn: MateSignInStanding;
}

export type MatePageOpeningEvent =
  | { readonly kind: "read"; readonly evidence: OpeningEvidence }
  | {
      readonly kind: "prepared";
      readonly from: MatePageOpening;
      readonly draft: DraftConversation | null;
    }
  | { readonly kind: "failed"; readonly from: MatePageOpening; readonly words: string }
  | { readonly kind: "retry" };

function sameConversation(a: Conversation | null, b: Conversation | null): boolean {
  if (a === b) return true;
  return (
    a !== null &&
    b !== null &&
    a.kind === b.kind &&
    a.thread.environmentId === b.thread.environmentId &&
    a.thread.threadId === b.thread.threadId
  );
}

function followEvidence(state: MatePageOpening, input: OpeningEvidence): MatePageOpening {
  const { draft } = state;
  // A conversation known already, by its held words or by its name alone, opens at once, whatever
  // its link says: its route shows it under the Mate's verdict, the composer sending nothing until
  // the Mate is ready (`selectRouteGate`).
  const known = input.held && input.named && input.thread !== null ? input.thread : input.ahead;
  if (known !== null && input.route !== "blocked" && state.kind !== "failed") {
    const conversation: ExistingConversation = { kind: "existing", thread: known };
    return state.kind === "ready" && sameConversation(state.conversation, conversation)
      ? state
      : { kind: "ready", conversation, draft };
  }
  // One nobody has written to is written to as early: its first conversation is this browser's own
  // draft, which needs nothing of the Mate until its Send.
  const { firstWords } = input;
  if (firstWords !== null && input.route !== "blocked" && state.kind !== "failed") {
    if (draft?.thread.environmentId !== firstWords.environmentId) {
      return state.kind === "starting-first-conversation" &&
        state.project.environmentId === firstWords.environmentId
        ? state
        : { kind: "starting-first-conversation", project: firstWords, draft: null };
    }
    return state.kind === "ready" && sameConversation(state.conversation, draft)
      ? state
      : { kind: "ready", conversation: draft, draft };
  }
  if (input.route !== "linked") {
    return state.kind === input.route ? state : { kind: input.route, draft };
  }
  if (state.kind === "failed") return state;
  const waiting = state.kind === "loading" ? state : ({ kind: "loading", draft } as const);
  const needsSignIn = mateSignInNeeded(input.signIn);
  // A first conversation needs only the verdict, which HQ gives: its agents' sign-in is read for the
  // stage that offers one.
  const signInSettled =
    input.authSettled || (input.thread === null && input.signIn.kind !== "unknown" && !needsSignIn);
  if (!signInSettled) return waiting;

  const existing: ExistingConversation | null =
    input.thread === null ? null : { kind: "existing", thread: input.thread };
  // An arriving thread wins over a draft we prepared while the shell was empty.
  if (existing !== null && !input.detailReady) return waiting;
  const heldDraft = draft?.thread.environmentId === input.project?.environmentId ? draft : null;
  const conversation = existing ?? heldDraft;
  if (needsSignIn && (existing === null || input.emptyConversation)) {
    if (conversation !== null || !input.signIn.canSignIn) {
      return state.kind === "needs-sign-in" && sameConversation(state.conversation, conversation)
        ? state
        : { kind: "needs-sign-in", conversation, draft };
    }
  }
  if (existing === null) {
    if (input.signIn.kind === "unknown" || input.write === undefined) return waiting;
    if (!input.listed) return waiting;
    if (!input.write) {
      return state.kind === "waiting-for-operator"
        ? state
        : { kind: "waiting-for-operator", draft };
    }
    if (heldDraft === null) {
      if (input.project === null) return waiting;
      return state.kind === "starting-first-conversation" &&
        state.project.environmentId === input.project.environmentId &&
        state.project.projectId === input.project.projectId
        ? state
        : { kind: "starting-first-conversation", project: input.project, draft: null };
    }
  }
  if (!input.named || conversation === null) return waiting;
  return state.kind === "ready" && sameConversation(state.conversation, conversation)
    ? state
    : { kind: "ready", conversation, draft };
}

/** The route's evidence changes its stage. Only a receipt from the current stage can finish a press. */
export function advanceMatePageOpening(
  state: MatePageOpening,
  event: MatePageOpeningEvent,
): MatePageOpening {
  switch (event.kind) {
    case "read":
      return followEvidence(state, event.evidence);
    case "prepared":
      return state === event.from && state.kind === "starting-first-conversation"
        ? { kind: "loading", draft: event.draft }
        : state;
    case "failed":
      return state === event.from
        ? { kind: "failed", words: event.words, draft: state.draft }
        : state;
    case "retry":
      return state.kind === "failed" ? { kind: "loading", draft: state.draft } : state;
  }
}
