import type { ProviderWorkspaceSnapshotState } from "@t3tools/client-runtime/providerSkills";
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

/** What a command or skill menu says of its folder's commands and skills, as the Mate states it. */
export type WorkspaceMenuScan = Exclude<ProviderWorkspaceSnapshotState, "complete">;

/**
 * Whether a command or skill menu speaks of its folder's commands and skills, and what it says:
 * nothing once the Mate holds them complete, or for a menu of files or crewmates.
 */
export function workspaceMenuScan(input: {
  readonly triggerKind: string | null;
  readonly instanceId: string | undefined;
  readonly cwd: string | null;
  readonly snapshot: ProviderWorkspaceSnapshotState;
}): WorkspaceMenuScan | undefined {
  if (input.triggerKind !== "slash-command" && input.triggerKind !== "skill") return undefined;
  if (!input.instanceId || !input.cwd || input.snapshot === "complete") return undefined;
  return input.snapshot;
}

/**
 * The menu's line for it: no snapshot of the folder yet reads as loading (the composer asks until
 * its Mate answers), and a snapshot the Mate marked pending reads as the machine's own commands
 * until Mate next works in that folder.
 */
export function workspaceMenuNote(scan: WorkspaceMenuScan): string {
  return scan === "absent"
    ? "Loading the commands and skills in this folder…"
    : "Showing this machine's commands for now. This folder's own commands appear once Mate next works in it.";
}
