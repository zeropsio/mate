import { expect, it } from "vite-plus/test";

import { designMadeHere, type MadeHereInput } from "./designMadeHere";

const kiln = "app/design/kiln-days";
const night = "app/design/night-market";
const theirs = "app/design/guestbook";
const base: MadeHereInput = {
  first: new Set([kiln]),
  decided: new Set(),
  listed: [kiln, night],
  turn: ["design/night-market"],
  shown: true,
  handsOn: false,
};

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts | input.turn.some((folder) => path === folder || path.endsWith(`/${folder}`)), → true,
it("DP-MADEHERE: A new design this conversation's own turn makes opens on the canvas at once, over the one open; a stranger's, another conversation's or a crewmate's never; with the panel closed or the person editing by hand on the open one it is left to the chat's row, decided once; breaks: Night market drawn in the chat while the canvas stays on Kiln days", () => {
  expect(designMadeHere(base)).toEqual({ open: night, decided: [night] });
  // Somebody else's new design: not this turn's, never opened, never decided.
  expect(designMadeHere({ ...base, listed: [kiln, theirs] })).toEqual({ open: null, decided: [] });
  // Held back: decided, so it does not open a moment later.
  expect(designMadeHere({ ...base, handsOn: true })).toEqual({ open: null, decided: [night] });
  expect(designMadeHere({ ...base, shown: false })).toEqual({ open: null, decided: [night] });
  expect(designMadeHere({ ...base, decided: new Set([night]) })).toEqual({
    open: null,
    decided: [],
  });
  // Listed when the panel first read the designs: not new.
  expect(designMadeHere({ ...base, first: new Set([kiln, night]) })).toEqual({
    open: null,
    decided: [],
  });
});
