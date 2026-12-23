/**
 * What happened to a Draft, in the words the turn its HQ notice woke quotes after the Draft's
 * number, as one sentence with it ("#7 failed its check in web: …"): it conflicts with main, its
 * check failed (with why in a clause, where the Preview build the notice names says), its
 * GitHub checks failed, or, merged unchecked, its checks failed on main or were not read. A service
 * that did not come up has no Draft, and its sentence names it.
 */
import type { MateMessageAbout, MateServiceNotice } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { previewBuildFailure, reasonLead } from "../../../zerops/changeNotices.ts";
import { previewFailedRepo } from "../../../zerops/work/workStep.ts";

/** Why Zerops built nothing of a service, for the codes a person can read a cause in. */
const SERVICE_WHY = new Map([
  ["zeropsYamlSetupNotFound", "its code has no zerops.yaml setup for it"],
]);

/** Why the service a notice is about did not build, as a clause; none where its code says nothing. */
const serviceWhy = (about: MateServiceNotice): string | undefined =>
  SERVICE_WHY.get(about.service.code ?? "");

export function noticeQuoteOf(
  about: typeof MateMessageAbout.Type,
  build: HqChange["previewBuild"] | undefined,
): string {
  if ("service" in about) {
    const why = serviceWhy(about);
    const said = `${about.service.name} didn't build`;
    return why === undefined ? `${said}.` : `${said}: ${why}.`;
  }
  if ("conflict" in about) return "conflicts with the merged code.";
  if ("refused" in about) return "wasn’t merged: it needs a fix.";
  if ("mergedChecks" in about) {
    const check = about.checks?.[0]?.name;
    return about.mergedChecks === "failed"
      ? `merged in ${about.repo}, and GitHub's ${check ?? "checks"} failed on ${about.branch}.`
      : `merged in ${about.repo}, and its GitHub checks on ${about.branch} were not read.`;
  }
  const github = about.failed.includes("github");
  if (!about.failed.includes("preview-build")) return "failed its GitHub checks.";
  // Only the build the notice names says why: a later build of the Draft is another story.
  const told = build?.state === "failed" && build.id === about.buildId ? build : undefined;
  const reason =
    told === undefined ? undefined : reasonLead(previewBuildFailure(told).state.reason);
  // A change across repositories names the one whose check did not pass (`previewFailedRepo`).
  const repo = previewFailedRepo(told);
  const head = repo === undefined ? "failed its check" : `failed its check in ${repo}`;
  const failed = reason === undefined || reason === "" ? head : `${head}: ${reason}`;
  return github ? `${failed}, and its GitHub checks failed.` : `${failed}.`;
}
