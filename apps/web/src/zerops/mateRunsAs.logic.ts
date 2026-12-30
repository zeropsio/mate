/** What a Mate may do without asking over all its conversations (`useMateRunsAs`). */
import type { EnvironmentId, RuntimeMode, ThreadId } from "@t3tools/contracts";

export interface ModeConversation {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly runtimeMode: RuntimeMode;
  readonly archivedAt: string | null;
  readonly crew?: unknown;
}

/** The conversations the setting is about: the Mate's open ones; a crew's take the crew's mode. */
export function accessConversations<T extends ModeConversation>(
  shells: ReadonlyArray<T>,
  environmentId: EnvironmentId,
): ReadonlyArray<T> {
  return shells.filter(
    (shell) =>
      shell.environmentId === environmentId &&
      shell.archivedAt === null &&
      shell.crew === undefined,
  );
}

/** Each conversation as its next message runs it: the mode `held` for it in its composer wins. */
export function nextAccess<T extends ModeConversation>(
  conversations: ReadonlyArray<T>,
  held: ReadonlyArray<RuntimeMode | null>,
): ReadonlyArray<T> {
  return conversations.map((each, at) => ({
    ...each,
    runtimeMode: held[at] ?? each.runtimeMode,
  }));
}

/** The one mode they agree on; `null` where they differ, undefined with none to set. */
export function sharedAccess(
  conversations: ReadonlyArray<ModeConversation>,
): RuntimeMode | null | undefined {
  const first = conversations[0]?.runtimeMode;
  return conversations.every((each) => each.runtimeMode === first) ? first : null;
}
