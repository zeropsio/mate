/**
 * What happened to a Draft, in the words the turn its HQ notice woke quotes after the Draft's
 * number, as one sentence with it ("#7 failed its check in web: …"): it conflicts with main, its
 * check failed (with why in a clause, where the Preview build the notice names says), its
 * GitHub checks failed, a person commented on it, or, merged unchecked, its checks failed on main or were not read. A service
 * that did not come up has no Draft, and its sentence names it.
 */
import type { MateMessageAbout } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { previewBuildFailure, reasonLead } from "../../../zerops/changeNotices.ts";
import { serviceNotBuiltWords } from "../../../zerops/serviceNotBuilt.ts";
import { previewFailedRepo } from "../../../zerops/work/workStep.ts";

export function noticeQuoteOf(
  about: typeof MateMessageAbout.Type,
  build: HqChange["previewBuild"] | undefined,
  /** Its Draft's card stands right over it and says why. */
  cardSays = false,
): string {
  if ("service" in about) return serviceNotBuiltWords(about.service);
  if ("conflict" in about) return "conflicts with the merged code.";
  if ("commentId" in about) return "has a new comment.";
  if ("refused" in about) return "wasn’t merged: it needs a fix.";
  if ("mergedChecks" in about) {
    const check = about.checks?.[0]?.name;
    return about.mergedChecks === "failed"
      ? `merged in ${about.repo}, and GitHub's ${check ?? "checks"} failed on ${about.branch}.`
      : `merged in ${about.repo}, and its GitHub checks on ${about.branch} were not read.`;
  }
  const github = about.failed.includes("github");
  if (!about.failed.includes("preview-build")) return "failed its GitHub checks.";
  if (build?.state === "unavailable" && build.id === about.buildId)
    return github ? "couldn’t be built, and its GitHub checks failed." : "couldn’t be built.";
  // Only the build the notice names says why: a later build of the Draft is another story.
  const told = build?.state === "failed" && build.id === about.buildId ? build : undefined;
  const reason =
    told === undefined ? undefined : reasonLead(previewBuildFailure(told).state.reason);
  // A change across repositories names the one whose check did not pass (`previewFailedRepo`).
  const repo = previewFailedRepo(told);
  const head = repo === undefined ? "failed its check" : `failed its check in ${repo}`;
  const failed = cardSays || reason === undefined || reason === "" ? head : `${head}: ${reason}`;
  return github ? `${failed}, and its GitHub checks failed.` : `${failed}.`;
}
