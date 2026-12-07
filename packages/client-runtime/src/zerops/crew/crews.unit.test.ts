import { expect, it } from "vite-plus/test";

import {
  crewHoldOf,
  crewNameFor,
  crewSeatCandidates,
  crewToUse,
  newCrewId,
  type CrewChoice,
} from "./crews.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

// witness: packages/client-runtime/src/zerops/crew/crews.ts | if (!taken.includes(id)) return id; → return id;
it("CA46: A new crew is written under the first crew<n> from 2 that no crew of the Mate holds; breaks: a new crew overwrites an existing crew's home", () => {
  expect([newCrewId(["main"]), newCrewId(["main", "crew2", "crew4"]), newCrewId([])]).toEqual([
    "crew2",
    "crew3",
    "crew2",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewmates.filter((crewmate) => !seated.includes(crewmate.handle)); → return crewmates;
it("CA47: A crew's + seat offers the Mate's crewmates not seated in this crew yet, in the Mate's order; breaks: a crewmate is offered twice to one crew", () => {
  const crewmates = [
    { handle: "nell" },
    { handle: "theo" },
    { handle: "edda" },
    { handle: "vale" },
  ];
  expect(crewSeatCandidates(crewmates, ["nell", "vale"]).map((row) => row.handle)).toEqual([
    "theo",
    "edda",
  ]);
});

const crew = (id: string, fields: Partial<CrewChoice> = {}): CrewChoice => ({
  id,
  atWork: false,
  upNext: false,
  hasLead: true,
  ...fields,
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return (takers.find((crew) => !crew.atWork) ?? takers[0])?.id ?? null; → return takers[0]?.id ?? null;
it("CA48: The Mate's card offers the first free crew with a lead for a task, else the first busy one, whose task then waits; a crew with no lead or a task already up next is never offered; breaks: the card offers a busy crew while a free one stands", () => {
  expect([
    crewToUse([crew("feature", { atWork: true }), crew("fix")]),
    crewToUse([crew("feature", { atWork: true }), crew("fix", { hasLead: false })]),
    crewToUse([crew("feature", { atWork: true, upNext: true }), crew("fix", { upNext: true })]),
  ]).toEqual(["fix", "feature", null]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewRunActive(run) && run.from?.task === taskId ? { kind: "run", runId: run.id } : null; → return crewRunActive(run) ? { kind: "run", runId: run.id } : null;
it("CA55: A crew holds a Board task up next while its start up next is for it, and by its run while that run is on and is for it; a run that ended, or a start or run for another task, holds nothing; breaks: undoing a refused Give stops another task's run, or Put back leaves a crew to start a task no longer on its Mate", () => {
  const fixture = crewSnapshotFixture();
  const working = crewSnapshotFixture({
    run:
      fixture.run === null ? null : { ...fixture.run, from: { conversationId: "c", task: "b-7" } },
  });
  const ended = crewSnapshotFixture({
    run: working.run === null ? null : { ...working.run, state: "stopped" },
  });
  const waiting = crewSnapshotFixture({
    run: null,
    upNext: { at: "2026-12-06T09:00:00.000Z", from: { conversationId: "c", task: "b-9" } },
  });
  expect([
    crewHoldOf(working, "b-7"),
    crewHoldOf(working, "b-9"),
    crewHoldOf(ended, "b-7"),
    crewHoldOf(waiting, "b-9"),
    crewHoldOf(waiting, "b-7"),
  ]).toEqual([{ kind: "run", runId: "run-3" }, null, null, { kind: "up-next" }, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | if (!held.has(name.toLowerCase())) return name; → return name;
it("CA72: A crew made without a name is called Crew, and the Mate's next ones Crew 2 and Crew 3: the first of those no other crew of the Mate holds, however it is cased; breaks: every crew made without a name is called the same, and the Mate's crews cannot be told apart", () => {
  expect([
    crewNameFor([]),
    crewNameFor(["Guestbook crew"]),
    crewNameFor(["Crew"]),
    crewNameFor(["crew ", "Crew 2"]),
    crewNameFor(["Crew 2"]),
  ]).toEqual(["Crew", "Crew", "Crew 2", "Crew 3", "Crew"]);
});
