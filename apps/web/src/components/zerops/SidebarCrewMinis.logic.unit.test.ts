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
it("MN125: A crew's faces in the menu stand in one order, the lead first and then the crew's, whoever needs the viewer; breaks: the faces reshuffle on every question and the person loses track of who is who", () => {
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
    })?.lights.faces.map((face) => [face.key, face.state]);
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
it("MN-PULSE: A crewmate at work in any of its Mate's crews, as that crew's pulse says it, works on the Mate's menu row and in its words, stands beside its crew at work or its first while the others recede, and gives the row the crew's clock, while HQ's answer of it is current; breaks: a Mate whose second crew builds reads in the menu as if nobody worked", () => {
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
    live?.lights.faces.map((face) => [face.key, face.state, face.quiet]),
    live?.words.includes("theo working"),
    live?.works,
    asleep?.lights.faces.map((face) => face.key),
    asleep?.works,
  ]).toEqual([
    [
      ["lena", "idle", true],
      ["bram", "idle", true],
      ["theo", "working", false],
    ],
    true,
    "2026-12-21T10:00:00.000Z",
    ["lena", "bram"],
    undefined,
  ]);
});

// witness: apps/web/src/components/zerops/crew/SidebarCrewMinis.logic.ts | runs.length > 1 || run?.progress === undefined → run?.progress === undefined
it("MN-FAR: A Mate's menu row says how far its crew's run is and that it is paused, by the crew whose run is on, never one up next, a run of a single piece or HQ's old answer, and gives no count where several are on at once; breaks: a paused crew reads in the menu as one at rest, a crew that has not begun shows its count, or one crew's count stands for two", () => {
  const facts = (
    crews: ReadonlyArray<readonly [string, object, { done: number; total: number }?]>,
    current = true,
  ) => {
    const read = crewRowFacts({
      crew: decodeDigest({
        crewmates: [crewmate("lena", true, null)],
        attention: [],
        readyTasks: [],
        personLands: true,
        crews: crews.map(([crew, pulse, progress]) => ({
          crew,
          name: crew,
          pulse: { since: "2026-12-21T09:00:00.000Z", who: [], ...pulse },
          ...(progress === undefined ? {} : { progress }),
        })),
      }),
      current,
      mine: true,
      mateName: "Opal",
    });
    return [read?.progress, read?.paused];
  };
  const far = { done: 8, total: 21 };
  expect({
    works: facts([["main", { kind: "works", who: ["lena"] }, far]]),
    paused: facts([["main", { kind: "waits", on: "paused" }, far]]),
    atItsLimit: facts([["main", { kind: "waits", on: "limit" }, far]]),
    upNext: facts([["main", { kind: "waits", on: "crew" }, far]]),
    several: facts([
      ["main", { kind: "works", who: ["lena"] }, far],
      ["docs", { kind: "works", who: [] }, far],
    ]),
    onePiece: facts([["main", { kind: "works", who: ["lena"] }, { done: 0, total: 1 }]]),
    old: facts([["main", { kind: "waits", on: "paused" }, far]], false),
  }).toEqual({
    works: [far, false],
    paused: [far, true],
    atItsLimit: [far, true],
    upNext: [undefined, false],
    several: [undefined, false],
    onePiece: [undefined, false],
    old: [undefined, false],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | state: pulsed(mate.id, mate.state === "needs" ? "asks" : mate.state), → state: pulsed(mate.id, mate.state === "needs" ? "idle" : mate.state),
it("MN493: A Mate's crew in the menu is its crewmates by face, six at most and \"+N\" for the rest, an ask among the rest marked on it; breaks: a crew's seventh crewmate asks the person something and nothing in the menu shows it", () => {
  const facts = (asking: string | null) =>
    crewRowFacts({
      crew: decodeDigest({
        crewmates: ["lead", "ada", "bo", "cy", "dee", "eve", "fay"].map((handle) =>
          crewmate(handle, handle === "lead", handle === asking ? "input" : null),
        ),
        attention: [],
        readyTasks: [],
        personLands: true,
      }),
      current: true,
      mine: true,
      mateName: "Opal",
    })?.lights;
  const read = (asking: string | null) => {
    const lights = facts(asking);
    return [
      lights?.faces.filter((face) => face.state === "needs").map((face) => face.key),
      lights?.faces.length,
      lights?.more,
      lights?.moreAsks,
    ];
  };
  expect([read("fay"), read("ada"), read(null)]).toEqual([
    [[], 6, 1, true],
    [["ada"], 6, 1, false],
    [[], 6, 1, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | seats: others.map( → seats: others.slice(0, 0).map(
it("MN-CREWS: A Mate with several crews stands in the menu as the crew its Mate sends first and whoever of the others works or asks, and its words name every crewmate of every crew; breaks: a question from its second crew shows nowhere on the row, or its name lists only the first crew", () => {
  const facts = crewRowFacts({
    crew: decodeDigest({
      crewmates: [crewmate("lena", true, null), crewmate("bram", false, null)],
      attention: [{ id: "docs/a1", kind: "question", handle: "theo", crew: "docs" }],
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
    facts?.lights.faces.map((face) => [face.key, face.state]),
    facts?.lights.more,
    ["lena", "bram", "ines", "theo", "mira", "pax"].every((name) => facts?.words.includes(name)),
  ]).toEqual([
    [
      ["lena", "idle"],
      ["bram", "idle"],
      ["theo", "needs"],
    ],
    0,
    true,
  ]);
});
