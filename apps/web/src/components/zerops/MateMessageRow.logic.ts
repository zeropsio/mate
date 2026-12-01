import { mateMessageNoticeHeading, type MateMessageItem } from "@t3tools/contracts";
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import type { HqChangeStanding } from "@t3tools/shared/hqChanges";

export const previewFailureWords = (title: string): string =>
  `"${title}" did not pass on the Preview`;

/** What delivery of a check notice proves to the person. */
export const noticePersonSentence = (mate: string): string => `${mate} was told.`;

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
  if ("failed" in item.about && item.about.failed.includes("preview-build")) {
    const preview = previewFailureWords(title ?? `#${item.about.number}`);
    const heading = item.about.failed.includes("github")
      ? `${preview} · GitHub's checks failed`
      : preview;
    return { heading, settled };
  }
  return { heading: mateMessageNoticeHeading(item.about, title, settled), settled };
}
