/**
 * Another Mate's hands on this canvas, from what reaches it of that Mate: its writes here, each
 * named by its Mate (`DesignText.who`), and whether it works, as HQ relays its rows. Its own Mate
 * is the one owner of who of it draws where; nothing of it is said again by any canvas. A hand
 * stands on each page the Mate wrote while it works, named by the page, in the Mate's face and a
 * colour of its own, and walks each write there; all its hands go once it works no more. Pure.
 */
import { MATE_TINT_IDS } from "@t3tools/shared/brand";
import { readMateFace } from "@t3tools/shared/mateFaces";

import type { DesignHand, DesignSource } from "../source";

/** Another Mate of the organization at work now, as HQ says: its writes here are its hands. */
type AtWork = NonNullable<DesignSource["matesAtWork"]>;

/** A page another Mate wrote here while it worked, as this canvas heard it. */
export interface TheirWrite {
  /** The Mate, by its project. */
  readonly mate: string;
  readonly screen: string;
}

/** The hand of a Mate's on a page: one id for it while it works. */
export const theirHandId = (mate: string, screen: string) => `mate:${mate}\u0000${screen}`;

/**
 * The pages other Mates wrote here while they work, in the order first written: `was` with
 * `heard` (a write named by its Mate) taken in where that Mate works and is not this canvas's own
 * (`own`), and without what a Mate that works no more wrote, or a page that stands no more.
 */
export function theirWrites(input: {
  readonly was: ReadonlyArray<TheirWrite>;
  readonly heard: ReadonlyArray<TheirWrite>;
  readonly atWork: AtWork;
  readonly own: string | null;
  readonly onCanvas: (screen: string) => boolean;
}): ReadonlyArray<TheirWrite> {
  const works = (mate: string) => mate !== input.own && input.atWork.some((one) => one.id === mate);
  const kept = input.was.filter((one) => works(one.mate) && input.onCanvas(one.screen));
  for (const one of input.heard)
    if (
      works(one.mate) &&
      input.onCanvas(one.screen) &&
      !kept.some((each) => each.mate === one.mate && each.screen === one.screen)
    )
      kept.push(one);
  return kept.length === input.was.length && kept.every((one, at) => one === input.was[at])
    ? input.was
    : kept;
}

/**
 * The hands those writes are: one per page, named by it (`nameOf`), its Mate's face on its plate.
 * Each keeps the colour it came with (`was`); a new one takes the first the palette has free, from
 * its far end (this Mate's own subagents take theirs from its start), never its Mate's own.
 */
export function theirHands(input: {
  readonly writes: ReadonlyArray<TheirWrite>;
  readonly atWork: AtWork;
  readonly nameOf: (screen: string) => string;
  /** Their hands as they stood: a hand keeps its colour. */
  readonly was: ReadonlyArray<DesignHand>;
  /** The colours this Mate's own hands wear. */
  readonly worn: ReadonlyArray<string>;
}): ReadonlyArray<DesignHand> {
  const taken = new Set(input.worn.map((face) => readMateFace(face)?.tint));
  const hands: Array<DesignHand> = [];
  for (const { mate, screen } of input.writes) {
    const of = input.atWork.find((one) => one.id === mate);
    if (of === undefined) continue;
    const id = theirHandId(mate, screen);
    const own = readMateFace(of.face)?.tint;
    const kept = input.was.find((hand) => hand.id === id)?.face;
    const free = MATE_TINT_IDS.toReversed().filter((tint) => tint !== own);
    const face =
      kept ??
      free.find((tint) => !taken.has(tint)) ??
      free[hands.length % free.length] ??
      MATE_TINT_IDS[0];
    taken.add(readMateFace(face)?.tint);
    hands.push({
      id,
      name: input.nameOf(screen),
      face,
      screen,
      looking: false,
      words: null,
      by: "subagent",
      of: of.name,
      ofFace: of.face,
      copy: false,
      writing: false,
      waiting: false,
      conversation: id,
      alone: null,
      mate,
    });
  }
  return hands;
}
