/**
 * What is said on a change, and what saying it can set in motion.
 *
 * A change's page used to be a fact sheet: it reported checks and merge state
 * and offered nothing to do about either ("the interface is poor, no buttons,
 * no comments, no passing actions to agent" — the owner, 2026-09-19). Three
 * things are missing from a read-only page, and all three are the same seam:
 * somebody says something, and either the change keeps it or a Mate acts on it.
 *
 * HQ keeps a change's conversation (SPEC §3.2a): what people said on it, each
 * comment by the Zerops user who wrote it, who is named as the organization's
 * members name them — never by an id. A Mate's words on main's Gitea, brought
 * over (T13), are the Mate's, named as the application names it.
 *
 * Pure: who said it, what the sentence handed to a Mate says, and nothing
 * about how any of it is drawn (R5).
 */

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

/** One turn in a change's conversation, named rather than logged-in-as. */
export interface ChangeRemark {
  readonly id: string;
  readonly speaker: string;
  /** `true` where the speaker is the person reading — their own words. */
  readonly mine: boolean;
  readonly body: string;
  readonly at: string;
  /** Its speaker is a Mate, its words brought over from HQ: nobody's to answer. */
  readonly mate?: true | undefined;
}

/** The conversation as a surface shows it: oldest first, as HQ keeps it. */
export function changeRemarks(input: {
  readonly comments: ReadonlyArray<HqChangeComment>;
  /** The name a Zerops user goes by in the organization, where a member is them. */
  readonly nameOf: (userId: string) => string | undefined;
  /** The name of the application's Mate in that project, for its words brought over from Gitea. */
  readonly mateNameOf: (projectId: string) => string | undefined;
  /** The Zerops user reading, so their own words can be marked. */
  readonly me: string | undefined;
}): ReadonlyArray<ChangeRemark> {
  const nameOf = (comment: HqChangeComment): string | undefined => {
    if (comment.authorUserId !== null) return input.nameOf(comment.authorUserId);
    if (comment.authorMateProjectId !== null) return input.mateNameOf(comment.authorMateProjectId);
    return "GitHub";
  };
  return input.comments.map((comment) => ({
    id: comment.id,
    speaker: nameOf(comment) ?? "somebody",
    mine: comment.authorUserId === input.me,
    body: comment.body,
    at: comment.createdAt,
    ...(comment.authorUserId === null && comment.authorMateProjectId !== null
      ? { mate: true as const }
      : {}),
  }));
}

/**
 * The comments a change's Mate has not answered with a push, for its owner to hand it: what
 * people other than the reader said after its newest commit (`pushedAt`, that commit's time — the
 * review holds no time of the push itself). None while its commits are not read: nothing then
 * tells an answered comment from a new one.
 */
export function commentsToAnswer(input: {
  readonly remarks: ReadonlyArray<ChangeRemark>;
  readonly pushedAt: string | undefined;
}): ReadonlyArray<ChangeRemark> {
  const pushed = input.pushedAt === undefined ? Number.NaN : Date.parse(input.pushedAt);
  if (Number.isNaN(pushed)) return [];
  return input.remarks.filter(
    (remark) => !remark.mine && remark.mate !== true && Date.parse(remark.at) > pushed,
  );
}

/** The press that hands those comments to the change's Mate. */
export const answerCommentsLabel = (mateName: string): string =>
  `Ask ${mateName} to answer the comments`;

/** `Nothing said yet` / `1 comment` / `4 comments` — the section's own count. */
export function changeConversationCount(remarks: ReadonlyArray<ChangeRemark>): string {
  if (remarks.length === 0) return "Nothing said yet";
  return remarks.length === 1 ? "1 comment" : `${String(remarks.length)} comments`;
}

/**
 * What a Mate is handed when somebody writes to it on a change's review: their words, as a comment
 * on its change.
 *
 * It names the change the way the forge does, because the Mate's tools address it by number, and
 * it quotes the person's own words rather than paraphrasing them. It adds no order: the words may
 * be a question to answer or work to do, and the Mate judges which — it pushes only what it changed.
 * Asking takes words: an empty box once handed "the whole change" over, which took a line of
 * explanation under the box to be understood.
 */
export function changeAskPrompt(input: {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  /** What the person wrote. */
  readonly said: string;
}): string {
  const change = `#${String(input.number)} "${input.title}" on ${input.repository}`;
  return `A comment on your change ${change}:\n\n${input.said.trim()}`;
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
