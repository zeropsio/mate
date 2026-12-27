/**
 * Where every pointer's plate stands on the stage, so none lies on another, whoever's it is (a
 * Mate's hand, its helpers', another Mate's, a person's) and on whatever page: a plate keeps to its
 * page and the stage (turned to the pointer's left, or above it, where it would leave them) and
 * steps a lane down where another's lies. The pointer's tip never moves for it. A plate keeps the
 * place it has while that place is free, and goes back to a better one only once it is clearly
 * free, so a plate never flutters as a hand walks past another.
 *
 * Pure: plates in the order they keep their places (who stood longest first; one pushed off its
 * page gives way to those over theirs), in the stage's
 * pixels; out, by plate id, its side, whether it stands above, its lane and its box.
 */
import type { Box, Point } from "@t3tools/shared/design/model";

export interface PlateIn {
  readonly id: string;
  /** The pointer's tip on the stage, where it rests or is going. */
  readonly tip: Point;
  /** The plate's size, in the stage's pixels. */
  readonly size: { readonly width: number; readonly height: number };
  /** The page it stands on, on the stage: its plate stays over it; null for one on no page. */
  readonly page: Box | null;
  /**
   * It keeps off what its hand draws, which lies under the tip and to its right: above the tip and
   * to its left first. A hand's plate far out, where what is drawn is small.
   */
  readonly offWork?: boolean;
}

export interface PlateSpot {
  /** Which side of the tip it stands on: its edge toward the tip stays put as its words change. */
  readonly side: "right" | "left";
  /** Above the tip instead of below it. */
  readonly above: boolean;
  /** How many plates' heights it stands off its first place, away from the tip. */
  readonly lane: number;
  /** Off where its side and `above` put it, in the stage's pixels: its lane, or the ground beside a narrow page. */
  readonly shift: Point;
  /** Where it lies on the stage. */
  readonly box: Box;
  /**
   * Out of sight: its plate or its arrow is not whole on the stage, or lies under a bar over it.
   * Such a pointer is not drawn and takes no keys until it is in sight again.
   */
  readonly away: boolean;
}

/** Where a plate stands from its pointer's tip (`Pointer`'s chip): right of it, and below. */
const RIGHT_X = 14;
const BELOW_Y = 20;
/** Turned left, its right edge this far left of the tip; above, its foot this far over it. */
const LEFT_X = 6;
const ABOVE_Y = 4;
/** One lane: a plate's height and its gap. */
export const LANE_PX = 28;
/** The most lanes a plate steps before it lies on another anyway. */
const LANES = 6;
/** How far apart two plates stand at least: a lane's step clears a plate as tall as a 2xs press. */
const GAP_PX = 2;
/** How far apart a better place must be from every other plate before a plate goes back to it. */
const FREE_PX = 24;
/** The pointer's arrow from its tip, as `Pointer` draws it. */
const ARROW = { width: 16, height: 18 } as const;
/** How far from a narrow page a plate stands, on free ground beside it or under it. */
const OFF_PAGE_PX = 8;

const overlaps = (a: Box, b: Box, margin: number) =>
  a.x < b.x + b.width + margin &&
  b.x < a.x + a.width + margin &&
  a.y < b.y + b.height + margin &&
  b.y < a.y + a.height + margin;

const within = (box: Box, bound: Box) =>
  box.x >= bound.x &&
  box.y >= bound.y &&
  box.x + box.width <= bound.x + bound.width &&
  box.y + box.height <= bound.y + bound.height;

const clip = (a: Box, b: Box): Box => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y),
  };
};

const sameBox = (a: Box, b: Box) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

interface Candidate extends Omit<PlateSpot, "away"> {
  /** 0 over its own page and on the stage, 1 on the stage, 2 off it. */
  readonly tier: number;
  /** Its order among the plate's places when nothing else stood near. */
  readonly rank: number;
}

/** Where plates stand: the stage, the pages on it, and the bars that lie over it. */
interface Ground {
  readonly stage: Box;
  readonly pages: ReadonlyArray<Box>;
  readonly bars?: ReadonlyArray<Box>;
}

/** Whole on the stage and under no bar: what is seen of it is all of it. */
const inSight = (box: Box, ground: Ground) =>
  within(box, ground.stage) && (ground.bars ?? []).every((bar) => !overlaps(box, bar, 0));

