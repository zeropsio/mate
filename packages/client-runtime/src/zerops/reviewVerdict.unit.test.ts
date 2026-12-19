import { expect, it } from "vite-plus/test";

import { RELEASE_CHECKING } from "./release.ts";
import { crewTaskReview, releaseReview } from "./reviewVerdict.ts";

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts | (input.outcome.kind === "failed" && input.productionMoved !== true); → (input.outcome.kind === "failed" && input.productionMoved === true);
it("ZV147: A failed release that moved nothing offers no roll back; one that moved some does", () => {
  const review = (productionMoved: boolean) =>
    releaseReview({
      tag: "v0.1.1",
      gate: { allowed: true },
      permission: { allowed: true },
      changes: 1,
      onStage: undefined,
      services: ["app"],
      replaces: { kind: "release", tag: "v0.1.0" },
      outcome: { kind: "failed", services: ["app"] },
      productionMoved,
      now: 0,
    });
  expect(review(false).ifWrong).toBeUndefined();
  expect(review(true).ifWrong).toContain("v0.1.0");
});

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts |         why: releaseReadingWords(input.gate.waitingOn), →         why: releaseReadingWords(undefined),
it("ZV-WAITINGON: A release still read names the input it waits on, so a wait that never ends says what it lacks; breaks: the card spins on a bare Reading", () => {
  const review = releaseReview({
    tag: "v0.1.3",
    gate: { allowed: false, reason: RELEASE_CHECKING, waitingOn: "the versions production runs" },
    permission: { allowed: true },
    changes: 1,
    onStage: undefined,
    services: ["app"],
    replaces: { kind: "release", tag: "v0.1.2" },
    outcome: { kind: "offered" },
    now: 0,
  });
  expect(review.verdict.why).toBe(
    "Reading what production needs: waiting on the versions production runs…",
  );
});

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts |             : review.verdict === "reject" && note !== "" →             : review.verdict === "accept" && note !== ""
it("ZV-REVIEWDONE: A reviewed review piece is done with its reviewer's verdict on the piece it reviews, approved or rejected with why, and offers no Accept; breaks: a rejection reads as approved, or the person is offered Accept on a review", () => {
  const reviewed = (verdict: "accept" | "reject", note: string) => {
    const model = crewTaskReview({
      ownerName: "Mira",
      mateName: "Opal",
      state: "reviewed",
      check: null,
      diffStat: null,
      conflicts: [],
      waitingOn: [],
      landedCommit: null,
      review: { verdict, note, of: "Pot size" },
    });
    return model;
  };
  const approved = reviewed("accept", "");
  const rejected = reviewed("reject", "The hint overlaps the button");
  expect({
    distinct: approved.verdict.title !== rejected.verdict.title,
    why: rejected.verdict.why,
    accept: [approved.primary, rejected.primary],
  }).toEqual({
    distinct: true,
    why: "The hint overlaps the button",
    accept: [undefined, undefined],
  });
});
