/**
 * What happened to a Draft, in the words the turn its HQ notice woke quotes under the Draft's
 * number: it conflicts with main, its check failed (with why, where the Preview build the notice
 * names says), or GitHub's checks failed.
 */
import type { MateMessageAbout } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { previewBuildFailure } from "../../../zerops/changeNotices.ts";

export function noticeQuoteOf(
  about: typeof MateMessageAbout.Type,
  build: HqChange["previewBuild"] | undefined,
): string {
  if ("conflict" in about) return "It conflicts with main.";
  const github = about.failed.includes("github");
  if (!about.failed.includes("preview-build")) return "GitHub's checks failed.";
  // Only the build the notice names says why: a later build of the Draft is another story.
  const reason =
    build?.state === "failed" && build.id === about.buildId
      ? previewBuildFailure(build).state.reason?.replace(/\.$/u, "")
      : undefined;
  const failed =
    reason === undefined || reason === "" ? "The check failed" : `The check failed: ${reason}`;
  return github ? `${failed}, and GitHub's checks failed.` : `${failed}.`;
}
