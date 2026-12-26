import { expect, it } from "vite-plus/test";

import { placePlates, plateSizeNow, type PlateIn, type PlateSpot } from "./placePlates";

type Box = PlateSpot["box"];

/** A canvas as narrow as one beside a conversation and the inspector: 588 px, its foot at 420. */
const STAGE: Box = { x: 0, y: 0, width: 588, height: 420 };
/** Two pages side by side, far out: the left one cut by the stage's left edge. */
const ROOMS: Box = { x: -200, y: 189, width: 227, height: 195 };
const ROOM: Box = { x: 46, y: 189, width: 238, height: 195 };
const PLATE = { width: 156, height: 24 };

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (box: Box, bound: Box) =>
  box.x >= bound.x &&
  box.y >= bound.y &&
  box.x + box.width <= bound.x + bound.width &&
  box.y + box.height <= bound.y + bound.height;
/** Pairs of plates that lie on each other, by their ids. */
const onEachOther = (spots: ReadonlyMap<string, PlateSpot>) => {
  const all = [...spots];
  return all.flatMap(([a, one], at) =>
    all.slice(at + 1).flatMap(([b, other]) => (overlap(one.box, other.box) ? [`${a}+${b}`] : [])),
  );
};

// witness: apps/web/src/components/zerops/designs/people/placePlates.ts | a.x < b.x + b.width + margin && → a.x < b.x + margin &&
it("PPL-PLATESAPART: No two plates lie on each other, whether their hands stand on one page or on two, and a plate pushed into view by the stage's edge steps a lane clear of its neighbour's; breaks: a helper's words cut by another's plate", () => {
  // Juno's two helpers wait at their pages' right corners; the left page's plate has no room on
  // its page nor left of it, so it stands to the right, over the next page, where the other lies.
  const corners: ReadonlyArray<PlateIn> = [
    { id: "rooms", tip: { x: 27, y: 189 }, size: PLATE, page: ROOMS },
    { id: "room", tip: { x: 284, y: 189 }, size: PLATE, page: ROOM },
  ];
  const apart = placePlates(corners, { stage: STAGE, pages: [ROOMS, ROOM] }, new Map());
  // Three hands within one plate's width on one page.
  const page: Box = { x: 40, y: 20, width: 520, height: 380 };
  const three: ReadonlyArray<PlateIn> = [
    { id: "juno", tip: { x: 200, y: 120 }, size: PLATE, page },
    { id: "mira", tip: { x: 260, y: 126 }, size: PLATE, page },
    { id: "ana", tip: { x: 320, y: 118 }, size: PLATE, page },
  ];
  const crowd = placePlates(three, { stage: STAGE, pages: [page] }, new Map());
  expect({
    apart: onEachOther(apart),
    crowd: onEachOther(crowd),
    inView: [...apart.values(), ...crowd.values()].every((spot) => inside(spot.box, STAGE)),
  }).toEqual({ apart: [], crowd: [], inView: true });
});

// witness: apps/web/src/components/zerops/designs/people/placePlates.ts | const bound = clip(plate.page ?? ground.stage, ground.stage); → const bound = plate.page ?? ground.stage;
it("PPL-PLATEINVIEW: A plate whose pointer stands at the stage's foot, over a page taller than the view, stands above the pointer, whole on the stage; breaks: a plate cut by the canvas's foot", () => {
  const tall: Box = { x: 40, y: 20, width: 520, height: 2000 };
  const spots = placePlates(
    [{ id: "juno", tip: { x: 200, y: 404 }, size: PLATE, page: tall }],
    { stage: STAGE, pages: [tall] },
    new Map(),
  );
  const spot = spots.get("juno")!;
  expect({ above: spot.above, inView: inside(spot.box, STAGE) }).toEqual({
    above: true,
    inView: true,
  });
});

// witness: apps/web/src/components/zerops/designs/people/placePlates.ts | const FREE_PX = 24; → const FREE_PX = GAP_PX;
it("PPL-LANEKEPT: A hand walking past a standing one, two pixels back and forth at each step, moves its plate only where the old place would lie on the other's and back only once they are clearly apart; breaks: a plate fluttering between two lanes as a hand walks", () => {
  const wide: Box = { x: 0, y: 0, width: 1200, height: 420 };
  const page = wide;
  const standing: PlateIn = { id: "mira", tip: { x: 500, y: 150 }, size: PLATE, page };
  let was: ReadonlyMap<string, PlateSpot> = new Map();
  const seen: Array<string> = [];
  let lying = 0;
  for (let x = 20; x <= 760; x += 4) {
    for (const wiggle of [0, 2, -2, 0]) {
      const walker: PlateIn = { id: "juno", tip: { x: x + wiggle, y: 152 }, size: PLATE, page };
      was = placePlates([standing, walker], { stage: wide, pages: [page] }, was);
      if (onEachOther(was).length > 0) lying += 1;
      const spot = was.get("juno")!;
      const where = `${spot.side} ${String(spot.lane)}`;
      if (seen.at(-1) !== where) seen.push(where);
    }
  }
  // Right of its tip while far; left of it as it comes near; a lane down once it passes; back
  // to its first place once clear. The standing plate never moves.
  expect({ seen, lying, standing: was.get("mira")!.lane }).toEqual({
    seen: ["right 0", "left 0", "right 1", "right 0"],
    lying: 0,
    standing: 0,
  });
});

// witness: apps/web/src/components/zerops/designs/people/placePlates.ts | if (growth > 0) return { width: size.width + growth, height: size.height }; → if (growth > 0) return null;
it("PPL-PLATEGROWS: A plate easing wider is placed at the width it grows to from the easing's start, one easing narrower at its old width until the end; breaks: a growing plate lying on its neighbour while it eases", () => {
  const size = { width: 120, height: 26 };
  expect({
    grows: plateSizeNow(size, [{ now: 40, to: 96 }]),
    shrinks: plateSizeNow(size, [{ now: 96, to: 40 }]),
    still: plateSizeNow(size, []),
  }).toEqual({ grows: { width: 176, height: 26 }, shrinks: null, still: size });
});
