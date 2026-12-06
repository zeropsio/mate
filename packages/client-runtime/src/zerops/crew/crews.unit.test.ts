import { expect, it } from "vite-plus/test";

import {
  crewHoldOf,
  crewSeatCandidates,
  crewTabFold,
  crewToUse,
  newCrewId,
  type CrewChoice,
  type CrewInTab,
} from "./crews.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

// witness: packages/client-runtime/src/zerops/crew/crews.ts | if (!taken.includes(id)) return id; → return id;
it("CA+12: A new crew is written under the first crew<n> from 2 that no crew of the Mate holds; breaks: a new crew overwrites an existing crew's home", () => {
  expect([newCrewId(["main"]), newCrewId(["main", "crew2", "crew4"]), newCrewId([])]).toEqual([
    "crew2",
    "crew3",
    "crew2",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewmates.filter((crewmate) => !seated.includes(crewmate.handle)); → return crewmates;
it("CA+13: A crew's + seat offers the Mate's crewmates not seated in this crew yet, in the Mate's order; breaks: a crewmate is offered twice to one crew", () => {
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
it("CA+14: The Mate's card offers the first free crew with a lead for a task, else the first busy one, whose task then waits; a crew with no lead or a task already up next is never offered; breaks: the card offers a busy crew while a free one stands", () => {
  expect([
    crewToUse([crew("feature", { atWork: true }), crew("fix")]),
    crewToUse([crew("feature", { atWork: true }), crew("fix", { hasLead: false })]),
    crewToUse([crew("feature", { atWork: true, upNext: true }), crew("fix", { upNext: true })]),
  ]).toEqual(["fix", "feature", null]);
});

const free = (id: string, fields: Partial<CrewInTab> = {}): CrewInTab => ({
  id,
  created: true,
  ready: true,
  atWork: false,
  upNext: false,
  ...fields,
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | crew.id !== viewed && crew.created && crew.ready && !crew.atWork && !crew.upNext; → crew.id !== viewed && crew.created && crew.ready && !crew.upNext;
it("CA+20: The Crew tab stands in full the crew in view, the newest unless the person opened another, and every crew not yet free (being made, its copies not standing, at work or with a task up next); every other crew folds to one row, each in the order made; breaks: a crew at work or being set up hides in a folded row, or the crew the person opened stays folded", () => {
  expect([
    crewTabFold([free("feature"), free("fix"), free("parts")], null),
    crewTabFold([free("feature"), free("fix"), free("parts")], "fix"),
    crewTabFold([free("feature"), free("fix"), free("parts")], "gone"),
    crewTabFold([free("feature", { atWork: true }), free("fix")], null),
    crewTabFold(
      [
        free("feature", { upNext: true }),
        free("fix", { ready: false }),
        free("draft", { created: false, ready: false }),
        free("parts"),
      ],
      "draft",
    ),
    crewTabFold([free("main")], null),
  ]).toEqual([
    { full: ["parts"], folded: ["feature", "fix"] },
    { full: ["fix"], folded: ["feature", "parts"] },
    { full: ["parts"], folded: ["feature", "fix"] },
    { full: ["feature", "fix"], folded: [] },
    { full: ["feature", "fix", "draft"], folded: ["parts"] },
    { full: ["main"], folded: [] },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewRunActive(run) && run.from?.task === taskId ? { kind: "run", runId: run.id } : null; → return crewRunActive(run) ? { kind: "run", runId: run.id } : null;
it("CA+22: A crew holds a Board task up next while its start up next is for it, and by its run while that run is on and is for it; a run that ended, or a start or run for another task, holds nothing; breaks: undoing a refused Give stops another task's run, or Put back leaves a crew to start a task no longer on its Mate", () => {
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
