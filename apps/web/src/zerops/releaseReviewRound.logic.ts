/**
 * A release review asked again: by the person's Review again, or by the sheet itself where HQ
 * answers that what goes out moved under the review (`candidate_moved`, `group_moved`). Either
 * reads the release's group afresh first (the application's Work, which names the candidate, and
 * its detail, which names the heads), then asks HQ's review afresh of the request that group
 * makes. A refusal HQ gave a group older than the sheet's is never what the sheet says.
 *
 * Pure: the hook (`useReleaseServicePlan`) runs the reads each round asks for.
 */
import type { HqReleaseReview } from "@t3tools/client-runtime/data";

/**
 * - `settled` — nothing asked beyond the review's own read;
 * - `rereading` — the group is read afresh, for the review of `of`;
 * - `read` — the group answered afresh: the review of the request it makes is asked next;
 * - `asked` — the review of `of` was asked afresh after the group's read; `answered` once a read
 *   begun after that ask ended, so an answer from before it is never taken for its own;
 * - `unread` — the group could not be read afresh, while the review is still of `of`.
 */
export type ReviewRound =
  | { readonly kind: "settled" }
  | { readonly kind: "rereading"; readonly of: string | null }
  | { readonly kind: "read" }
  | { readonly kind: "asked"; readonly of: string; readonly answered: boolean }
  | { readonly kind: "unread"; readonly of: string | null };

export const REVIEW_SETTLED: ReviewRound = { kind: "settled" };

/** HQ's answers that the review's group is older than HQ's: the group is read again. */
const MOVED: ReadonlySet<string> = new Set(["candidate_moved", "group_moved"]);

export const REVIEW_ROUND_WORDS = {
  /** The group could not be read afresh: the review the sheet holds may be of an older one. */
  unread: "Mate couldn't read afresh what goes out. Review again reads it again.",
  /** Read afresh and reviewed afresh, and HQ still says it moved: main moves as it is reviewed. */
  moved: "What goes out changed again while HQ reviewed it.",
} as const;

const PENDING: HqReleaseReview = { kind: "pending" };

/**
 * What the sheet shows of the review of `owner` (its current request; `null` while none is asked)
 * and the round it stands in from here. A moved answer reads the group again once per request; a
 * second one for the same request, asked afresh, is said in plain words with Review again.
 */
export function reviewRound(input: {
  readonly owner: string | null;
  readonly view: HqReleaseReview;
  readonly round: ReviewRound;
}): { readonly shown: HqReleaseReview; readonly round: ReviewRound } {
  const { owner, view, round } = input;
  switch (round.kind) {
    case "rereading":
      return { shown: PENDING, round };
    case "read":
      return owner === null
        ? { shown: view, round: REVIEW_SETTLED }
        : { shown: PENDING, round: { kind: "asked", of: owner, answered: false } };
    case "unread":
      if (round.of === owner)
        return { shown: { kind: "failed", reason: REVIEW_ROUND_WORDS.unread }, round };
      break;
    case "asked":
      if (round.of !== owner) break;
      // Until the fresh read ended, the answer held is from before it.
      if (!round.answered) return { shown: PENDING, round };
      if (moved(view))
        return { shown: { kind: "failed", reason: REVIEW_ROUND_WORDS.moved }, round };
      return { shown: view, round };
    case "settled":
      break;
  }
  const settled = round.kind === "settled" ? round : REVIEW_SETTLED;
  if (owner === null || !moved(view)) return { shown: view, round: settled };
  return { shown: PENDING, round: { kind: "rereading", of: owner } };
}

const moved = (view: HqReleaseReview): boolean =>
  view.kind === "failed" && view.refusal !== undefined && MOVED.has(view.refusal);