/** Every place a plate may take, best first. */
function candidates(plate: PlateIn, ground: Ground): ReadonlyArray<Candidate> {
  const { tip, size, page } = plate;
  const out: Array<Omit<Candidate, "rank">> = [];
  // A page narrower than its plate (a phone far out): the plate stands outside it on free
  // ground, right of the page where no other page is, else under it, its lanes down from there.
  if (page !== null && page.width < size.width + RIGHT_X * 2) {
    const free = (box: Box) =>
      within(box, ground.stage) &&
      ground.pages.every((other) => sameBox(other, page) || !overlaps(box, other, 0));
    const anchor = { x: tip.x + RIGHT_X, y: tip.y + BELOW_Y };
    const starts = [
      { x: page.x + page.width + OFF_PAGE_PX, y: anchor.y },
      { x: page.x, y: page.y + page.height + OFF_PAGE_PX },
    ];
    for (const start of starts) {
      for (let lane = 0; lane <= LANES; lane += 1) {
        const box = { ...start, y: start.y + lane * LANE_PX, ...size };
        const tier = !inSight(box, ground) ? 2 : free(box) ? 0 : 1;
        const shift = { x: box.x - anchor.x, y: box.y - anchor.y };
        out.push({ side: "right", above: false, lane, shift, box, tier });
      }
    }
  } else {
    const bound = clip(plate.page ?? ground.stage, ground.stage);
    const aboves = plate.offWork === true ? [true, false] : [false, true];
    const sides =
      plate.offWork === true ? (["left", "right"] as const) : (["right", "left"] as const);
    for (const above of aboves) {
      for (let lane = 0; lane <= LANES; lane += 1) {
        for (const side of sides) {
          const step = (above ? -1 : 1) * lane * LANE_PX;
          const box = {
            x: side === "right" ? tip.x + RIGHT_X : tip.x - LEFT_X - size.width,
            y: (above ? tip.y - ABOVE_Y - size.height : tip.y + BELOW_Y) + step,
            ...size,
          };
          const tier = !inSight(box, ground) ? 2 : within(box, bound) ? 0 : 1;
          out.push({ side, above, lane, shift: { x: 0, y: step }, box, tier });
        }
      }
    }
  }
  // Over its page first, then on the stage; in each, below before above, the nearer lane first,
  // the right before the left (off its hand's work: above before below, the left first).
  return out
    .map((one, rank) => ({ ...one, rank }))
    .toSorted((a, b) => a.tier - b.tier || a.rank - b.rank);
}

/** A plate's place without its box: what a pointer needs to stand its plate, and what it keeps. */
export type PlatePlace = Omit<PlateSpot, "box">;

const samePlace = (a: Omit<PlatePlace, "away">, b: Omit<PlatePlace, "away">) =>
  a.side === b.side && a.above === b.above && a.lane === b.lane;

export function placePlates(
  plates: ReadonlyArray<PlateIn>,
  ground: Ground,
  /** Where each plate stood when last placed: it keeps that place while it is free. */
  was: ReadonlyMap<string, PlatePlace>,
): ReadonlyMap<string, PlateSpot> {
  const placed: Array<PlateSpot> = [];
  const out = new Map<string, PlateSpot>();
  // A plate that has room over its own page goes before one pushed off its page by the stage's
  // edge: the pushed one gives way, never one standing where it belongs.
  const ways = plates
    .map((plate) => ({ plate, all: candidates(plate, ground) }))
    .toSorted((a, b) => a.all[0]!.tier - b.all[0]!.tier);
  for (const { plate, all } of ways) {
    const clear = (box: Box, margin: number) =>
      placed.every((one) => !overlaps(box, one.box, margin));
    const first = all.find((one) => clear(one.box, GAP_PX)) ?? all[0]!;
    const before = was.get(plate.id);
    const kept = before === undefined ? -1 : all.findIndex((one) => samePlace(one, before));
    const keeps = kept >= 0 && clear(all[kept]!.box, GAP_PX) && all[kept]!.tier <= first.tier;
    // A better place than the one it keeps is taken only where it is clearly free.
    const better = keeps ? all.slice(0, kept).find((one) => clear(one.box, FREE_PX)) : undefined;
    const chosen = better ?? (keeps ? all[kept]! : first);
    const spot: PlateSpot = {
      side: chosen.side,
      above: chosen.above,
      lane: chosen.lane,
      shift: chosen.shift,
      box: chosen.box,
      away:
        !inSight(chosen.box, ground) ||
        !inSight({ x: plate.tip.x, y: plate.tip.y, ...ARROW }, ground),
    };
    placed.push(spot);
    out.set(plate.id, spot);
  }
  return out;
}

/**
 * The size a plate is placed by while parts of it ease to a new width (`now` the width a part has,
 * `to` the one it eases to): growing, the size it grows to, from the easing's start, so it never
 * lies on a neighbour while it grows; only narrowing, null: it keeps the place of its old, wider
 * size until the easing ends.
 */
export function plateSizeNow(
  size: { readonly width: number; readonly height: number },
  easings: ReadonlyArray<{ readonly now: number; readonly to: number }>,
): { readonly width: number; readonly height: number } | null {
  if (easings.length === 0) return size;
  const growth = easings.reduce((sum, one) => sum + Math.max(0, one.to - one.now), 0);
  if (growth > 0) return { width: size.width + growth, height: size.height };
  return null;
}
