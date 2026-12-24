import { expect, it } from "vite-plus/test";

import { seatNames, type RoomSeat } from "./designRoom";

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
