import { expect, it } from "vite-plus/test";

import { crewCluster, crewLineUp, mateCrews, type CrewLineUpSeat } from "./crewLineUp.ts";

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

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |     more: Math.max(0, once.size - CLUSTER_ROOM), →     more: Math.max(0, crewmates.length - CLUSTER_ROOM),
it("CA60: While nobody works, a Mate's cluster draws each crewmate once wherever it sits, in the given order whatever it asks, three faces at most and the count of the rest, its corner the needs-you dot over the spinner; breaks: a crewmate sitting in two crews takes two faces or counts twice, or the cluster reorders when a crewmate starts to ask", () => {
  const crewmate = (handle: string, state: CrewLineUpSeat["state"] = "idle") => ({
    handle,
    tint: "sky" as const,
    state,
  });
  const cluster = crewCluster([
    crewmate("ines"),
    crewmate("theo"),
    crewmate("ines", "asks"),
    crewmate("mira", "asks"),
    crewmate("pax"),
    crewmate("theo"),
  ]);
  expect([
    cluster.faces.map((face) => [face.key, face.state, face.quiet]),
    cluster.more,
    cluster.corner,
    crewCluster([crewmate("ines", "working")]).corner,
    crewCluster([crewmate("ines")], { working: false, asks: true }).corner,
    crewCluster([crewmate("ines")]).corner,
  ]).toEqual([
    [
      ["ines", "needs", false],
      ["theo", "idle", false],
      ["mira", "needs", false],
    ],
    1,
    "asks",
    "working",
    "asks",
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewLineUp.ts |   asks: 0, →   asks: 2,
it("CA-WORKFIRST: While anyone of a Mate's crews works, its cluster draws who asks the reader first, then who works, then the rest in the given order, and only the rest recede; breaks: the three faces drawn are crewmates at rest while the one at work or the one asking hides in +N", () => {
  const crewmate = (handle: string, state: CrewLineUpSeat["state"] = "idle") => ({
    handle,
    tint: "sky" as const,
    state,
  });
  const faces = (crewmates: ReadonlyArray<ReturnType<typeof crewmate>>) =>
    crewCluster(crewmates).faces.map((face) => [face.key, face.state, face.quiet]);
  expect([
    faces([crewmate("lead"), crewmate("bo"), crewmate("cy", "working"), crewmate("dee", "asks")]),
    faces([crewmate("lead"), crewmate("bo"), crewmate("cy"), crewmate("dee", "working")]),
  ]).toEqual([
    [
      ["dee", "needs", false],
      ["cy", "working", false],
      ["lead", "idle", true],
    ],
    [
      ["dee", "working", false],
      ["lead", "idle", true],
      ["bo", "idle", true],
    ],
  ]);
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
it("CA-CREWS: A Mate's crews as one mark stand the crew at work first, then the others in the order they were made, each crew in seat order and each crewmate once, wearing its most pressing state wherever it sits, and say every crewmate in that order; breaks: the pill draws the first crew's faces with the needs-you dot while another crew is the one that works and waits", () => {
  const fix = {
    atWork: false,
    seats: [seat("mira", "reader"), seat("theo", "writer"), seat("nell", "lead")],
  };
  const feature = {
    atWork: true,
    seats: [seat("pax", "writer", "asks"), seat("nell", "lead", "working")],
  };
  const marks = (crews: Parameters<typeof mateCrews>[0]) => {
    const { cluster, crewmates } = mateCrews(crews);
    return [
      cluster.faces.map((face) => face.key),
      cluster.more,
      crewmates.map((mate) => [mate.handle, mate.state]),
    ];
  };
  expect([marks([fix, feature]), marks([fix, { ...feature, atWork: false }])]).toEqual([
    [
      ["pax", "nell", "theo"],
      1,
      [
        ["nell", "working"],
        ["pax", "asks"],
        ["theo", "idle"],
        ["mira", "idle"],
      ],
    ],
    [
      ["pax", "nell", "theo"],
      1,
      [
        ["nell", "working"],
        ["theo", "idle"],
        ["mira", "idle"],
        ["pax", "asks"],
      ],
    ],
  ]);
});
