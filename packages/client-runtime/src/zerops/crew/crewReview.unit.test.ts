import type { CrewPieceStands, CrewSnapshot, CrewTask, Crewmate } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewRunRead } from "./crewRunStanding.ts";
import { crewPieceReview } from "./crewReview.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

const fixture = crewSnapshotFixture();
const [lead, backend, frontend, erik] = fixture.crewmates as [
  Crewmate,
  Crewmate,
  Crewmate,
  Crewmate,
];
const reviewer: Crewmate = { ...erik, kind: "reader", openTaskId: null };
const built: CrewTask = {
  ...fixture.board.tasks[0]!,
  id: "built",
  owner: backend.handle,
  state: "review",
  standing: "checking",
  reviewing: [reviewer.handle],
};
const review = (standing: CrewPieceStands, fields: Partial<CrewTask> = {}): CrewTask => ({
  ...built,
  id: `review-${fields.owner ?? reviewer.handle}`,
  owner: reviewer.handle,
  state: standing === "next" ? "queued" : standing === "reviewed" ? "reviewed" : "working",
  standing,
  reviews: built.id,
  reviewing: [],
  ...fields,
});
const pulse = (who: ReadonlyArray<string>) =>
  ({ kind: "works", since: built.createdAt, who: [...who] }) as NonNullable<CrewSnapshot["pulse"]>;
const crew = (
  tasks: ReadonlyArray<CrewTask>,
  crewmates: ReadonlyArray<Crewmate> = [lead, backend, frontend, reviewer],
): CrewSnapshot => ({
  ...fixture,
  crewmates: [...crewmates],
  attention: [],
  board: { ...fixture.board, tasks: [...tasks] },
  pulse: pulse([reviewer.handle, frontend.handle]),
});
const said = (snapshot: CrewSnapshot, task = built) => {
  const answer = crewPieceReview(task, snapshot, "Fen", crewRunRead(snapshot));
  return answer === null ? null : [answer.now, answer.place];
};

// witness: packages/client-runtime/src/zerops/crew/crewReview.ts | return on === undefined || on.handle === review.owner → return on !== undefined || true
it("CA-REVIEWNOW: A built piece says its reviewer reviews it only while the reviewer is at that review; one that waits is said to wait and for whom, one planned after another piece waits for who builds that, and one that has only not begun it is said so; breaks: three pieces read as reviewed at once by a reviewer who waits for its Mate and works on none, or a finished piece seems held up by an idle reviewer while another builder is what everybody waits for", () => {
  const held = { ...reviewer, openTaskId: review("started").id, heldForUpdate: true as const };
  expect({
    atIt: said(crew([built, review("building")])),
    answered: said({ ...crew([built, review("building")]), pulse: pulse([]) }),
    mate: said(crew([built, review("asks-mate")])),
    lead: said(crew([built, review("asks-lead")])),
    person: said(crew([built, review("asks")])),
    update: said(crew([built, review("started")], [lead, backend, held])),
    builder: said(
      crew([
        built,
        { ...built, id: "other", owner: frontend.handle, state: "working" },
        review("started", { dependsOn: [built.id, "other"], waitsForWord: true }),
      ]),
    ),
    word: said(crew([built, review("started", { dependsOn: [], waitsForWord: true })])),
    betweenTurns: said(crew([built, review("started")])),
    queued: said(crew([built, review("next")])),
    queuedAfter: said(
      crew([
        built,
        { ...built, id: "other", owner: frontend.handle, state: "working" },
        review("next", { dependsOn: ["other"] }),
      ]),
    ),
    afterItIsIn: said(
      crew([
        built,
        { ...built, id: "other", owner: frontend.handle, state: "landed", standing: "in" },
        review("next", { dependsOn: ["other"] }),
      ]),
    ),
    earlierVersion: said(crew([built, review("reviewed")])),
  }).toEqual({
    atIt: [true, "Erik reviews"],
    answered: [false, "Waits for Erik"],
    mate: [false, "Erik waits for Fen"],
    lead: [false, "Erik waits for Lead"],
    person: [false, "Erik waits for an answer"],
    update: [false, "Erik waits for Fen's update"],
    builder: [false, "Erik waits for Frontend"],
    word: [false, "Erik waits for Lead"],
    betweenTurns: [false, "Waits for Erik"],
    queued: [false, "Waits for Erik"],
    queuedAfter: [false, "Erik waits for Frontend"],
    afterItIsIn: [false, "Waits for Erik"],
    earlierVersion: [false, "Waits for Erik"],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewReview.ts | .filter((judge) => judge.at === first.at && judge.waitsFor === first.waitsFor) → .filter(() => true)
it("CA-REVIEWTWO: A piece two crewmates review names only the one at it, and both once both are at the same; breaks: a reviewer who has not begun reads as reviewing beside the one who does", () => {
  const two = { ...built, reviewing: [reviewer.handle, frontend.handle] };
  const by = (first: CrewPieceStands, second: CrewPieceStands) =>
    said(crew([two, review(first), review(second, { owner: frontend.handle })]), two);
  expect([by("next", "building"), by("building", "building"), by("next", "next")]).toEqual([
    [true, "Frontend reviews"],
    [true, "Erik and Frontend review"],
    [false, "Waits for Erik and Frontend"],
  ]);
  // One crewmate with two reviews of the piece is at it with the first, the second queued.
  expect(said(crew([built, review("building"), { ...review("next"), id: "again" }]))).toEqual([
    true,
    "Erik reviews",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewReview.ts | const now = task.leadAtIt ?? inTurn?.has(lead.handle) ?? true; → const now = inTurn?.has(lead.handle) ?? true;
it("CA-REVIEWLEAD: Of the pieces a lead judges, only the one its running turn is about says it reviews; an older Mate that does not say which has its lead at all of them while the lead has a turn; breaks: every built piece reads as reviewed by the lead at once", () => {
  const judged = (leadAtIt?: boolean): CrewTask => ({
    ...built,
    standing: "lead-reviews",
    reviewing: [],
    ...(leadAtIt === undefined ? {} : { leadAtIt }),
  });
  const inTurn = { ...crew([]), pulse: pulse([lead.handle]) };
  expect([
    said(inTurn, judged(true)),
    said(inTurn, judged(false)),
    said(inTurn, judged()),
    said(crew([]), judged()),
    // Judged early, while its reviewer has not begun.
    said(crew([review("next")]), { ...built, leadAtIt: true }),
  ]).toEqual([
    [true, "Lead reviews"],
    [false, "Waits for Lead"],
    [true, "Lead reviews"],
    [false, "Waits for Lead"],
    [true, "Lead reviews"],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewReview.ts | working: inTurn ?? new Set(crewmates.map((mate) => mate.handle)), → working: inTurn ?? new Set<string>(),
it("CA-REVIEWOLDER: A Mate that sends no pulse and no standing has a reviewer with a review open at it, and says nobody reviews where it names no reviewer; breaks: every piece under review on an older Mate reads as waiting for its reviewer", () => {
  const { standing: _, ...older } = review("building");
  const { pulse: __, ...unpulsed } = crew([built, older]);
  expect([said(unpulsed), said(unpulsed, { ...built, reviewing: [] })]).toEqual([
    [true, "Erik reviews"],
    null,
  ]);
});
