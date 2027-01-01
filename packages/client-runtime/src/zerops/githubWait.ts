/**
 * What a change waits on at GitHub, as HQ's standing names it: the required checks that have not
 * passed, the review that asked for changes, and a pressed Merge that did not happen.
 *
 * @module zerops/githubWait
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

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
export function requestedChangesOf(side: Side | null | undefined, said?: HqChange["said"]) {
  const wait = waitSide(side);
  if (said) {
    const quote = said.facts.review ?? said.besideFacts?.review;
    if (quote === undefined) return;
    const review = wait?.githubReview;
    const url =
      review?.state === "changes_requested" && review.said === quote ? review.url : undefined;
    return { said: quote.trim() ? quote : "", url };
  }
  const review = wait?.reason === "review" ? wait.githubReview : undefined;
  if (review?.state !== "changes_requested") return undefined;
  return { said: review.said.trim(), ...(review.url === undefined ? {} : { url: review.url }) };
}

/** The Mate's words for a review that asked for changes: the reviewer's request, to act on. */
export function requestedChangesPrompt(
  change: Pick<HqChange, "number" | "said">,
  side: Side | null | undefined,
): { readonly label: string; readonly prompt: string } | undefined {
  const asked = requestedChangesOf(side, change.said);
  if (asked === undefined) return undefined;
  return {
    label: "make the changes GitHub's reviewer asked for",
    prompt: `A reviewer asked for changes to change #${change.number} on GitHub${asked.said === "" ? "." : `: “${asked.said}”`}${asked.url === undefined ? "" : ` The review: ${asked.url}`} Make them in a new version of this change for me to accept. Leave merging to me.`,
  };
}
