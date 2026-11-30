/** Names and comments in the discussion HQ admitted. */

import type { HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";

export interface ConversationReader {
  readonly userId: string | undefined;
  readonly nameOf: (userId: string) => string | undefined;
  readonly mateNameOf: (projectId: string) => string | undefined;
}

export interface ConversationRow {
  readonly comment: HqChangeComment;
  readonly by: string;
  readonly told?: { readonly mate: string };
}

/** The discussion HQ admitted, in its order, and the people the comment box names. */
export function conversationRows(
  comments: ReadonlyArray<HqChangeComment>,
  reader: ConversationReader,
  change: Pick<HqChange, "authorUserId" | "mateProjectId">,
) {
  const mateName = (id: string) => reader.mateNameOf(id) ?? "Mate";
  const rows = comments.map((comment): ConversationRow => {
    const { authorUserId, authorMateProjectId, told } = comment;
    const by =
      authorUserId !== null
        ? (reader.nameOf(authorUserId) ?? "Somebody")
        : authorMateProjectId !== null
          ? mateName(authorMateProjectId)
          : "GitHub";
    return {
      comment,
      by,
      ...(told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } }),
    };
  });
  const { authorUserId, mateProjectId } = change;
  const mate = mateName(mateProjectId);
  const to =
    authorUserId == null || authorUserId === reader.userId
      ? ([mate] as const)
      : ([reader.nameOf(authorUserId) ?? "the author", mate] as const);
  return { rows, field: { to } };
}

/** The count on the Conversation fold. */
export function changeConversationCount(count: number): string {
  if (count === 0) return "Nothing said yet";
  return count === 1 ? "1 comment" : `${String(count)} comments`;
}

/**
 * The words a Mate is sent once a person hands it a change whose own Mate is gone: HQ took the
 * branch's rights from the gone Mate and gave them to this one, which carries the work on there.
 */
export function changeHandedPrompt(input: {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  /** The branch it is on, where HQ said. */
  readonly branch: string | undefined;
}): string {
  const change = `#${String(input.number)} "${input.title}" on ${input.repository}`;
  const branch = input.branch === undefined ? "its branch" : `branch ${input.branch}`;
  return `Change ${change} is yours now: its Mate is gone. Its work so far is on ${branch} in HQ. Fetch that branch, carry the change on there, and push to it.`;
}

/** What the *Ask* button says, named after the Mate where there is one. */
export function changeAskLabel(mateName: string | undefined): string {
  return mateName === undefined ? "Ask the Mate" : `Ask ${mateName}`;
}
