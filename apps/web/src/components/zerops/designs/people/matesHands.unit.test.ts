import { expect, it } from "vite-plus/test";
import type { ToldHand } from "@t3tools/shared/design/toldHands";

import { matesHands, type MateHandsHere } from "./matesHands";

const PATH = "app-designs/design/fernwood";
const told = (id: string, over: Partial<ToldHand> = {}): ToldHand => ({
  id,
  screen: "home.html",
  looking: false,
  writing: false,
  waiting: false,
  copy: false,
  task: null,
  helper: false,
  crewmate: null,
  ...over,
});
const juno = (hands: ReadonlyArray<ToldHand>): MateHandsHere => ({
  mate: "p-juno",
  name: "Juno",
  face: "coral:round",
  hands,
});
const pages = new Set(["home.html", "rooms.html"]);
const onCanvas = (screen: string) => pages.has(screen);

// witness: apps/web/src/components/zerops/designs/people/matesHands.ts | : handNameIn(told.task, input.path), → : told.task,
it("PPL-MATESHANDS: Another Mate's hands are those it tells, each named as its own canvas names it (a subagent by the page its task names, the Mate by its name), saying what it does, in the Mate's face or a colour of its own that it keeps, on no page this canvas lacks; one it no longer tells is gone; breaks: a subagent that ended stands on the canvas, or its plate says the page instead of what it does", () => {
  const first = matesHands({
    told: [
      juno([
        told("c1:", { waiting: true }),
        told("c1:h1", {
          helper: true,
          task: "Draw Fernwood rooms",
          screen: "rooms.html",
          step: "edit",
          writing: true,
        }),
        told("c1:h2", {
          helper: true,
          task: "Check the footer",
          screen: "gone.html",
          step: "read",
        }),
      ]),
    ],
    path: PATH,
    onCanvas,
    was: [],
    worn: ["slate"],
  });
  expect(
    first.map(({ name, screen, by, of, step, waiting, writing, mate }) => ({
      name,
      screen,
      by,
      of,
      step,
      waiting,
      writing,
      mate,
    })),
  ).toEqual([
    {
      name: "Juno",
      screen: "home.html",
      by: "mate",
      of: null,
      step: undefined,
      waiting: true,
      writing: false,
      mate: "p-juno",
    },
    {
      name: "Rooms",
      screen: "rooms.html",
      by: "subagent",
      of: "Juno",
      step: "edit",
      waiting: false,
      writing: true,
      mate: "p-juno",
    },
    {
      name: "Check the footer",
      screen: null,
      by: "subagent",
      of: "Juno",
      step: "read",
      waiting: false,
      writing: false,
      mate: "p-juno",
    },
  ]);
  expect(first[0]!.face).toBe("coral:round");
  const helperFaces = first.slice(1).map((hand) => hand.face);
  expect(new Set([...helperFaces, "slate", "coral"]).size).toBe(helperFaces.length + 2);
  // The first subagent ended: it is told no more and goes; the other keeps its colour.
  const later = matesHands({
    told: [
      juno([
        told("c1:", { waiting: true }),
        told("c1:h2", { helper: true, task: "Check the footer" }),
      ]),
    ],
    path: PATH,
    onCanvas,
    was: first,
    worn: ["slate"],
  });
  expect(later.map((hand) => hand.name)).toEqual(["Juno", "Check the footer"]);
  expect(later[1]!.face).toBe(helperFaces[1]);
});
