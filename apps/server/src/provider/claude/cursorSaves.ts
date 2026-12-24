/**
 * When a Claude session's resume cursor is written down, so a restart resumes the conversation.
 *
 * @module provider/claude/cursorSaves
 */
import type { ProviderRuntimeEvent } from "@t3tools/contracts";

/** What only comes once Claude's transcript holds the message the turn started with. */
const HOLDS_MESSAGE: ReadonlySet<ProviderRuntimeEvent["type"]> = new Set([
  "item.completed",
  "user-input.requested",
  "request.opened",
]);

/**
 * Tells of each event whether the cursor is saved at it: at every turn's end, and once inside a
 * session's first turn, which a crash would else leave with no conversation to resume. Not at
 * `thread.started`: Claude names its session before it writes it, and a session it never wrote
 * fails every later message.
 */
export const makeCursorSaves = (): ((
  event: Pick<ProviderRuntimeEvent, "type" | "threadId">,
) => boolean) => {
  const unsaved = new Set<string>();
  return (event) => {
    if (event.type === "thread.started") unsaved.add(event.threadId);
    if (event.type === "session.exited") unsaved.delete(event.threadId);
    if (event.type === "turn.completed" || event.type === "turn.aborted") {
      unsaved.delete(event.threadId);
      return true;
    }
    return HOLDS_MESSAGE.has(event.type) && unsaved.delete(event.threadId);
  };
};
