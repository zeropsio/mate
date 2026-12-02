import { mateMessageNoticeHeading, type MateMessageItem } from "@t3tools/contracts";
import {
  buildWords,
  displayChangeTitle,
  previewBuildFailure,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";

/** What delivery of a check notice proves to the person. */
export const noticePersonSentence = (mate: string): string => `${mate} was told.`;

/** A conflict notice follows the change's current standing after it was delivered. */
export function mateNoticeLook(
  item: Extract<MateMessageItem, { kind: "notice" }>,
  change:
    | {
        readonly title: string;
        readonly standing?: HqChange["standing"] | undefined;
        readonly previewBuild?: HqChange["previewBuild"] | undefined;
      }
    | undefined,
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

/** A failed GitHub check as a check notice names it: its name, how it ended, its page. */
export interface NoticeCheck {
  readonly name: string;
  /** GitHub's conclusion: `failure`, `timed_out`, `cancelled`, `action_required`… */
  readonly conclusion: string;
  readonly url: string | null;
}

// HQ writes one line per failed check under the notice's first line:
// "- Unit tests: timed_out, check run 7002, https://github.com/…/job/7002".
const CHECK_LINE = /^- (.+?): ([a-z_]+), check run \d+(?:, (https:\/\/\S+))?$/u;

/**
 * The failed checks a check notice's words list, in HQ's order; none where its words list none
 * (a Preview build's notice, or words HQ wrote otherwise), and the notice then names no check.
 */
export function noticeChecksOf(words: string): ReadonlyArray<NoticeCheck> {
  return words.split("\n").flatMap((line) => {
    const match = CHECK_LINE.exec(line.trim());
    if (match === null) return [];
    const [, name = "", conclusion = "", url] = match;
    return [{ name, conclusion, url: url ?? null }];
  });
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
