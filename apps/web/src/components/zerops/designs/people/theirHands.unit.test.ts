import { expect, it } from "vite-plus/test";

import { theirHands, theirWrites, type TheirWrite } from "./theirHands";

const JUNO = { id: "p-juno", name: "Juno", face: "coral:round" };
const MIRA = { id: "p-mira", name: "Mira", face: "sky:round" };
const OWN = "p-ben";
const pages = new Set(["home.html", "cart.html", "checkout.html"]);
const onCanvas = (screen: string) => pages.has(screen);
const titles: Record<string, string> = { "cart.html": "Cart", "checkout.html": "Checkout" };
const nameOf = (screen: string) => titles[screen] ?? screen;

// witness: apps/web/src/components/zerops/designs/people/theirHands.ts | const kept = input.was.filter((one) => works(one.mate) && input.onCanvas(one.screen)); → const kept = input.was.filter((one) => input.onCanvas(one.screen));
it("PPL-THEIRHANDS: Another Mate's hands stand on every canvas of the design, one on each page it wrote while it works, named by the page in its Mate's face and a colour of its own, never one for this canvas's own Mate; all go once that Mate works no more; breaks: the other Mate's helpers draw two pages nobody sees being drawn, or a hand stays on a page after its Mate ended", () => {
  const heard: ReadonlyArray<TheirWrite> = [
    { mate: JUNO.id, screen: "cart.html" },
    { mate: OWN, screen: "home.html" },
    { mate: JUNO.id, screen: "checkout.html" },
    { mate: JUNO.id, screen: "cart.html" },
    { mate: "p-idle", screen: "home.html" },
  ];
  const writes = theirWrites({ was: [], heard, atWork: [JUNO, MIRA], own: OWN, onCanvas });
  expect(writes).toEqual([
    { mate: JUNO.id, screen: "cart.html" },
    { mate: JUNO.id, screen: "checkout.html" },
  ]);
  const hands = theirHands({ writes, atWork: [JUNO, MIRA], nameOf, was: [], worn: ["slate"] });
  expect(
    hands.map(({ name, screen, of, ofFace, mate }) => ({ name, screen, of, ofFace, mate })),
  ).toEqual([
    { name: "Cart", screen: "cart.html", of: "Juno", ofFace: "coral:round", mate: JUNO.id },
    { name: "Checkout", screen: "checkout.html", of: "Juno", ofFace: "coral:round", mate: JUNO.id },
  ]);
  // Each its own colour: not its Mate's, not one this Mate's hands wear, not each other's.
  const faces = hands.map((hand) => hand.face);
  expect(new Set([...faces, "slate", "coral"]).size).toBe(faces.length + 2);
  // A hand keeps its colour while another comes.
  const later = theirHands({
    writes: [...writes, { mate: MIRA.id, screen: "home.html" }],
    atWork: [JUNO, MIRA],
    nameOf,
    was: hands,
    worn: ["slate", faces[0]!],
  });
  expect(later.slice(0, 2).map((hand) => hand.face)).toEqual(faces);
  // Juno ends: her hands go; a page taken away takes its hand with it.
  expect(
    theirWrites({
      was: [...writes, { mate: MIRA.id, screen: "gone.html" }],
      heard: [],
      atWork: [MIRA],
      own: OWN,
      onCanvas,
    }),
  ).toEqual([]);
});
