import { expect, it } from "vite-plus/test";

import { crewSetupStep, type CrewSetupInput } from "./crewSetupStep.ts";

const lead = { kind: "lead" as const };
const reviewer = { kind: "reader" as const };
const builder = { kind: "writer" as const };

// witness: packages/client-runtime/src/zerops/crew/crewSetupStep.ts | const live = crew.seats.some((seat) => seat.kind === "writer"); → const live = crew.seats.length > 0;
it("CA+1: A crew not created yet offers Create crew, live only once a builder sits; a lead or a reviewer alone leaves it off", () => {
  const slot = (seats: CrewSetupInput["seats"]) =>
    crewSetupStep({ created: false, seats, atWork: false, ready: false }).slot;
  expect([slot([]), slot([lead, reviewer]), slot([lead, builder])]).toEqual([
    { kind: "create", live: false },
    { kind: "create", live: false },
    { kind: "create", live: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewSetupStep.ts | if (crew.atWork) return { slot: { kind: "work" }, removable: false }; → if (crew.atWork) return { slot: { kind: "work" }, removable: true };
it("CA+3: A crew at work on a task shows the task in its slot and cannot be removed; a created crew with no task can, a crew not created has nothing to remove", () => {
  const seats = [lead, builder];
  expect([
    crewSetupStep({ created: true, seats, atWork: true, ready: true }),
    crewSetupStep({ created: true, seats, atWork: false, ready: true }).removable,
    crewSetupStep({ created: false, seats, atWork: false, ready: false }).removable,
  ]).toEqual([{ slot: { kind: "work" }, removable: false }, true, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crewSetupStep.ts | return { slot: { kind: "up-next", task: crew.upNext }, removable: false }; → return { slot: { kind: "up-next", task: crew.upNext }, removable: true };
it("CA+11: A crew whose task waits for the Mate's other crew shows that task in its slot, Up next, and cannot be removed; breaks: a waiting crew offers its set-up or Remove crew", () => {
  const seats = [lead, builder];
  expect(
    crewSetupStep({
      created: true,
      seats,
      atWork: false,
      ready: true,
      upNext: "Remember the last address",
    }),
  ).toEqual({ slot: { kind: "up-next", task: "Remember the last address" }, removable: false });
});

// witness: packages/client-runtime/src/zerops/crew/crewSetupStep.ts |   if (crew.ready && !crew.seats.some((seat) => seat.kind === "lead")) { →   if (false) {
it("CA+17: A created crew nobody leads shows its set-up while its copies are made and nothing in its slot once they stand, since each seat opens its builder's conversation; a crew with a lead keeps its set-up; breaks: a leaderless crew keeps a Give it a task it can never take, or hides a copy still being made", () => {
  const slot = (seats: CrewSetupInput["seats"], ready: boolean) =>
    crewSetupStep({ created: true, seats, atWork: false, ready }).slot;
  expect([
    slot([builder, builder], false),
    slot([builder, builder], true),
    slot([lead, builder], true),
  ]).toEqual([{ kind: "setup" }, null, { kind: "setup" }]);
});
