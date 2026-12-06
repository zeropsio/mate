import { expect, it } from "vite-plus/test";

import {
  crewSeatCandidates,
  crewTabFold,
  crewToUse,
  newCrewId,
  type CrewChoice,
  type CrewInTab,
} from "./crews.ts";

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
