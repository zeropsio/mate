import { expect, it } from "vite-plus/test";

import { designMadeHere, type MadeHereInput } from "./designMadeHere";

const kiln = "app/design/kiln-days";
const night = "app/design/night-market";
const theirs = "app/design/guestbook";
const brand = "app/design/brand";
const base: MadeHereInput = {
  decided: new Set(),
  listed: [{ path: kiln }, { path: night }, { path: brand, isLibrary: true }],
  turn: ["design/night-market"],
  open: kiln,
  shown: true,
  handsOn: false,
};

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts | const stays = worked.some(({ path }) => path === input.open); → const stays = false;
it("DP-MADEHERE: A design this conversation's own turn reads or writes opens on the canvas at once, over the one open, whether it makes it new or it stood already; a stranger's, another conversation's or a crewmate's never; another one the turn only reads beside the open one it works in (its library) never takes the canvas; with the panel closed or the person editing by hand on the open one it is left to the chat's row; each is decided once while the turn works in it; breaks: a Mate asked to draw in Night market works in it for minutes while its canvas stays on Kiln days", () => {
  expect(designMadeHere(base)).toEqual({ open: night, decided: [night] });
  // Somebody else's design: not this turn's, never opened, never decided.
  expect(designMadeHere({ ...base, turn: [], listed: [{ path: kiln }, { path: theirs }] })).toEqual(
    { open: null, decided: [] },
  );
  // Held back: decided, so it does not open a moment later.
  expect(designMadeHere({ ...base, handsOn: true })).toEqual({ open: null, decided: [night] });
  expect(designMadeHere({ ...base, shown: false })).toEqual({ open: null, decided: [night] });
  // Decided while the turn works in it: the person who went back to Kiln days stays there.
  expect(designMadeHere({ ...base, decided: new Set([night]) })).toEqual({
    open: null,
    decided: [night],
  });
  // The turn ended: what it decided is let go, so the next turn's ask opens it again.
  expect(designMadeHere({ ...base, turn: [], decided: new Set([night]) })).toEqual({
    open: null,
    decided: [],
  });
  // Working in the open design, reading its library: it stays on the open one.
  expect(
    designMadeHere({ ...base, open: night, turn: ["design/brand", "design/night-market"] }),
  ).toEqual({ open: null, decided: [night, brand] });
  // Of two it works in, the one that is no library opens.
  expect(designMadeHere({ ...base, turn: ["design/brand", "design/night-market"] })).toEqual({
    open: night,
    decided: [night, brand],
  });
});
