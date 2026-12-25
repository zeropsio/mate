import { expect, it } from "vite-plus/test";

import { designMadeHere, type MadeHereInput } from "./designMadeHere";

const kiln = "app/design/kiln-days";
const night = "app/design/night-market";
const harbour = "app/design/harbour";
const theirs = "app/design/guestbook";
const brand = "app/design/brand";
const listed: MadeHereInput["listed"] = [
  { path: kiln },
  { path: night },
  { path: harbour },
  { path: brand, isLibrary: true },
];
const turn = (wrote: ReadonlyArray<string>, read: ReadonlyArray<string> = []) => ({
  wrote,
  named: [...new Set([...wrote, ...read])].toSorted(),
});
const base: MadeHereInput = {
  decided: new Set(),
  listed,
  turn: turn([], ["design/night-market"]),
  open: kiln,
  shown: true,
  handsOn: false,
};

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts | const stays = written.some(({ path }) => path === input.open); → const stays = input.listed.some(({ path }) => named(path) && path === input.open);
it("DP-MADEHERE: The design this conversation's turn writes in opens on the canvas at once, made new or standing, over the open one, whatever it reads beside it; the open one stays only where the turn writes in it; a design only read opens only where it is the one the turn reads and it writes nowhere yet; a stranger's never; with the panel closed or the person editing by hand it is left to the chat's row; each is decided once while the turn works in it; breaks: a Mate reads the open design and a library as an example and makes a new one, and its canvas stays on the open one the whole turn", () => {
  // Reads the open one and a library, makes a new one: the new one opens.
  expect(
    designMadeHere({
      ...base,
      open: night,
      turn: turn(["design/harbour"], ["design/night-market", "design/brand"]),
    }),
  ).toEqual({ open: harbour, decided: [harbour] });
  // Joins one that stands, reading the open one as its example: it opens once it writes there.
  const joining = { ...base, open: night };
  expect(
    designMadeHere({ ...joining, turn: turn([], ["design/night-market", "design/harbour"]) }),
  ).toEqual({ open: null, decided: [] });
  expect(
    designMadeHere({ ...joining, turn: turn(["design/harbour"], ["design/night-market"]) }),
  ).toEqual({ open: harbour, decided: [harbour] });
  // Asked about one design: it opens as the turn reads it, and gives way once it writes in another.
  expect(designMadeHere(base)).toEqual({ open: night, decided: [night] });
  expect(
    designMadeHere({
      ...base,
      open: night,
      decided: new Set([night]),
      turn: turn(["design/harbour"], ["design/night-market"]),
    }),
  ).toEqual({ open: harbour, decided: [night, harbour] });
  // Writes in the open one and reads its library: it stays.
  expect(
    designMadeHere({
      ...base,
      open: night,
      turn: turn(["design/night-market"], ["design/brand"]),
    }),
  ).toEqual({ open: null, decided: [] });
  // Somebody else's design: not this turn's, never opened, never decided.
  expect(designMadeHere({ ...base, turn: turn([]), listed: [{ path: theirs }] })).toEqual({
    open: null,
    decided: [],
  });
  // Held back: decided, so it does not open a moment later.
  const writes = { ...base, turn: turn(["design/night-market"]) };
  expect(designMadeHere({ ...writes, handsOn: true })).toEqual({ open: null, decided: [night] });
  expect(designMadeHere({ ...writes, shown: false })).toEqual({ open: null, decided: [night] });
  // Decided while the turn works in it: the person who went back to Kiln days stays there; once
  // the turn ended, the next turn's ask opens it again.
  expect(designMadeHere({ ...writes, decided: new Set([night]) })).toEqual({
    open: null,
    decided: [night],
  });
  expect(designMadeHere({ ...writes, turn: turn([]), decided: new Set([night]) })).toEqual({
    open: null,
    decided: [],
  });
});
