import { expect, it } from "vite-plus/test";

import { drawnNames, readHere, seatNames, type RoomSeat } from "./designRoom";

const seat = (personId: string, called: string, mateId: string | null): RoomSeat => ({
  id: `${personId}\u0000${mateId ?? ""}`,
  personId,
  called,
  picture: null,
  mateId,
  here: {},
});
const mates = { juno: "Juno", mira: "Mira", hearth: "Hearth" } as Record<string, string>;
const mateOf = (mateId: string) =>
  mates[mateId] === undefined ? null : { name: mates[mateId]!, tint: "sky" as const };
const named = (seats: ReadonlyArray<RoomSeat>, personId: string, mateId: string) =>
  seatNames(seats, { personId, mateId }, mateOf).map((one) => one.name);

// witness: apps/web/src/zerops/designs/designRoom.ts | (at.get(seat.personId)?.size ?? 0) > 1 && seat.mateId !== null ? mates(seat.mateId) : null; → seat.mateId !== null ? mates(seat.mateId) : null;
it("ROOM-SEATS: A seat is said by the person's name alone, and with its Mate's name only where the same person sits at two Mates of the design; one's own other seat is You with its Mate, one's own seat never shows; breaks: a third person sees two Anas they cannot tell apart, or every name carries a Mate nobody asked about", () => {
  const room = [
    seat("ana", "Ana", "juno"),
    seat("ana", "Ana", "mira"),
    seat("ben", "Ben", "hearth"),
  ];
  expect(named(room, "ben", "hearth")).toEqual(["Ana · Juno", "Ana · Mira"]);
  expect(named(room, "ana", "juno")).toEqual(["You · Mira", "Ben"]);
  expect(named([seat("ana", "Ana", "juno")], "ben", "hearth")).toEqual(["Ana"]);
});

// witness: apps/web/src/zerops/designs/designRoom.ts | const mate = elsewhere || two ? mateName(one.mate) : null; → const mate = null;
it("ROOM-DRAWN: Who drew, in every note, is named as seats are: a person alone by their name, with their Mate's where they drew through two, the reader's own other seat as You with its Mate; breaks: a note says Ana took your change when it was you at your other Mate", () => {
  const by = (id: string, name: string, mate?: string) =>
    ({ kind: "person", id, name, ...(mate === undefined ? {} : { mate }) }) as const;
  const said = (list: Parameters<typeof drawnNames>[0], viewer: string, here: string) =>
    drawnNames(
      list,
      { viewer, here },
      (one) => one.name,
      (mate) => mates[mate] ?? null,
    ).map((one) => one.name);
  expect(said([by("ana", "Ana", "juno"), by("ben", "Ben", "hearth")], "mira", "mira")).toEqual([
    "Ana",
    "Ben",
  ]);
  expect(said([by("ana", "Ana", "juno"), by("ana", "Ana", "mira")], "ben", "hearth")).toEqual([
    "Ana · Juno",
    "Ana · Mira",
  ]);
  expect(said([by("ana", "Ana", "mira")], "ana", "juno")).toEqual(["You · Mira"]);
});

// witness: apps/web/src/zerops/designs/designRoom.ts |   const v = short(value.v, TONE_MOST); →   const v = short(value.v, 4096);
it("ROOM-TONE: The theme's value another person drags is read as they said it, its variable, theme, value, time and let-go, and left out whole where a part is missing or past its bound; breaks: a peer's long value is laid on every page here, or one without a variable breaks the canvas", () => {
  expect(
    readHere({ tone: { n: "--color-sky", th: "dark", v: "#38bdf8", t: 1200, l: 1 } }).tone,
  ).toEqual({ n: "--color-sky", th: "dark", v: "#38bdf8", t: 1200, l: 1 });
  expect(readHere({ tone: { n: "--color-sky", v: "#38bdf8", t: 1200 } }).tone).toEqual({
    n: "--color-sky",
    v: "#38bdf8",
    t: 1200,
  });
  expect(readHere({ tone: { n: "--color-sky", v: "x".repeat(65), t: 1 } }).tone).toBeUndefined();
  expect(readHere({ tone: { v: "#38bdf8", t: 1 } }).tone).toBeUndefined();
});
