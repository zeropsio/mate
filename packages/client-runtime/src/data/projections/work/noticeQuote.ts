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
  const reason =
    told === undefined ? undefined : leadClause(previewBuildFailure(told).state.reason);
  // A change across repositories names the one whose check did not pass (`previewFailedRepo`).
  const repo = previewFailedRepo(told);
  const head = repo === undefined ? "failed its check" : `failed its check in ${repo}`;
  const failed = reason === undefined || reason === "" ? head : `${head}: ${reason}`;
  return github ? `${failed}, and its GitHub checks failed.` : `${failed}.`;
}

/** A list of files after a colon, the card's to show, not a quote's: "apps/web/a.tsx, b.tsx". */
const FILE_LIST = /^[^\s,]+[./][^\s,]*(?:, [^\s,]+[./][^\s,]*)*$/u;

/**
 * Its reason without a list of files that follows its first colon; any other reason whole, so a
 * shell's own colons ("sh: line 1: exec: gunicorn: not found") stay in it.
 */
function leadClause(reason: string | null | undefined): string | undefined {
  if (reason == null) return undefined;
  const colon = reason.indexOf(": ");
  const lead =
    colon !== -1 && FILE_LIST.test(reason.slice(colon + 2).trim())
      ? reason.slice(0, colon)
      : reason;
  return lead.replace(/\.$/u, "");
}
