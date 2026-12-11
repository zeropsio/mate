import { resolveThreadEnvModeForCapability } from "@t3tools/shared/threadEnvMode";
import type { DraftThreadEnvMode } from "../composerDraftStore";

/** Where a conversation's turns run: its checkout as it stands, or a worktree of its own. */
export function resolveEffectiveEnvMode(input: {
  activeWorktreePath: string | null;
  hasServerThread: boolean;
  draftThreadEnvMode: DraftThreadEnvMode | undefined;
  worktreesAllowed?: boolean;
  /**
   * The server is still creating this thread's worktree. The thread exists
   * from the start of that setup but gets its worktree path only at the end.
   */
  preparingWorktree?: boolean;
}): DraftThreadEnvMode {
  const { activeWorktreePath, hasServerThread, draftThreadEnvMode, preparingWorktree } = input;
  const resolvedMode = !hasServerThread
    ? activeWorktreePath
      ? "local"
      : draftThreadEnvMode === "worktree"
        ? "worktree"
        : "local"
    : activeWorktreePath || preparingWorktree
      ? "worktree"
      : "local";
  return resolveThreadEnvModeForCapability(resolvedMode, input.worktreesAllowed);
}
