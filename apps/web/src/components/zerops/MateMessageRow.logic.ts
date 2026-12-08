import { mateMessageNoticeHeading, type MateMessageItem } from "@t3tools/contracts";
import { buildWords, previewBuildFailure } from "@t3tools/client-runtime/zerops";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { HqChange } from "@t3tools/shared/hqChanges";

/** What delivery of a check notice proves to the person. */
export const noticePersonSentence = (mate: string): string => `${mate} was told.`;

/**
 * A conflict notice follows the change's current standing after it was delivered; it names the
 * change by the Work title on its own record (`workTitleOf`) once the change is read.
 */
export function mateNoticeLook(
  item: Extract<MateMessageItem, { kind: "notice" }>,
  change:
    | {
        readonly standing?: HqChange["standing"] | undefined;
        readonly previewBuild?: HqChange["previewBuild"] | undefined;
        readonly work?: HqChange["work"] | undefined;
      }
    | undefined,
) {
  const standing = change?.standing?.change?.kind;
  let settled = item.settled;
  if ("conflict" in item.about) {
    if (standing === "merged") settled = "merged";
    if (standing === "dropped") settled = "closed";
  }
  const title = change === undefined ? undefined : workTitleOf(item.about.number, change.work);
  if ("failed" in item.about && item.about.failed.includes("preview-build")) {
    const build = change?.previewBuild;
    const failure =
      build?.state === "failed" && build.id === item.about.buildId
        ? previewBuildFailure(build)
        : ({ origin: "accept", state: { kind: "failed" } } as const);
    const { line: preview } = buildWords({
      place: "preview",
      title: title ?? `#${item.about.number}`,
      ...failure,
    });
    const heading = item.about.failed.includes("github")
      ? `${preview} · GitHub's checks failed`
      : preview;
    return { heading, settled };
  }
  return { heading: mateMessageNoticeHeading(item.about, title, settled), settled };
}

/** How a check ended, where its mark alone does not say it: none for a plain failure. */
export function noticeCheckWord(conclusion: string): string | null {
  switch (conclusion) {
    case "failure":
      return null;
    case "timed_out":
      return "timed out";
    case "action_required":
      return "needs action";
    case "startup_failure":
      return "didn't start";
    default:
      return conclusion.replaceAll("_", " ");
  }
}
