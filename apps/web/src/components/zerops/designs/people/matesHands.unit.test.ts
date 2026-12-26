import { expect, it } from "vite-plus/test";
import type { ToldHand } from "@t3tools/shared/design/toldHands";

import { matesHands, type MateHandsHere } from "./matesHands";

const told = (id: string, over: Partial<ToldHand> = {}): ToldHand => ({
  id,
  screen: "home.html",
  looking: false,
  writing: false,
  waiting: false,
  copy: false,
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
const titles: Record<string, string> = { "home.html": "Home", "rooms.html": "Rooms" };
const nameOf = (screen: string) => titles[screen] ?? screen;

// witness: apps/web/src/components/zerops/designs/people/matesHands.ts | name: !told.helper ? whose : screen === null ? subagentName(null) : input.nameOf(screen), → name: whose,
it("PPL-MATESHANDS: Another Mate's hands are those it tells: a subagent named by the page it draws, or as a subagent on none, the Mate by its name, each saying the call it runs, in the Mate's face or a colour of its own that it keeps; one it no longer tells is gone; breaks: a subagent that ended stands on the canvas, or two of its subagents read the same", () => {
  const first = matesHands({
    told: [
      juno([
        told("c1:", { waiting: true }),
        told("c1:h1", { helper: true, screen: "rooms.html", step: "edit", writing: true }),
        told("c1:h2", { helper: true, screen: "gone.html", step: "read" }),
      ]),
    ],
    onCanvas,
    nameOf,
    was: [],
    worn: ["slate"],
  });
  expect(
    first.map(({ name, screen, by, of, step, waiting, writing, words, mate }) => ({
      name,
      screen,
      by,
      of,
      step,
      waiting,
      writing,
      words,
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
      words: null,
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
      words: null,
      mate: "p-juno",
    },
    {
      name: "A subagent",
      screen: null,
      by: "subagent",
      of: "Juno",
      step: "read",
      waiting: false,
      writing: false,
      words: null,
      mate: "p-juno",
    },
  ]);
  expect(first[0]!.face).toBe("coral:round");
  const helperFaces = first.slice(1).map((hand) => hand.face);
  expect(new Set([...helperFaces, "slate", "coral"]).size).toBe(helperFaces.length + 2);
  // The first subagent ended: it is told no more and goes; the other keeps its colour.
  const later = matesHands({
    told: [juno([told("c1:", { waiting: true }), told("c1:h2", { helper: true, screen: null })])],
    onCanvas,
    nameOf,
    was: first,
    worn: ["slate"],
  });
  expect(later.map((hand) => hand.name)).toEqual(["Juno", "A subagent"]);
  expect(later[1]!.face).toBe(helperFaces[1]);
});
