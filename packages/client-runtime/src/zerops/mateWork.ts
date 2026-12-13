import type { HqMateWork } from "@t3tools/shared/hqStream";

export type MateWorkLine = HqMateWork["lines"][number];
type WorkLine = MateWorkLine;

/**
 * Work a Mate holds that no change carries yet: files unsaved or commits unpushed. A copy held to
 * read, even while its turn runs (`writes`), changed nothing and is no work (d_68e34f45).
 */
function isUnattachedWork(line: WorkLine): boolean {
  return line.change === undefined && (line.unsaved > 0 || line.unpushed > 0);
}

/**
 * A conversation's own work with no Draft yet: an unattached lease, worktree or branch its chat
 * holds with a changed file or an unpushed commit. A crew copy or a helper's is the crew's work,
 * never a chat's.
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

/** A copy of a Mate's, as its work line names it. */
export type MateWorkCopy = Pick<MateWorkLine, "repo" | "host" | "branch">;

/**
 * The Draft that holds a copy's work, once its Mate opened one: the change HQ attached its line
 * to. None while its work is still no Draft's, or its line is gone.
 */
export function draftOfCopy(
  lines: ReadonlyArray<WorkLine> | undefined,
  copy: MateWorkCopy,
): number | undefined {
  return (lines ?? []).find(
    (line) => line.repo === copy.repo && line.host === copy.host && line.branch === copy.branch,
  )?.change;
}
