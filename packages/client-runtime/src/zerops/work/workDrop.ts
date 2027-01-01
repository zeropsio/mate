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
  return landed.length === 0 ? undefined : `What merged into ${listWords(landed)} stays merged`;
}

/** What a dropped change leaves: what of it is on main, and that its Mate keeps the rest of its code. */
const aftermathKept = (
  change: Pick<HqChange, "repos">,
  mateName: string,
  sayNothingReached: boolean,
) => {
  const landed = partlyLanded(change);
  if (landed !== undefined) return `${landed}; ${mateName} keeps the rest.`;
  return sayNothingReached
    ? `Nothing was merged; ${mateName} keeps its code.`
    : `${mateName} keeps its code.`;
};

export function workDropConfirmation(action: ChangeWrite, mateName: string) {
  const { write } = action;
  if (write.kind !== "close-reviewed-change") return;
  const { picture, title, landed: repos } = write;
  const { endTask, deletes: deletesBranch, stage, pulls } = picture;
  const openPullRequests = pulls === "none" ? 0 : pulls === "one" ? 1 : 2;
  const landed =
    repos.length === 0 ? undefined : `What merged into ${listWords(repos)} stays merged`;
  const reaches = !stage ? "the merged code or Production" : "the merged code, Stage or Production";
  const goes = picture.goes ? " and now goes to Stage" : "";
  return {
    action,
    question: `Drop “${title}”?`,
    consequences: [
      `${landed === undefined ? `Nothing of it reaches ${reaches}` : `${landed}${goes}; the rest never reaches ${reaches}`}. ${mateName} keeps its code. You can’t undo this.`,
      ...(openPullRequests === 0
        ? []
        : [
            oneOrMany(
              openPullRequests,
              `Its pull request on GitHub closes, and its branch there ${deletesBranch ? "is deleted" : "stays"}.`,
              `Its pull requests on GitHub close, and their branches there ${deletesBranch ? "are deleted" : "stay"}.`,
            ),
          ]),
      ...(endTask ? ["The task stops too; you can put it back in line."] : []),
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
      line: `${actor === undefined ? "Dropped" : `Dropped by ${actor}`}. ${aftermathKept(change, mateName, actor === undefined)}`,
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
              prompt: `Take “${title}” out of the merged code`,
            }
          : undefined,
    };
  return { kind: "other" as const };
}
