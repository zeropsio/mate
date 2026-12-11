/**
 * What happened to a Draft, in the words the turn its HQ notice woke quotes after the Draft's
 * number, as one sentence with it ("#7 failed its check in web: …"): it conflicts with main, its
 * check failed (with why in a clause, where the Preview build the notice names says), or its
 * GitHub checks failed.
 */
import type { MateMessageAbout } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { previewBuildFailure } from "../../../zerops/changeNotices.ts";
import { previewFailedRepo } from "../../../zerops/work/workStep.ts";

export function noticeQuoteOf(
  about: typeof MateMessageAbout.Type,
  build: HqChange["previewBuild"] | undefined,
): string {
  if ("conflict" in about) return "conflicts with main.";
  const github = about.failed.includes("github");
  if (!about.failed.includes("preview-build")) return "failed its GitHub checks.";
  // Only the build the notice names says why: a later build of the Draft is another story.
  const told = build?.state === "failed" && build.id === about.buildId ? build : undefined;
  // Its lead clause: what follows a colon lists files and lines, the card's to show, not a quote's.
  const reason =
    told === undefined
      ? undefined
      : previewBuildFailure(told).state.reason?.split(": ")[0]?.replace(/\.$/u, "");
  // A change across repositories names the one whose check did not pass (`previewFailedRepo`).
  const repo = previewFailedRepo(told);
  const head = repo === undefined ? "failed its check" : `failed its check in ${repo}`;
  const failed = reason === undefined || reason === "" ? head : `${head}: ${reason}`;
  return github ? `${failed}, and its GitHub checks failed.` : `${failed}.`;
}
