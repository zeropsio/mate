import type { StandingReader } from "@t3tools/client-runtime/zerops";
import type { ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { workMoment } from "./workTime";

export const DROP_WORK = "Drop it";

/** The consequences of dropping the pinned change the reader has open. */
export function workDropConfirmation({
  title,
  mateName,
  pullRequest,
  task,
  waitingTitle,
}: {
  readonly title: string;
  readonly mateName: string;
  readonly pullRequest?: HqChange["pullRequest"];
  readonly task: boolean;
  readonly waitingTitle?: string;
}) {
  return {
    question: `Drop “${title}”?`,
    consequences: [
      `Nothing of it reaches main, Stage or production. Its code stays on its branch, so ${mateName} can start a new work from it later. You can’t undo this.`,
      ...(pullRequest?.state === "open" ? ["Its pull request on GitHub closes too."] : []),
      ...(waitingTitle === undefined ? [] : [`Then ${mateName} opens “${waitingTitle}”.`]),
      ...(task
        ? [
            `${mateName} keeps the task and may make a new version. To end the task too, Stop it on the Board.`,
          ]
        : []),
    ],
  };
}

/** A Drop or a landing is final for this work. The next request starts a new one. */
export function workAftermath(
  change: HqChange,
  look: ChangeReviewLook,
  title: string,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
  mayAsk: boolean,
  nowMs: number,
) {
  const { mateName } = reader;
  if (look.row?.phraseKey === "dropped-in-mate") {
    const actor =
      change.closedByMate === true
        ? mateName
        : change.closedBy === undefined || change.closedBy === reader.userId
          ? undefined
          : reader.person(change.closedBy);
    const justNow = change.closedAt !== null && nowMs - Date.parse(change.closedAt) < 60_000;
    const when = justNow ? "just now" : workMoment(change.closedAt ?? undefined, "", nowMs);
    return {
      kind: "dropped" as const,
      meta: [actor === undefined ? "Dropped" : `Dropped by ${actor}`, when]
        .filter(Boolean)
        .join(" · "),
      line: "Dropped. Nothing reached main. Its code is kept on its branch.",
      ask:
        mayAsk &&
        change.closedByMate !== true &&
        (change.closedBy === undefined || change.closedBy === reader.userId)
          ? {
              label: `Ask ${mateName} to bring it back…`,
              prompt: `Bring back “${title}” from its kept branch as a new work`,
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
      ask: mayAsk
        ? {
            label: `Ask ${mateName} to take it out…`,
            prompt: `Take “${title}” out of main`,
          }
        : undefined,
    };
  return { kind: "other" as const };
}
