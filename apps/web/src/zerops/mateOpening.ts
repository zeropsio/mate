/**
 * What a door asked to be told of a Mate's conversation while the Mate's own view waits for it
 * (`useOpenMate`, `ZeropsMateComingPage`) — its Crew tab to open, an ask to write in its composer.
 * One per Mate, the newest door's; the view tells it the conversation it hands over to, and a view
 * left before then forgets it. A first conversation the view shows in place is handed over nowhere:
 * a door pressed on that view (*Ask Wren to fix it*) is told of it at once. In memory only, and
 * forgotten when the account closes.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { onAccountLifetimeClose } from "./accountLifetime";

type OnMateConversation = (conversation: ScopedThreadRef) => void;

const waiting = new Map<string, OnMateConversation>();
/** The views that show their Mate's first conversation in place. */
const showing = new Map<string, (then: OnMateConversation) => void>();

onAccountLifetimeClose(() => {
  waiting.clear();
  showing.clear();
});

/**
 * Holds `then` for the Mate's view to tell; no `then` forgets what an earlier door asked. `onView`:
 * the door was pressed on that view, whose conversation shown in place is told at once.
 */
export function awaitMateConversation(
  projectId: string,
  then: OnMateConversation | undefined,
  onView = false,
) {
  waiting.delete(projectId);
  if (then === undefined) return;
  const view = onView ? showing.get(projectId) : undefined;
  if (view === undefined) waiting.set(projectId, then);
  else view(then);
}

/**
 * What a door asked to be told of this Mate's conversation, taken: it is told once. `inPlace`: the
 * conversation the view goes on showing under its own address.
 */
export function takeMateConversation(
  projectId: string,
  inPlace?: ScopedThreadRef,
): OnMateConversation | undefined {
  if (inPlace === undefined) showing.delete(projectId);
  else showing.set(projectId, (then) => then(inPlace));
  const then = waiting.get(projectId);
  waiting.delete(projectId);
  return then;
}
