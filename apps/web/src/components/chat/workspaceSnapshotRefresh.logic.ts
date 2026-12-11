/**
 * The workspace scan a composer asks its Mate for, or null. Only the open menu lists a workspace's
 * commands and skills, so opening a conversation asks nothing (a scan held each open 1.4 s); a
 * complete snapshot is never asked again.
 */
export function workspaceSnapshotAsk<InstanceId extends string>(input: {
  readonly menuOpen: boolean;
  readonly instanceId: InstanceId | undefined;
  readonly cwd: string | null;
  readonly snapshotComplete: boolean;
}): { readonly instanceId: InstanceId; readonly cwd: string } | null {
  if (!input.menuOpen || !input.instanceId || !input.cwd || input.snapshotComplete) return null;
  return { instanceId: input.instanceId, cwd: input.cwd };
}
