/**
 * The workspace scan a composer asks its Mate for, or null. The scan (1.4 s on the Mate) never
 * rides a conversation's opening: it is asked once the conversation is in, so timeline skill chips
 * and the menu have the workspace's commands and skills by the time anyone types, or at once when
 * the menu opens first. A complete snapshot is never asked again.
 */
export function workspaceSnapshotAsk<InstanceId extends string>(input: {
  readonly menuOpen: boolean;
  readonly conversationIn: boolean;
  readonly instanceId: InstanceId | undefined;
  readonly cwd: string | null;
  readonly snapshotComplete: boolean;
}): { readonly instanceId: InstanceId; readonly cwd: string } | null {
  if (!input.menuOpen && !input.conversationIn) return null;
  if (!input.instanceId || !input.cwd || input.snapshotComplete) return null;
  return { instanceId: input.instanceId, cwd: input.cwd };
}

/** The line a command or skill menu shows while its workspace's scan is out, or undefined. */
export function workspaceMenuPendingNote(input: {
  readonly triggerKind: string | null;
  readonly instanceId: string | undefined;
  readonly cwd: string | null;
  readonly snapshotComplete: boolean;
}): string | undefined {
  if (input.triggerKind !== "slash-command" && input.triggerKind !== "skill") return undefined;
  if (!input.instanceId || !input.cwd || input.snapshotComplete) return undefined;
  return "Loading this workspace's commands and skills…";
}
