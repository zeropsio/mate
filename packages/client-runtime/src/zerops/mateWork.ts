import { isCrewBranch } from "@t3tools/shared/crewBranches";
import type { HqMateWork } from "@t3tools/shared/hqStream";

export type MateWorkLine = HqMateWork["lines"][number];
type WorkLine = MateWorkLine;

/** Work a Mate holds that no change carries yet: files unsaved or commits unpushed, or a live writer. */
export function isUnattachedWork(line: WorkLine): boolean {
  return (
    line.change === undefined &&
    (line.unsaved > 0 || line.unpushed > 0 || line.writes !== undefined)
  );
}

/**
 * A crew's own copy of the code, or a branch it keeps for one: a crewmate's or a helper's copy, a
 * tree leased for a crewmate, and what a finished run left under the crew's branch names. It is the
 * crew's work, told by the crew, never a work of its Mate's.
 */
export function isCrewWork(line: WorkLine): boolean {
  return (
    line.kind === "crew-copy" ||
    line.kind === "helper" ||
    line.holder?.crewmate !== undefined ||
    isCrewBranch(line.branch)
  );
}

/**
 * A conversation's own work with no Draft yet: an unattached lease, worktree or branch its chat
 * holds. A crew copy or a helper's is the crew's work, never a chat's card.
 */
export function chatDraftlessWork(
  lines: ReadonlyArray<WorkLine> | undefined,
  conversationId: string,
): ReadonlyArray<WorkLine> {
  return (lines ?? []).filter(
    (line) =>
      isUnattachedWork(line) &&
      (line.kind === "lease" || line.kind === "worktree" || line.kind === "branch") &&
      line.holder?.conversationId === conversationId,
  );
}

/**
 * Whether the chat that holds this change's copy works now: `true`, or `undefined` while it does
 * not or nothing proves it. A helper's copy is not its chat's own.
 */
export function draftChatWorking(
  lines: ReadonlyArray<WorkLine> | undefined,
  repo: string,
  number: number,
  working: (conversationId: string) => boolean,
): true | undefined {
  const holders = (lines ?? []).filter(
    (line) => line.repo === repo && line.change === number && line.kind !== "helper",
  );
  return holders.some(({ holder }) => {
    const chat = holder?.conversationId;
    return chat !== undefined && working(chat);
  })
    ? true
    : undefined;
}
