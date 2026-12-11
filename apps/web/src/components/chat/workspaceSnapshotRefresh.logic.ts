import type { EnvironmentThreadStatus } from "@t3tools/client-runtime/state/threads";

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

/**
 * Whether a composer's conversation is in: a draft has nothing to wait for, and a Mate's
 * conversation is in once its thread is live (a reopened thread's cached messages are still
 * resyncing).
 */
export function conversationIsIn(input: {
  readonly serverThread: boolean;
  readonly status: EnvironmentThreadStatus;
}): boolean {
  return !input.serverThread || input.status === "live" || input.status === "deleted";
}

/**
 * The line a command or skill menu shows while its workspace's commands and skills are not in, or
 * undefined: loading while the scan is out, and once it came back still pending, that the menu
 * shows the machine's own until the workspace's next session.
 */
export function workspaceMenuPendingNote(input: {
  readonly triggerKind: string | null;
  readonly instanceId: string | undefined;
  readonly cwd: string | null;
  readonly snapshotComplete: boolean;
  readonly scanOut: boolean;
}): string | undefined {
  if (input.triggerKind !== "slash-command" && input.triggerKind !== "skill") return undefined;
  if (!input.instanceId || !input.cwd || input.snapshotComplete) return undefined;
  return input.scanOut
    ? "Loading this workspace's commands and skills…"
    : "Showing this machine's commands; this workspace's appear after its next session.";
}
