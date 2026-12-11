/**
 * What happened to a Draft, in the words the turn its HQ notice woke quotes under the Draft's
 * number: it conflicts with main, its check failed (with why, where the Preview build the notice
 * names says), or GitHub's checks failed.
 */
import type { MateMessageAbout } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { previewBuildFailure } from "../../../zerops/changeNotices.ts";
import { previewFailedRepo } from "../../../zerops/work/workStep.ts";

export function noticeQuoteOf(
  about: typeof MateMessageAbout.Type,
  build: HqChange["previewBuild"] | undefined,
): string {
  if ("conflict" in about) return "It conflicts with main.";
  const github = about.failed.includes("github");
  if (!about.failed.includes("preview-build")) return "GitHub's checks failed.";
  // Only the build the notice names says why: a later build of the Draft is another story.
  const told = build?.state === "failed" && build.id === about.buildId ? build : undefined;
  const reason =
    told === undefined ? undefined : previewBuildFailure(told).state.reason?.replace(/\.$/u, "");
  // A change across repositories names the one whose check did not pass (`previewFailedRepo`).
  const repo = previewFailedRepo(told);
  const head = repo === undefined ? "The check failed" : `The check failed in ${repo}`;
  const failed = reason === undefined || reason === "" ? head : `${head}: ${reason}`;
  return github ? `${failed}, and GitHub's checks failed.` : `${failed}.`;
}
