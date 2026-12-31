import { expect, it } from "vite-plus/test";

import { crewTaskReview, releaseReview, rollbackReview } from "./reviewVerdict.ts";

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

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts | why: outcome.error ?? outcome.detail ?? "Its deploy failed", → why: outcome.detail ?? "Its deploy failed",
it("ZV-BACKWHY: A failed roll back says why its deploy failed; breaks: it says only that a deploy failed, which its title already says", () => {
  const { verdict } = rollbackReview({
    comparisons: { leaving: "known", comingBack: "known" },
    tag: "v0.1.0",
    nextTag: "v0.1.2",
    live: "v0.1.1",
    services: ["app"],
    permission: { allowed: true },
    press: { kind: "done" },
    outcome: { kind: "failed", detail: "The deploy of app failed", error: "npm ci exited 1" },
    now: 0,
  });
  expect(verdict.why).toBe("npm ci exited 1");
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

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts | (press.kind === "done" && state === pressedAt?.state && !superseded); → (press.kind === "done" && state === pressedAt?.state);
it("ZV-PRESSVERSION: An Accept that waits to go in holds the sheet for the version it was pressed on, and a newer version is offered its own Accept; breaks: a piece built again while its Accept waited says it is going in for ever and can't be accepted", () => {
  const at = (version: number) => {
    const { verdict, primary } = crewTaskReview({
      ownerName: "Nico",
      mateName: "Opal",
      state: "ready",
      version,
      check: null,
      diffStat: null,
      conflicts: [],
      waitingOn: [],
      landedCommit: null,
      press: { kind: "done" },
      pressedAt: { state: "ready", version: 1 },
    });
    return [verdict.state === "landing", primary?.enabled];
  };
  expect([at(1), at(2)]).toEqual([
    [true, false],
    [false, true],
  ]);
});

// witness: packages/client-runtime/src/zerops/reviewVerdict.ts | const moved = (outcome.live ?? []).filter( → const moved = ([] as ReadonlyArray<string>).filter(
it("ZV-PARTLY: A release that failed in one part after another part it redeployed went live names that part as running the new version and the rest as still running the release before; one that moved nothing says production still runs the release before, and a part it did not redeploy is never named; breaks: v6 failed in api while web already runs it, and the review says production still runs v5", () => {
  const consequence = (live: ReadonlyArray<string>) =>
    releaseReview({
      tag: "v6",
      gate: { allowed: true },
      permission: { allowed: true },
      changes: 2,
      onStage: undefined,
      services: ["web", "api"],
      replaces: { kind: "release", tag: "v5" },
      outcome: { kind: "failed", services: ["api"], live },
      productionMoved: live.length > 0,
      now: 0,
    }).consequence;
  expect([consequence(["web", "docs"]), consequence(["docs"])]).toEqual([
    "web runs v6; the rest of production still runs v5.",
    "Production still runs v5.",
  ]);
});
