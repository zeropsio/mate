/**
 * A release review asked again: by the person's Review again, or by the sheet itself where HQ
 * answers that what goes out moved under the review (`candidate_moved`, `group_moved`). Either
 * reads the release's group again first (the application's Work, which names the candidate, and
 * its detail, which names the heads). A group that now makes another request is reviewed by that
 * request's own read, begun after the press. One that makes the same request is asked again only
 * on the person's press; the sheet's own round shows HQ's answer as it stands, so a refusal of an
 * unchanged request waits for changed input or the press. A refusal HQ gave a group older than the
 * sheet's is never what the sheet says.
 *
 * If approval finds a changed plan, the sheet asks for the same request again without another press.
 * Pure: the hook (`useReleaseServicePlan`) runs the reads each round asks for.
 */
import type { HqReleaseReview, ReadAfresh } from "@t3tools/client-runtime/data";

/**
 * - `settled` — nothing asked beyond the review's own read;
 * - `rereading` — the group is read again, for the review of `of`, `pressed` by the person or not;
 * - `read` — the group answered: the request it makes is compared with `of`'s;
 * - `asked` — the person's press, the request unchanged: the review of `of` is asked again;
 *   `answered` once a read begun after that ask ended, so an answer from before it is never taken
 *   for its own;
 * - `held` — the sheet's own round found the same request: HQ's answer of `of` stands as it is;
 * - `unread` — the group could not be read again, while the review is still of `of`.
 */
export type ReviewRound =
  | { readonly kind: "settled" }
  | { readonly kind: "rereading"; readonly of: string | null; readonly pressed: boolean }
  | { readonly kind: "read"; readonly of: string | null; readonly pressed: boolean }
  | { readonly kind: "asked"; readonly of: string; readonly answered: boolean }
  | { readonly kind: "held"; readonly of: string }
  | { readonly kind: "unread"; readonly of: string | null };

export const REVIEW_SETTLED: ReviewRound = { kind: "settled" };

/** HQ's answers that the review's group is older than HQ's: the group is read again. */
const MOVED: ReadonlySet<string> = new Set(["candidate_moved", "group_moved"]);

/** HQ refused for what goes out having moved since it was read: Review again is its way back. */
export const movedSinceRead = (refusal: string | undefined): boolean =>
  refusal !== undefined && MOVED.has(refusal);

export const REVIEW_ROUND_WORDS = {
  /** The group could not be read again: the review the sheet holds may be of an older one. */
  unread: "Mate couldn't check what goes out. Review again checks it again.",
  /** Checked again and reviewed again, and HQ still says it moved: main moves as it is reviewed. */
  moved: "What goes out changed again while it was checked.",
  /** The press met another plan than the one shown: nothing went out, and the new one is shown. */
  replaced:
    "Production changed since this was shown. Nothing went out. Check it again, then slide.",
} as const;

const PENDING: HqReleaseReview = { kind: "pending" };

/**
 * What the sheet shows of the review of `owner` (its current request; `null` while none is asked)
 * and the round it stands in from here. A moved answer reads the group again once per request.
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
      // Another request: its own read began after the group's, so its answer is its own.
      if (owner === null || owner !== round.of) return { shown: view, round: REVIEW_SETTLED };
      return round.pressed
        ? { shown: PENDING, round: { kind: "asked", of: owner, answered: false } }
        : { shown: view, round: { kind: "held", of: owner } };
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
    case "held":
      if (round.of === owner) return { shown: view, round };
      break;
    case "settled":
      break;
  }
  const settled = round.kind === "settled" ? round : REVIEW_SETTLED;
  if (owner === null || !moved(view)) return { shown: view, round: settled };
  return { shown: PENDING, round: { kind: "rereading", of: owner, pressed: false } };
}

/**
 * The round once the reads it asked for ended (`ReadAfresh`). The group read again is `read` only
 * where every read answered. The review asked again is `answered` by HQ's answer, a refusal too;
 * none in time leaves the group unchecked, never a review HQ did not give.
 */
export function roundAfterReads(round: ReviewRound, reads: ReadonlyArray<ReadAfresh>): ReviewRound {
  switch (round.kind) {
    case "rereading":
      return reads.every((read) => read === "answered")
        ? { kind: "read", of: round.of, pressed: round.pressed }
        : { kind: "unread", of: round.of };
    case "asked":
      return reads.every((read) => read !== "unanswered")
        ? { ...round, answered: true }
        : { kind: "unread", of: round.of };
    default:
      return round;
  }
}

const moved = (view: HqReleaseReview): boolean =>
  view.kind === "failed" && movedSinceRead(view.refusal);

export function reviewAfterPress(
  owner: string | null,
  code: string | undefined,
): ReviewRound | undefined {
  return owner !== null && code === "release_plan_changed"
    ? { kind: "asked", of: owner, answered: false }
    : undefined;
}
