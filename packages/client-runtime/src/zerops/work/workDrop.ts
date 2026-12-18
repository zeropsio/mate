import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { changeLandings, type HqChange } from "@t3tools/shared/hqChanges";

import type { StandingReader } from "../standingReader.ts";
import type { ReviewAction } from "../changeAct.ts";

export type ChangeWrite = Extract<ReviewAction, { readonly write: unknown }>;

export const DROP_WORK = "Drop it";

/**
 * The repositories a change already merged into: a merged repository stays merged when the change
 * is dropped (HQ's `repos[].mergedSha`), so a Drop's words name them as on main. Undefined where
 * nothing of it merged.
 */
function partlyLanded(change: Pick<HqChange, "repos">) {
  const landed = changeLandings(change).map(({ repo }) => repo);
  return landed.length === 0 ? undefined : `Its merge into ${listWords(landed)} stays on main`;
}

const aftermathKept = (change: Pick<HqChange, "repos">, sayNothingReached: boolean) => {
  const landed = partlyLanded(change);
  if (landed !== undefined) return `${landed}; the rest is kept on its branch.`;
  return sayNothingReached
    ? "Nothing reached main and its code is kept on its branch."
    : "Its code is kept on its branch.";
};

/** The consequences of dropping the pinned change the reader has open. */
export function workDropConfirmation({
  action,
  change,
  title,
  mateName,
  waitingTitle,
  deletesBranch,
}: {
  readonly action: ChangeWrite;
  readonly change: Pick<HqChange, "repos" | "may">;
  readonly title: string;
  readonly mateName: string;
  readonly waitingTitle?: string;
  /** The application's setting: a person's Drop also deletes the GitHub branch. */
  readonly deletesBranch: boolean;
}) {
  const endTask = change.may.includes("end-task");
  const openPullRequests = change.repos.filter(
    ({ pullRequest }) => pullRequest?.state === "open",
  ).length;
  const landed = partlyLanded(change);
  return {
    action: endTask ? { ...action, write: { ...action.write, endTask: true } } : action,
    question: `Drop “${title}”?`,
    consequences: [
      `${landed === undefined ? "Nothing of it reaches main, Stage or production" : `${landed}; the rest never reaches main, Stage or production`}. Its code stays on its branch in Mate, so ${mateName} can start again from it later. You can’t undo this.`,
      ...(openPullRequests === 0
        ? []
        : [
            oneOrMany(
              openPullRequests,
              `Its pull request on GitHub closes, and its branch there ${deletesBranch ? "is deleted" : "stays"}.`,
              `Its pull requests on GitHub close, and their branches there ${deletesBranch ? "are deleted" : "stay"}.`,
            ),
          ]),
      ...(waitingTitle === undefined ? [] : [`Then ${mateName} opens “${waitingTitle}”.`]),
      ...(endTask ? ["The task ends too."] : []),
    ],
  };
}

/**
 * A Drop or a landing is final for this work. The next request starts a new one. `dropped` is the
 * work's step standing dropped (C12).
 */
export function workAftermath(
  change: HqChange,
  dropped: boolean,
  title: string | undefined,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
  mayAsk: boolean,
  when?: string,
) {
  const { mateName } = reader;
  if (dropped) {
    const actor =
      change.closedByMate === true
        ? mateName
        : change.closedBy === undefined || change.closedBy === reader.userId
          ? undefined
          : reader.person(change.closedBy);
    return {
      kind: "dropped" as const,
      meta: [actor === undefined ? "Dropped" : `Dropped by ${actor}`, when]
        .filter(Boolean)
        .join(" · "),
      line: `${actor === undefined ? "Dropped" : `Dropped by ${actor}`}. ${aftermathKept(change, actor === undefined)}`,
      ask:
        mayAsk &&
        title !== undefined &&
        change.closedByMate !== true &&
        (change.closedBy === undefined || change.closedBy === reader.userId)
          ? {
              label: `Ask ${mateName} to bring it back…`,
              prompt: `Bring back “${title}” from its kept branch as a new Draft`,
            }
          : undefined,
    };
  }
  if (
    change.work?.state === "merged" ||
    change.work?.state === "live" ||
    (change.work === undefined && change.standing.change?.kind === "merged")
  )
    return {
      kind: "landed" as const,
      ask:
        mayAsk && title !== undefined
          ? {
              label: `Ask ${mateName} to take it out…`,
              prompt: `Take “${title}” out of main`,
            }
          : undefined,
    };
  return { kind: "other" as const };
}
