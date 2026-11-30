import { mateMessageNoticeHeading, type MateMessageItem } from "@t3tools/contracts";
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import type { HqChangeStanding } from "@t3tools/shared/hqChanges";

/** What the person can expect after a delivered check notice. */
export const noticePersonSentence = (mate: string): string => `${mate} is fixing it.`;

/** A conflict notice follows the change's current standing after it was delivered. */
export function mateNoticeLook(
  item: Extract<MateMessageItem, { kind: "notice" }>,
  change: { readonly title: string; readonly standing?: HqChangeStanding | undefined } | undefined,
) {
  const standing = change?.standing?.change?.kind;
  let settled = item.settled;
  if ("conflict" in item.about) {
    if (standing === "merged") settled = "merged";
    if (standing === "dropped") settled = "closed";
  }
  const title =
    change === undefined
      ? undefined
      : displayChangeTitle({ repo: item.about.repo, title: change.title });
  return { heading: mateMessageNoticeHeading(item.about, title, settled), settled };
}
