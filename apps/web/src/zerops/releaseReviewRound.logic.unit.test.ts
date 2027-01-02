import type { HqReleaseReview } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import {
  REVIEW_ROUND_WORDS,
  REVIEW_SETTLED,
  reviewRound,
  reviewAfterPress,
  roundAfterReads,
  type ReviewRound,
} from "./releaseReviewRound.logic";

const OLD_HEAD = "review of the group at main's older head";
const NEW_HEAD = "review of the group at main's head now";
const PENDING: HqReleaseReview = { kind: "pending" };
const MOVED: HqReleaseReview = {
  kind: "failed",
  reason: "What goes out changed since it was reviewed. Review it again.",
  refusal: "candidate_moved",
  problems: [],
};
const FINDING: HqReleaseReview = {
  kind: "failed",
  reason: "api creation has an unpinned code source",
  refusal: "release_review_blocked",
};
const READY = { kind: "ready", plan: {}, request: {} } as unknown as HqReleaseReview;

/** Each render's step, the round carried from one to the next, as the hook carries it. */
function rounds(
  start: ReviewRound,
  renders: ReadonlyArray<{ readonly owner: string | null; readonly view: HqReleaseReview }>,
) {
  let round = start;
  return renders.map((render) => {
    const step = reviewRound({ ...render, round });
    round = step.round;
    return step;
  });
}

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |   return { shown: PENDING, round: { kind: "rereading", of: owner, pressed: false } }; →   return { shown: view, round: settled };
it("CDS-REVIEW-MOVED: A review HQ answers moved is never shown as a refusal at once: the sheet reads the group again by itself, once per request, and a finding HQ gave the current request is its answer; breaks: the sheet shows HQ's refusal of an older head with nothing new to review", () => {
  const [first, second] = rounds(REVIEW_SETTLED, [
    { owner: OLD_HEAD, view: MOVED },
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(first).toEqual({
    shown: PENDING,
    round: { kind: "rereading", of: OLD_HEAD, pressed: false },
  });
  expect(second?.shown).toEqual(PENDING);
  expect(reviewRound({ owner: NEW_HEAD, view: FINDING, round: REVIEW_SETTLED }).shown).toBe(
    FINDING,
  );
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |         : { shown: view, round: { kind: "held", of: owner } }; →         : { shown: PENDING, round: { kind: "asked", of: owner, answered: false } };
it("CDS-REVIEW-SAME-REQUEST: Where the sheet's own read of the group makes the same request, HQ's answer stands as it is until the input changes or the person presses Review again, and is never asked again by itself; breaks: a definitive refusal is asked again by the sheet without anything changed, or read again for ever", () => {
  const held = rounds({ kind: "read", of: OLD_HEAD, pressed: false }, [
    { owner: OLD_HEAD, view: MOVED },
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(held.map(({ shown }) => shown)).toEqual([MOVED, MOVED]);
  expect(held[1]?.round).toEqual({ kind: "held", of: OLD_HEAD });
  // The input changed: the new request's own moved answer reads the group once more.
  expect(
    reviewRound({ owner: NEW_HEAD, view: MOVED, round: { kind: "held", of: OLD_HEAD } }).round,
  ).toEqual({ kind: "rereading", of: NEW_HEAD, pressed: false });
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |       if (!round.answered) return { shown: PENDING, round }; →       if (round.answered) return { shown: PENDING, round };
it("CDS-REVIEW-AGAIN: Review again on an unchanged request asks HQ's review again and shows it as read until a read begun after the ask ended; a second moved answer says in plain words that what goes out changed again, and a group that could not be checked is said so; breaks: Review again answers at once with the review the sheet already held", () => {
  const pressed = rounds({ kind: "rereading", of: OLD_HEAD, pressed: true }, [
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(pressed[0]?.shown).toEqual(PENDING);
  const read = rounds({ kind: "read", of: OLD_HEAD, pressed: true }, [
    // The plan held of this request from before the press.
    { owner: OLD_HEAD, view: READY },
    { owner: OLD_HEAD, view: PENDING },
    { owner: OLD_HEAD, view: READY },
  ]);
  expect(read.map(({ shown }) => shown)).toEqual([PENDING, PENDING, PENDING]);
  expect(read[2]?.round).toEqual({ kind: "asked", of: OLD_HEAD, answered: false });
  const answered: ReviewRound = { kind: "asked", of: OLD_HEAD, answered: true };
  expect(reviewRound({ owner: OLD_HEAD, view: READY, round: answered }).shown).toBe(READY);
  expect(reviewRound({ owner: OLD_HEAD, view: MOVED, round: answered }).shown).toEqual({
    kind: "failed",
    reason: REVIEW_ROUND_WORDS.moved,
  });
  const unread: ReviewRound = { kind: "unread", of: OLD_HEAD };
  expect(reviewRound({ owner: OLD_HEAD, view: READY, round: unread }).shown).toEqual({
    kind: "failed",
    reason: REVIEW_ROUND_WORDS.unread,
  });
  // A head that moved meanwhile is reviewed as it is: what could not be checked is no longer said.
  expect(reviewRound({ owner: NEW_HEAD, view: READY, round: unread })).toEqual({
    shown: READY,
    round: REVIEW_SETTLED,
  });
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |       if (owner === null || owner !== round.of) return { shown: view, round: REVIEW_SETTLED }; →       if (owner === null) return { shown: view, round: REVIEW_SETTLED };
it("CDS-REVIEW-HEAD-MOVES: Where the group read again makes another request, its review is that request's own read, begun after the press, and is not asked a second time; a head that moves while a review is asked again leaves that round; breaks: one press posts two full reviews of the same request, or a merge landing during Review again shows the older head's answer", () => {
  expect(
    rounds({ kind: "read", of: OLD_HEAD, pressed: true }, [
      { owner: NEW_HEAD, view: PENDING },
      { owner: NEW_HEAD, view: READY },
    ]),
  ).toEqual([
    { shown: PENDING, round: REVIEW_SETTLED },
    { shown: READY, round: REVIEW_SETTLED },
  ]);
  expect(
    reviewRound({
      owner: NEW_HEAD,
      view: READY,
      round: { kind: "asked", of: OLD_HEAD, answered: false },
    }),
  ).toEqual({ shown: READY, round: REVIEW_SETTLED });
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |       return reads.every((read) => read !== "unanswered") →       return reads.length > 0
it("CDS-REVIEW-UNANSWERED: Review again on an unchanged request that HQ leaves unanswered past the wait says Mate couldn't check what goes out, with Review again beside it, while HQ's own answer, a refusal too, is the review's; breaks: the sheet says what goes out changed again while HQ reviewed nothing", () => {
  const asked: ReviewRound = { kind: "asked", of: OLD_HEAD, answered: false };
  const after = (read: "answered" | "refused" | "unanswered") =>
    reviewRound({ owner: OLD_HEAD, view: MOVED, round: roundAfterReads(asked, [read]) }).shown;
  expect({
    unanswered: after("unanswered"),
    refused: after("refused"),
    answered: after("answered"),
  }).toEqual({
    unanswered: { kind: "failed", reason: REVIEW_ROUND_WORDS.unread },
    refused: { kind: "failed", reason: REVIEW_ROUND_WORDS.moved },
    answered: { kind: "failed", reason: REVIEW_ROUND_WORDS.moved },
  });
  // The group read again: unchecked unless both reads answered.
  const rereading: ReviewRound = { kind: "rereading", of: OLD_HEAD, pressed: true };
  expect(roundAfterReads(rereading, ["answered", "refused"])).toEqual({
    kind: "unread",
    of: OLD_HEAD,
  });
  expect(roundAfterReads(rereading, ["answered", "answered"])).toEqual({
    kind: "read",
    of: OLD_HEAD,
    pressed: true,
  });
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts | code === "release_plan_changed" → code === "candidate_moved"
it("CDS-REVIEW-CHANGED: A changed plan at approval asks for a new review and shows its answer for a new slide", () => {
  const round = reviewAfterPress(OLD_HEAD, "release_plan_changed");
  expect(round).toEqual({ kind: "asked", of: OLD_HEAD, answered: false });
  if (!round) return;
  expect(reviewRound({ owner: OLD_HEAD, view: READY, round }).shown).toEqual(PENDING);
  const updated = { ...READY, plan: { hash: "new" } } as HqReleaseReview;
  expect(
    reviewRound({ owner: OLD_HEAD, view: updated, round: roundAfterReads(round, ["answered"]) })
      .shown,
  ).toBe(updated);
  // witness: apps/web/src/zerops/releaseReviewRound.logic.ts | code === "git_release_blocked" → code === "candidate_moved"
  expect(reviewAfterPress(OLD_HEAD, "git_release_blocked")).toEqual(round);
  expect(reviewAfterPress(OLD_HEAD, "release_running")).toBeUndefined();
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts | return { kind: "rereading", of: owner, pressed: true }; → return { kind: "rereading", of: owner, pressed: false };
it("CDS-R-NEW-READ: If HQ rejects a slide and the group still names the same request, only a fresh review allows another slide", () => {
  for (const code of ["candidate_moved", "group_moved", "production_moved"]) {
    const start = reviewAfterPress(OLD_HEAD, code);
    expect(start?.kind).toBe("rereading");
    if (!start) return;
    const group = roundAfterReads(start, ["answered", "answered"]);
    const next = reviewRound({ owner: OLD_HEAD, view: READY, round: group });
    expect(next.shown).toEqual(PENDING);
    expect(next.round).toEqual({ kind: "asked", of: OLD_HEAD, answered: false });
    const read = roundAfterReads(next.round, ["answered"]);
    expect(reviewRound({ owner: OLD_HEAD, view: READY, round: read }).shown).toBe(READY);
  }
});
