import { CrewDigest } from "@t3tools/shared/mateLink";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { crewRowFacts } from "./crew/SidebarCrewMinis.logic";

const crewmate = (handle: string, lead: boolean, threadKind: "input" | "working" | null) => ({
  handle,
  displayName: handle,
  tint: "slate",
  lead,
  threadId: null,
  threadKind,
  loginKey: null,
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | const all = [...seats].sort((left, right) => Number(right.lead) - Number(left.lead)); → const all = [...seats].sort((left, right) => Number(right.state === "needs") - Number(left.state === "needs"));
it("MN125: A crew's faces in the menu stand in one order, the lead first and then the crew's, whoever works or needs the viewer; breaks: the faces reshuffle on every change of state and the person loses track of who is who", () => {
  const facts = (kinds: ReadonlyArray<"input" | "working" | null>) =>
    crewRowFacts({
      crew: Schema.decodeUnknownSync(CrewDigest)({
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
    })?.cluster.faces.map((face) => [face.key, face.state]);
  expect([facts([null, "working", "input"]), facts(["working", null, null])]).toEqual([
    [
      ["lead", "working"],
      ["builds", "idle"],
      ["reviews", "needs"],
    ],
    [
      ["lead", "idle"],
      ["builds", "working"],
      ["reviews", "idle"],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |       state: mate.state === "needs" ? "asks" : mate.state, →       state: mate.state === "needs" ? "idle" : mate.state,
it('MN493: A Mate\'s crew in the menu is one cluster of its crewmates, three faces and "+N" for the rest, its corner the needs-you dot while any of them needs the viewer, whether its face is drawn or folded into "+N"; breaks: a crew\'s sixth crewmate asks the person something and nothing in the menu shows it', () => {
  const facts = (asking: string | null) =>
    crewRowFacts({
      crew: Schema.decodeUnknownSync(CrewDigest)({
        crewmates: ["lead", "ada", "bo", "cy", "dee", "eve"].map((handle) =>
          crewmate(handle, handle === "lead", handle === asking ? "input" : null),
        ),
        attention: [],
        readyTasks: [],
        personLands: true,
      }),
      current: true,
      mine: true,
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
