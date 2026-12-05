import {
  resolvePrimaryConversation,
  type ZeropsConversationCandidate,
} from "@t3tools/shared/primaryConversation";

/** The Mate's conversations as this tab holds them. */
export interface MateConversationsRead<T extends ZeropsConversationCandidate> {
  /** The list naming its conversations has answered whole here (`threadsListedAtom`). */
  readonly listed: boolean;
  /** Its shell has arrived here; until then its conversations, the engine's laid over it, read as none. */
  readonly shellArrived: boolean;
  /** Its conversations as this tab holds them. */
  readonly conversations: ReadonlyArray<T>;
}

/**
 * The Mate's main conversation once its list and shell have arrived. `undefined` means the read
 * is incomplete. An empty `main` means the Mate has no conversation yet.
 */
export function mateMainConversationOf<T extends ZeropsConversationCandidate>(
  read: MateConversationsRead<T>,
): { readonly main: T | undefined } | undefined {
  if (!read.listed || !read.shellArrived) return undefined;
  return { main: resolvePrimaryConversation(read.conversations).primary };
}
