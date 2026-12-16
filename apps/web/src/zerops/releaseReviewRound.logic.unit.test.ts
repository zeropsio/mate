import type { HqReleaseReview } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import {
  REVIEW_ROUND_WORDS,
  REVIEW_SETTLED,
  reviewRound,
  type ReviewRound,
} from "./releaseReviewRound.logic";

const OLD_HEAD = "review of the group at main's older head";
const NEW_HEAD = "review of the group at main's head now";
const PENDING: HqReleaseReview = { kind: "pending" };
const MOVED: HqReleaseReview = {
  kind: "failed",
  reason: "HQ refused this production release request.",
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

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |   return { shown: PENDING, round: { kind: "rereading", of: owner } }; →   return { shown: view, round: settled };
it("CDS-REVIEW-MOVED: A review HQ answers moved, for a group the sheet held older than HQ's, is never shown as a refusal: the group is read afresh, and a second moved answer to the same request asked afresh says in plain words that what goes out changed again; breaks: the sheet shows HQ's refusal of an older head with nothing new to review, or reads the group again for ever", () => {
  const [first, ...rest] = rounds(REVIEW_SETTLED, [
    { owner: OLD_HEAD, view: MOVED },
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(first).toEqual({ shown: PENDING, round: { kind: "rereading", of: OLD_HEAD } });
  expect(rest[0]?.shown).toEqual(PENDING);
  // The group read afresh made the same request: it is asked afresh, and HQ says moved again.
  expect(rounds({ kind: "read" }, [{ owner: OLD_HEAD, view: MOVED }])[0]?.shown).toEqual(PENDING);
  const again = rounds({ kind: "asked", of: OLD_HEAD, answered: true }, [
    { owner: OLD_HEAD, view: MOVED },
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(again.map(({ shown }) => shown)).toEqual([
    { kind: "failed", reason: REVIEW_ROUND_WORDS.moved },
    { kind: "failed", reason: REVIEW_ROUND_WORDS.moved },
  ]);
  // A finding HQ gave the current request is its answer, said as HQ gave it.
  expect(reviewRound({ owner: NEW_HEAD, view: FINDING, round: REVIEW_SETTLED }).shown).toBe(
    FINDING,
  );
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |       if (!round.answered) return { shown: PENDING, round }; →       if (round.answered) return { shown: PENDING, round };
it("CDS-REVIEW-AGAIN: Review again shows the review as read until the group was read afresh and a read of HQ's review of the request it makes, begun after the ask, ended, and a group that could not be read afresh is said so; breaks: Review again answers at once with the review the sheet already held", () => {
  const pressed = rounds({ kind: "rereading", of: OLD_HEAD }, [
    // The group's fresh read is under way; the review held stays unshown.
    { owner: OLD_HEAD, view: MOVED },
  ]);
  expect(pressed[0]?.shown).toEqual(PENDING);
  // The group answered with main's new head: the review of that request, asked afresh.
  const read = rounds({ kind: "read" }, [
    // The plan held of this request from an earlier opening, before the fresh ask went.
    { owner: NEW_HEAD, view: READY },
    { owner: NEW_HEAD, view: PENDING },
    { owner: NEW_HEAD, view: READY },
  ]);
  expect(read.map(({ shown }) => shown)).toEqual([PENDING, PENDING, PENDING]);
  expect(read[2]?.round).toEqual({ kind: "asked", of: NEW_HEAD, answered: false });
  // The fresh read ended: its answer is the sheet's.
  expect(
    reviewRound({
      owner: NEW_HEAD,
      view: READY,
      round: { kind: "asked", of: NEW_HEAD, answered: true },
    }).shown,
  ).toBe(READY);
  const unread = reviewRound({
    owner: OLD_HEAD,
    view: READY,
    round: { kind: "unread", of: OLD_HEAD },
  });
  expect(unread.shown).toEqual({ kind: "failed", reason: REVIEW_ROUND_WORDS.unread });
  // A head that moved meanwhile is reviewed as it is: what could not be read is no longer said.
  expect(
    reviewRound({ owner: NEW_HEAD, view: READY, round: { kind: "unread", of: OLD_HEAD } }),
  ).toEqual({ shown: READY, round: REVIEW_SETTLED });
});

// witness: apps/web/src/zerops/releaseReviewRound.logic.ts |       if (round.of !== owner) break; →       if (round.of === null) break;
it("CDS-REVIEW-HEAD-MOVES: A head that moves while a fresh review is asked leaves that round, and the review of the new head stands on its own answer; breaks: a merge landing during Review again shows the older head's answer, or none", () => {
  const moving = rounds({ kind: "asked", of: OLD_HEAD, answered: true }, [
    { owner: NEW_HEAD, view: PENDING },
    { owner: NEW_HEAD, view: READY },
  ]);
  expect(moving.map(({ shown }) => shown)).toEqual([PENDING, READY]);
  expect(moving[1]?.round).toEqual(REVIEW_SETTLED);
  // Two merges in a row: the new head's own moved answer reads the group afresh once more.
  expect(
    reviewRound({
      owner: NEW_HEAD,
      view: MOVED,
      round: { kind: "asked", of: OLD_HEAD, answered: true },
    }),
  ).toEqual({ shown: PENDING, round: { kind: "rereading", of: NEW_HEAD } });
});
