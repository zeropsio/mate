import { CrewDigest } from "@t3tools/shared/mateLink";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { crewRowFacts } from "./crew/SidebarCrewMinis.logic";

const decodeDigest = Schema.decodeUnknownSync(CrewDigest);

const crewmate = (handle: string, lead: boolean, threadKind: "input" | "working" | null) => ({
  handle,
  displayName: handle,
  tint: "slate",
  lead,
  threadId: null,
  threadKind,
  loginKey: null,
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | const lineUp = [...seats].sort((left, right) => Number(right.lead) - Number(left.lead)); → const lineUp = [...seats].sort((left, right) => Number(right.state === "needs") - Number(left.state === "needs"));
it("MN125: While nobody of its crews works, a crew's faces in the menu stand in one order, the lead first and then the crew's, whoever needs the viewer; breaks: the faces reshuffle on every question and the person loses track of who is who", () => {
  const facts = (kinds: ReadonlyArray<"input" | null>) =>
    crewRowFacts({
      crew: decodeDigest({
        crewmates: [
          crewmate("builds", false, kinds[0] ?? null),
          crewmate("lead", true, kinds[1] ?? null),
          crewmate("reviews", false, kinds[2] ?? null),
        ],
        attention: [],
        readyTasks: [],
        personLands: true,
      }),
      current: true,
      mine: true,
      mateName: "Opal",
    })?.cluster.faces.map((face) => [face.key, face.state]);
  expect([facts([null, null, "input"]), facts(["input", null, null])]).toEqual([
    [
      ["lead", "idle"],
      ["builds", "idle"],
      ["reviews", "needs"],
    ],
    [
      ["lead", "idle"],
      ["builds", "needs"],
      ["reviews", "idle"],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | ? (overview.crews ?? []).flatMap(({ pulse }) => (pulse.kind === "works" ? pulse.who : [])) → ? (overview.crews ?? []).slice(0, 1).flatMap(({ pulse }) => (pulse.kind === "works" ? pulse.who : []))
it("MN-PULSE: A crewmate at work in any of its Mate's crews, as that crew's pulse says it, works on the Mate's menu mark and in its words, leads the mark with the others receding, and gives the row the crew's clock, while HQ's answer of it is current; breaks: a Mate whose second crew builds reads in the menu as if nobody worked", () => {
  const facts = (current: boolean) =>
    crewRowFacts({
      crew: decodeDigest({
        crewmates: [crewmate("lena", true, null), crewmate("bram", false, null)],
        attention: [],
        readyTasks: [],
        personLands: true,
        others: [
          { handle: "ines", displayName: "ines", tint: "slate", lead: true },
          { handle: "theo", displayName: "theo", tint: "slate", lead: false },
        ],
        crews: [
          {
            crew: "main",
            name: "Checkout",
            pulse: { kind: "waits", since: "2026-12-21T09:00:00.000Z", who: [], on: "crew" },
          },
          {
            crew: "search",
            name: "Search",
            pulse: { kind: "works", since: "2026-12-21T10:00:00.000Z", who: ["theo"] },
          },
        ],
      }),
      current,
      mine: true,
      mateName: "Opal",
    });
  const live = facts(true);
  const asleep = facts(false);
  expect([
    live?.cluster.faces.map((face) => [face.key, face.state, face.quiet]),
    live?.words.includes("theo working"),
    live?.works,
    asleep?.cluster.faces.map((face) => face.key),
    asleep?.works,
  ]).toEqual([
    [
      ["theo", "working", false],
      ["lena", "idle", true],
      ["bram", "idle", true],
    ],
    true,
    "2026-12-21T10:00:00.000Z",
    ["lena", "bram", "ines"],
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | state: pulsed(mate.id, mate.state === "needs" ? "asks" : mate.state), → state: pulsed(mate.id, mate.state === "needs" ? "idle" : mate.state),
it('MN493: A Mate\'s crew in the menu is one cluster of its crewmates, three faces and "+N" for the rest, its corner the needs-you dot while any of them needs the viewer, whether its face is drawn or folded into "+N"; breaks: a crew\'s sixth crewmate asks the person something and nothing in the menu shows it', () => {
  const facts = (asking: string | null) =>
    crewRowFacts({
      crew: decodeDigest({
        crewmates: ["lead", "ada", "bo", "cy", "dee", "eve"].map((handle) =>
          crewmate(handle, handle === "lead", handle === asking ? "input" : null),
        ),
        attention: [],
        readyTasks: [],
        personLands: true,
      }),
      current: true,
      mine: true,
      mateName: "Opal",
    })?.cluster;
  expect(
    [facts("eve"), facts("ada"), facts(null)].map((row) => [
      row?.faces.map((face) => face.key),
      row?.more,
      row?.corner,
    ]),
  ).toEqual([
    [["lead", "ada", "bo"], 3, "asks"],
    [["lead", "ada", "bo"], 3, "asks"],
    [["lead", "ada", "bo"], 3, null],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | seats: others.map( → seats: others.slice(0, 0).map(
it('MN-CREWS: A Mate\'s crews in the menu are the app bar\'s one mark: the crew its Mate sends first, then the crewmates of its other crews, three faces and "+N" for the rest, and its words name every crewmate of every crew; breaks: the menu row of a Mate with several crews draws one crew with no "+N" and its name lists only that crew', () => {
  const facts = crewRowFacts({
    crew: decodeDigest({
      crewmates: [crewmate("lena", true, "input"), crewmate("bram", false, null)],
      attention: [],
      readyTasks: [],
      personLands: true,
      others: ["ines", "theo", "mira", "pax"].map((handle) => ({
        handle,
        displayName: handle,
        tint: "slate",
        lead: handle === "ines",
      })),
    }),
    current: true,
    mine: true,
    mateName: "Opal",
  });
  expect([
    facts?.cluster.faces.map((face) => face.key),
    facts?.cluster.more,
    ["lena", "bram", "ines", "theo", "mira", "pax"].every((name) => facts?.words.includes(name)),
  ]).toEqual([["lena", "bram", "ines"], 3, true]);
});
