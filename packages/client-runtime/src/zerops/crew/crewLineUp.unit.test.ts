import { expect, it } from "vite-plus/test";

import { crewReviewer } from "./crewLanding.ts";
import { crewLights, crewLineUp, mateCrews, type CrewLineUpSeat } from "./crewLineUp.ts";

const seat = (
  handle: string,
  kind: CrewLineUpSeat["kind"],
  state: CrewLineUpSeat["state"] = "idle",
): CrewLineUpSeat => ({ handle, name: handle, tint: "coral", kind, state });

/** Who stands under each caption, by handle; the reader as "you", a ghost seat as "+". */
const drawn = (lineUp: ReturnType<typeof crewLineUp>) =>
  lineUp.groups.map((group) => [
    group.caption,
    ...group.faces.map((face) => face.handle),
    ...(group.you === null ? [] : ["you"]),
    ...(group.ghost === null ? [] : ["+"]),
  ]);

const YOU = { name: "Dana" };

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |     const ghost = empty || (input.editing && kind !== "lead") ? CREW_WORDS.addSeat[kind] : null; →     const ghost = empty || input.editing ? CREW_WORDS.addSeat[kind] : null;
it("CA59: A crew's line-up stands each crewmate under its seat's caption in the order the work flows, the reader in Reviews only while nobody sits there, and a ghost seat wherever a seat is missing: being edited, Builds and Reviews always end in one and Leads only while nobody leads; more than six faces at 44 draw at 36; breaks: the reader stands beside a reviewer, an edited crew offers a second lead, or a crew of seven overflows its card at 44", () => {
  const crew = [seat("theo", "writer"), seat("ines", "lead"), seat("pax", "writer")];
  expect([
    drawn(crewLineUp({ seats: crew, you: YOU, editing: false, size: 44 })),
    drawn(
      crewLineUp({ seats: [...crew, seat("mira", "reader")], you: YOU, editing: true, size: 44 }),
    ),
    drawn(crewLineUp({ seats: [seat("theo", "writer")], you: null, editing: false, size: 32 })),
    crewLineUp({
      seats: [...crew, seat("a", "writer"), seat("b", "writer")],
      you: YOU,
      editing: false,
      size: 44,
    }).size,
    crewLineUp({
      seats: [...crew, seat("a", "writer"), seat("b", "writer"), seat("c", "writer")],
      you: YOU,
      editing: false,
      size: 44,
    }).size,
  ]).toEqual([
    [
      ["Leads", "ines"],
      ["Builds", "theo", "pax"],
      ["Reviews", "you"],
    ],
    [
      ["Leads", "ines"],
      ["Builds", "theo", "pax", "+"],
      ["Reviews", "mira", "+"],
    ],
    [
      ["Leads", "+"],
      ["Builds", "theo"],
      ["Reviews", "+"],
    ],
    44,
    36,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |     faces: crewmates.slice(0, room).map((crewmate) => ({ →     faces: [...crewmates].sort((a, b) => Number(b.state === "working") - Number(a.state === "working")).slice(0, room).map((crewmate) => ({
it("CA-LIGHTS: A crew's lights keep every crewmate in its own place whoever works or asks; while its run is on or anyone works the ones at rest recede, and with nobody at work and no run none do; past the room the rest are counted, an ask among them marked; breaks: the faces in the top bar and the menu change places each time a crewmate stops, or the one who asks hides in +N with nothing to show it", () => {
  const crew = (states: ReadonlyArray<CrewLineUpSeat["state"]>) =>
    states.map((state, index) => ({ handle: `m${String(index)}`, tint: "sky" as const, state }));
  const lights = (states: ReadonlyArray<CrewLineUpSeat["state"]>, on = false, room = 8) => {
    const { faces, more, moreAsks } = crewLights(crew(states), { on, room });
    return [faces.map((face) => [face.key, face.state, face.quiet]), more, moreAsks];
  };
  expect({
    works: lights(["idle", "working", "asks"]),
    pausedRun: lights(["idle", "idle"], true),
    atRest: lights(["idle", "idle"]),
    noRoom: lights(["idle", "idle", "asks"], false, 2),
  }).toEqual({
    works: [
      [
        ["m0", "idle", true],
        ["m1", "working", false],
        ["m2", "needs", false],
      ],
      0,
      false,
    ],
    pausedRun: [
      [
        ["m0", "idle", true],
        ["m1", "idle", true],
      ],
      0,
      false,
    ],
    atRest: [
      [
        ["m0", "idle", false],
        ["m1", "idle", false],
      ],
      0,
      false,
    ],
    noRoom: [
      [
        ["m0", "idle", false],
        ["m1", "idle", false],
      ],
      1,
      true,
    ],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |   const crowded = input.editing ? seats > SEATS_AT_44 : faces > ROOM_AT_44; →   const crowded = faces > ROOM_AT_44;
it("CA68: Being edited, a line-up at 44 draws at 36 where its faces, the reader and its ghost seats come to more than seven, and stays at 44 at seven; shown, the same crew keeps 44; breaks: a crew of six being edited wraps its Builds group and leaves a ghost seat alone on a second line", () => {
  const four = ["rui", "kit", "edda", "moss"].map((handle) => seat(handle, "writer"));
  const six = [seat("nell", "lead"), ...four, seat("vale", "reader")];
  const five = [seat("nell", "lead"), ...four.slice(1), seat("vale", "reader")];
  expect([
    crewLineUp({ seats: six, you: YOU, editing: true, size: 44 }).size,
    crewLineUp({ seats: five, you: YOU, editing: true, size: 44 }).size,
    crewLineUp({ seats: six, you: YOU, editing: false, size: 44 }).size,
    crewLineUp({ seats: six, you: YOU, editing: true, size: 32 }).size,
  ]).toEqual([36, 44, 44, 32]);
});

// witness: packages/client-runtime/src/zerops/crew/crewLanding.ts |   (landing ?? crewDefaultLanding(seats.some((seat) => seat.kind === "lead"))) !== "person" →   landing === "lead"
it("CA-REVIEWER: The Mate's person sits in Reviews only where each finished piece waits for them: in a crew without a lead, or in a run they chose to add the pieces of themselves; where the lead lets the pieces in, nobody sits there and no seat is missing; breaks: a crew whose lead reviews shows the person as its reviewer, who then waits to be asked", () => {
  const led = [seat("otto", "lead"), seat("theo", "writer")];
  const alone = [seat("theo", "writer")];
  const shown = (seats: ReadonlyArray<CrewLineUpSeat>, landing?: "person" | "lead") =>
    drawn(crewLineUp({ seats, you: YOU, landing: landing ?? null, editing: false, size: 44 }))[2];
  expect({
    proposed: shown(led),
    leadLands: shown(led, "lead"),
    personLands: shown(led, "person"),
    noLead: shown(alone),
    reader: crewReviewer(YOU, [...alone, seat("vera", "reader")]),
  }).toEqual({
    proposed: ["Reviews"],
    leadLands: ["Reviews"],
    personLands: ["Reviews", "you"],
    noLead: ["Reviews", "you"],
    reader: null,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |         : person.colleague === true →         : person.colleague === false
it("CA69: While no crewmate reviews, the Reviews seat is the Mate's own person: the reader in their own Mate, said as You, and in a Mate the reader only reads along in, its owner by name; breaks: a colleague's crew says You review it, to a reader who cannot", () => {
  const reviews = (you: { name: string; colleague?: boolean }) =>
    crewLineUp({ seats: [seat("ines", "lead")], you, editing: false, size: 44 }).groups[2].you
      ?.label;
  expect({
    own: reviews({ name: "Dana" }) === reviews({ name: "Someone else" }),
    colleague: reviews({ name: "Nell", colleague: true }),
  }).toEqual({ own: true, colleague: "Nell" });
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts | const atWork = crews.findIndex((crew) => crew.atWork); → const atWork = -1;
it("CA-CREWS: A Mate's crews together stand the crew at work first, then the others in the order they were made, each crew in seat order and each crewmate once, wearing its most pressing state wherever it sits; breaks: the bar says every crewmate twice, or says at rest the one who works in another crew", () => {
  const fix = {
    atWork: false,
    seats: [seat("mira", "reader"), seat("theo", "writer"), seat("nell", "lead")],
  };
  const feature = {
    atWork: true,
    seats: [seat("pax", "writer", "asks"), seat("nell", "lead", "working")],
  };
  const said = (crews: Parameters<typeof mateCrews>[0]) =>
    mateCrews(crews).map((mate) => [mate.handle, mate.state]);
  expect([said([fix, feature]), said([fix, { ...feature, atWork: false }])]).toEqual([
    [
      ["nell", "working"],
      ["pax", "asks"],
      ["theo", "idle"],
      ["mira", "idle"],
    ],
    [
      ["nell", "working"],
      ["theo", "idle"],
      ["mira", "idle"],
      ["pax", "asks"],
    ],
  ]);
});
