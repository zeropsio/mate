/**
 * What a change waits on at GitHub, as HQ's standing names it: the required checks that have not
 * passed, the review that asked for changes, and a pressed Merge that did not happen.
 *
 * @module zerops/githubWait
 */
import { changeLandings, type HqChange } from "@t3tools/shared/hqChanges";
import { listWords } from "@t3tools/shared/listWords";

import { mergeReasonWords } from "./mergeRefusal.ts";

type Side = NonNullable<NonNullable<HqChange["standing"]>["change"]>;

const waitSide = (side: Side | null | undefined) =>
  side?.kind === "github-wait" || side?.kind === "merge-waits" ? side : undefined;

/**
 * The required checks a wait for checks names, by name (with its repository where the change
 * lands in several): those GitHub reports failed, and those running or never reported. Undefined
 * where HQ names none: the pull requests' aggregate holds optional checks too, so it decides nothing.
 */
export function requiredChecksOf(side: Side | null | undefined) {
  const wait = waitSide(side);
  const checks = wait?.reason === "checks" ? wait.requiredChecks : undefined;
  if (checks === undefined || checks.length === 0) return undefined;
  const several = new Set(checks.map(({ repo }) => repo)).size > 1;
  const named = (state: "failed" | "waiting") =>
    checks
      .filter((check) => (check.state === "failed") === (state === "failed"))
      .map(({ name, repo }) => (several ? `“${name}” in ${repo}` : `“${name}”`));
  return { failed: named("failed"), waiting: named("waiting") };
}

/**
 * A GitHub review that asked for changes, on a wait for review: its words ("" when it had none) and
 * its page on GitHub, which names who asked (HQ keeps no GitHub login).
 */
export function requestedChangesOf(side: Side | null | undefined) {
  const wait = waitSide(side);
  const review = wait?.reason === "review" ? wait.githubReview : undefined;
  if (review?.state !== "changes_requested") return undefined;
  return { said: review.said.trim(), ...(review.url === undefined ? {} : { url: review.url }) };
}

/** The Mate's words for a review that asked for changes: the reviewer's request, to act on. */
export function requestedChangesPrompt(
  change: Pick<HqChange, "number">,
  side: Side | null | undefined,
): { readonly label: string; readonly prompt: string } | undefined {
  const asked = requestedChangesOf(side);
  if (asked === undefined) return undefined;
  return {
    label: "make the changes GitHub's reviewer asked for",
    prompt: `A reviewer asked for changes to change #${change.number} on GitHub${asked.said === "" ? "." : `: “${asked.said}”`}${asked.url === undefined ? "" : ` The review: ${asked.url}`} Make them in a new version of this change for me to accept. Leave merging to me.`,
  };
}

/**
 * A Merge pressed for the accepted version that still stands and refused by HQ, while the change
 * waits for its recheck or can merge again: whose press it was ("you" for the reader), the repositories it already
 * landed in (a merged repository stays merged, HQ's `repos[].mergedSha`) and HQ's reason.
 * Undefined once a later Merge or version replaced it, and where the standing says why it did not
 * merge itself.
 */
export function missedMergeOf(
  change: {
    /** Absent where the reader holds no repositories (a menu row): no landing is named then. */
    readonly repos?:
      | ReadonlyArray<{ readonly repo: string; readonly mergedSha?: string | null | undefined }>
      | undefined;
    readonly merge?: HqChange["merge"] | undefined;
    readonly acceptedVersion?: Pick<NonNullable<HqChange["acceptedVersion"]>, "number"> | undefined;
  },
  side: Side | null | undefined,
  reader: {
    readonly userId?: string | undefined;
    readonly person: (userId: string) => string | undefined;
  },
) {
  const merge = change.merge;
  if (side?.kind !== "rebuilding" && side?.kind !== "main-moved" && side?.kind !== "mergeable")
    return undefined;
  if (merge?.state !== "refused" || merge.version !== change.acceptedVersion?.number)
    return undefined;
  const who = merge.by === reader.userId ? "you" : reader.person(merge.by);
  const press = who === undefined ? "The Merge" : `The Merge ${who} pressed`;
  const repos = change.repos ?? [];
  const landed = changeLandings({ repos }).map(({ repo }) => repo);
  const out = repos.filter(({ repo }) => !landed.includes(repo)).map(({ repo }) => repo);
  return {
    pressed:
      landed.length === 0
        ? `${press} did not happen.`
        : `${press} landed in ${listWords(landed)}, not in ${listWords(out)}.`,
    why: merge.reason === undefined ? undefined : mergeReasonWords(merge.reason),
  };
}
