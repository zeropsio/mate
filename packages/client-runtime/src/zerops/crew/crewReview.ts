/**
 * Who of a crew judges a built piece and whether they are at it now. Every surface that says a
 * piece is under review reads this one answer, from the reviewer's own review task.
 */
import type { CrewSnapshot, CrewTask, Crewmate } from "@t3tools/contracts";

import {
  type CrewStandsBy,
  crewPieceRead,
  crewPieceStands,
  crewWaitsFor,
} from "./crewPieceStands.ts";
import { CREW_REVIEW_WORDS } from "./phrases.ts";

/** Where one judge is with the piece, in the order a piece with several says them. */
const AT = ["reviews", "broke", "waits", "held", "next-turn", "unbegun"] as const;

interface Judge {
  readonly mate: Pick<Crewmate, "handle" | "displayName">;
  readonly at: (typeof AT)[number];
  /** Whom a `waits` one waits for by name; `null`: for an answer of the person's. */
  readonly waitsFor: string | null;
}

export interface CrewPieceReview {
  /** Whose face its row shows. */
  readonly handle: string;
  /** Everyone at the same of it, by name, the one whose face shows first. */
  readonly names: ReadonlyArray<string>;
  /** Its judge has a turn on it now: only then does the face's ring turn. */
  readonly now: boolean;
  /** Beside the piece's title: "Theo reviews", "Theo waits for Fen", "Waits for Theo". */
  readonly place: string;
  /** The same as a sentence, where the piece itself is on screen. */
  readonly words: string;
}

export type CrewReviewSnapshot = Pick<
  CrewSnapshot,
  "board" | "crewmates" | "attention" | "run" | "pulse"
>;

/** Who judges `task` and what they are at; `null` where nobody of its crew does. */
export function crewPieceReview(
  task: CrewTask,
  snapshot: CrewReviewSnapshot,
  mateName: string,
  run: CrewStandsBy["run"],
): CrewPieceReview | null {
  const { crewmates, pulse } = snapshot;
  const lead = crewmates.find((mate) => mate.kind === "lead");
  // An older Mate sends no pulse: whoever has a review open is then taken to be at it.
  const inTurn = pulse === undefined || pulse.kind === "unknown" ? null : new Set(pulse.who);
  const by = {
    needs: snapshot.attention,
    run,
    working: inTurn ?? new Set(crewmates.map((mate) => mate.handle)),
  };
  const judges = [...new Set(task.reviewing)].map(reviewerAt);
  // The lead may judge it early, while its reviewers have not begun.
  if (judges.length === 0 || task.leadAtIt === true) {
    const judged =
      task.leadAtIt !== undefined ||
      crewPieceStands(task, { ...by, working: new Set() }) === "lead-reviews";
    if (lead !== undefined && judged) {
      const now = task.leadAtIt ?? inTurn?.has(lead.handle) ?? true;
      judges.push({ mate: lead, at: now ? "reviews" : "next-turn", waitsFor: null });
    }
  }
  if (judges.length === 0) return null;
  const first = firstOf(judges);
  const names = judges
    .filter((judge) => judge.at === first.at && judge.waitsFor === first.waitsFor)
    .map((judge) => judge.mate.displayName);
  return {
    handle: first.mate.handle,
    names,
    now: first.at === "reviews",
    ...wordsOf(first, names, mateName),
  };

  function reviewerAt(handle: string): Judge {
    const mate = crewmates.find((each) => each.handle === handle) ?? {
      handle,
      displayName: handle,
      openTaskId: null,
    };
    const at = (where: Judge["at"], waitsFor: string | null = null): Judge => ({
      mate,
      at: where,
      waitsFor,
    });
    const reviews = snapshot.board.tasks.filter(
      (each) => each.reviews === task.id && each.owner === handle && !crewPieceRead(each).discarded,
    );
    // Its review is not on the Board: only its turn says whether it is at it.
    if (reviews.length === 0) return at(by.working.has(handle) ? "reviews" : "next-turn");
    return firstOf(reviews.map((review) => reviewAt(review, mate, at)));
  }

  function reviewAt(
    review: CrewTask,
    mate: Pick<Crewmate, "openTaskId" | "heldForUpdate">,
    at: (where: Judge["at"], waitsFor?: string | null) => Judge,
  ): Judge {
    switch (crewPieceStands(review, by)) {
      case "building":
      case "checking":
        // An answer to it may stand before the turn that takes it up.
        return at(by.working.has(review.owner) ? "reviews" : "next-turn");
      case "asks-mate":
        return at("waits", mateName);
      case "asks-lead":
      case "with-lead":
        return at("waits", lead?.displayName ?? null);
      case "asks":
        return at("waits");
      case "broke":
        return at("broke");
      case "started": {
        if (mate.openTaskId === review.id && mate.heldForUpdate === true) return at("held");
        const on = crewWaitsFor(review, snapshot.board.tasks, crewmates);
        return on === undefined ? at("next-turn") : at("waits", on.displayName);
      }
      // Queued, or given for an earlier version of the piece: this one is not begun. One planned
      // after another piece cannot begin before that is in, so it waits for who builds that.
      default: {
        const on = crewWaitsFor(review, snapshot.board.tasks, crewmates);
        return on === undefined || on.handle === review.owner
          ? at("unbegun")
          : at("waits", on.displayName);
      }
    }
  }
}

const firstOf = (judges: ReadonlyArray<Judge>): Judge =>
  judges.toSorted((a, b) => AT.indexOf(a.at) - AT.indexOf(b.at))[0]!;

function wordsOf(
  { at, waitsFor }: Judge,
  names: ReadonlyArray<string>,
  mateName: string,
): Pick<CrewPieceReview, "place" | "words"> {
  const same = (words: string) => ({ place: words, words });
  switch (at) {
    case "reviews":
      return { place: CREW_REVIEW_WORDS.reviews(names), words: CREW_REVIEW_WORDS.reviewing(names) };
    case "broke":
      return same(CREW_REVIEW_WORDS.broke(names));
    case "waits":
      return same(CREW_REVIEW_WORDS.waits(names, waitsFor));
    case "held":
      return same(CREW_REVIEW_WORDS.held(names, mateName));
    case "next-turn":
      return same(CREW_REVIEW_WORDS.nextTurn(names));
    case "unbegun":
      return {
        place: CREW_REVIEW_WORDS.nextTurn(names),
        words: CREW_REVIEW_WORDS.notStarted(names),
      };
  }
}
