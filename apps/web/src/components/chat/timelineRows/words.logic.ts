import type { MateTintId } from "@t3tools/shared/brand";
import { type WorkLogEntry, workEntryIndicatesToolNeutralStatus } from "../../../session-logic";
import type { ZeropsMateIdentity } from "../../../zerops/mateIdentities";
import type { ConversationSpeaker } from "../ConversationRows";

export function workEntryIsVisibleInGroup(
  entry: WorkLogEntry,
  expandedToolGroupEntry = false,
): boolean {
  return (
    (expandedToolGroupEntry &&
      (entry.toolLifecycleStatus === "inProgress" ||
        entry.sourceActivityKind === "task.progress")) ||
    !workEntryIndicatesToolNeutralStatus(entry)
  );
}

export function shouldPreserveAssistantLineBreaks(text: string): boolean {
  return /^★ Insight(?:\s|─)/mu.test(text);
}

/**
 * Whose words a person's message is headed with: its author's, as the engine recorded them
 * (`useRecordedPerson`), so a hand over leaves the earlier messages with whoever wrote them. A
 * message that records no person is its Mate's owner's (`asker`; absent, the person looking).
 */
export function messageAuthorWords(input: {
  readonly recorded: boolean;
  readonly author: "you" | string | null;
  readonly asker: string | undefined;
}): string {
  if (input.recorded) return input.author === "you" ? "You" : (input.author ?? "A colleague");
  return input.asker ?? "You";
}

/**
 * Whether a waiting or unread message is the person looking's to take back or send again: its
 * author's alone, for its words go back to a composer. One that records no person is its owner's.
 */
export function mayTakeBack(input: {
  readonly recorded: boolean;
  readonly author: "you" | string | null;
}): boolean {
  return !input.recorded || input.author === "you";
}

export function capitalizePhrase(value: string): string {
  const trimmed = value.trim();
  return trimmed.length === 0 ? value : `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

export function resolveAssistantMessageCopyState({
  text,
  showCopyButton,
  streaming,
}: {
  text: string | null;
  showCopyButton: boolean;
  streaming: boolean;
}) {
  const hasText = text !== null && text.trim().length > 0;
  return {
    text: hasText ? text : null,
    visible: showCopyButton && hasText && !streaming,
  };
}

// ---------------------------------------------------------------------------
// Rows — the conversation as the list draws it
// ---------------------------------------------------------------------------

/**
 * Who speaks in a conversation: a crewmate's conversation is the crewmate's, a Mate's the Mate's
 * once the directory names it. Before that a neutral speaker — never upstream's "Assistant", which
 * is the speaker only where nobody lives — so nothing guessed shows and the name arrives in place.
 */
export function conversationSpeaker(input: {
  readonly crewmate: {
    readonly handle: string;
    readonly profile?: { readonly displayName?: string; readonly tint?: MateTintId } | null;
  } | null;
  /** The Mate the directory names here; null while it names none. */
  readonly mate: Pick<ZeropsMateIdentity, "name" | "tint" | "shape"> | null;
  /** The directory says nobody lives here: upstream's assistant speaks. */
  readonly nobody: boolean;
}): ConversationSpeaker {
  const { crewmate, mate } = input;
  if (crewmate !== null) {
    return {
      name: crewmate.profile?.displayName ?? `@${crewmate.handle}`,
      tint: crewmate.profile?.tint ?? "slate",
    };
  }
  if (mate !== null) return { name: mate.name, tint: mate.tint, shape: mate.shape };
  return input.nobody ? { name: "Assistant", tint: "slate" } : { name: "This Mate", tint: "slate" };
}
