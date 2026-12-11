/** How long after a conversation opens its composer waits before asking for a workspace scan. */
export const WORKSPACE_SCAN_AFTER_OPEN_MS = 4_000;

/**
 * The workspace scan a composer asks its Mate for, or null. The scan (1.4 s on the Mate) never
 * rides a conversation's opening: it is asked once the opening has settled, so timeline skill chips
 * and the menu have the workspace's commands and skills by the time anyone types, or at once when
 * the menu opens first. A complete snapshot is never asked again.
 */
export function workspaceSnapshotAsk<InstanceId extends string>(input: {
  readonly menuOpen: boolean;
  readonly openSettled: boolean;
  readonly instanceId: InstanceId | undefined;
  readonly cwd: string | null;
  readonly snapshotComplete: boolean;
}): { readonly instanceId: InstanceId; readonly cwd: string } | null {
  if (!input.menuOpen && !input.openSettled) return null;
  if (!input.instanceId || !input.cwd || input.snapshotComplete) return null;
  return { instanceId: input.instanceId, cwd: input.cwd };
}
