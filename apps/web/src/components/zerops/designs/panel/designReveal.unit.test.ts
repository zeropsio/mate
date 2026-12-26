import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import { expect, it } from "vite-plus/test";

import { askedHere, designOnItsWay, type PlaceAsked } from "./designReveal";

const theirs = { environmentId: EnvironmentId.make("env-wade"), threadId: ThreadId.make("t-wade") };
const mine = { environmentId: EnvironmentId.make("env-ana"), threadId: ThreadId.make("t-ana") };
const kiln = "designs/kiln-days";
const listing = (paths: ReadonlyArray<string>): DesignListView => ({
  state: "known",
  designs: paths.map((path) => ({ path, name: path, screens: 1, changedAt: null })),
  elsewhere: [],
  home: "designs",
  guide: "",
  pages: false,
  whole: true,
});

// witness: apps/web/src/components/zerops/designs/panel/designReveal.ts | if (asked === null || asked.to === undefined) return asked; → return asked;
it("DP-EDITHERE: Edit in my own Mate opens the colleague's design I looked at there, never the one my Mate last had open, and the colleague's canvas on the same design never takes the ask; one my Mate has not got yet says it is on its way and opens once it is listed; breaks: Edit in Opal from Kiln days lands in Guestbook", () => {
  const ask: PlaceAsked = {
    design: kiln,
    file: null,
    lines: null,
    at: 1,
    to: { conversation: mine, name: "Kiln days", from: "Ana" },
  };
  expect(askedHere(ask, mine)).toBe(ask);
  expect(askedHere(ask, theirs)).toBeNull();
  // A chip pressed in the conversation on screen is aimed nowhere: its own.
  const chip: PlaceAsked = { design: kiln, file: "home.html", lines: null, at: 2 };
  expect(askedHere(chip, theirs)).toBe(chip);

  const coming = { name: "Kiln days", from: "Ana", conversation: mine };
  expect(designOnItsWay(ask, kiln, { state: "reading" })).toEqual(coming);
  expect(designOnItsWay(ask, kiln, listing(["designs/guestbook"]))).toEqual(coming);
  expect(designOnItsWay(ask, kiln, listing(["designs/guestbook", kiln]))).toBeNull();
  expect(designOnItsWay(ask, "designs/guestbook", listing(["designs/guestbook"]))).toBeNull();
  expect(designOnItsWay(chip, kiln, listing([]))).toBeNull();
});
