/**
 * A one-line row's cap of tiles, measured on the row itself (`tilesThatStand`): as many as stand
 * with their names whole beside its `+N`, at most `most`. Decided before paint, and again as the
 * row's width, its parts or a tile's words change; a build clock's tick is no change.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { foldTiles, tilesThatStand, type FoldedPart } from "./tileRow.logic";

/** The `+N` press's width before it was ever measured here. */
const MORE_GUESS = 56;

/** What a tile needs to show its name and words whole: its width with each cut text's rest. */
const wholeWidth = (tile: HTMLElement): number => {
  let rest = 0;
  for (const cut of tile.querySelectorAll<HTMLElement>(".truncate")) {
    // A name at its own limit (`max-w-56`) is whole: that cut is the tile's own rule.
    const limit = Number.parseFloat(getComputedStyle(cut).maxWidth);
    const whole = Number.isNaN(limit) ? cut.scrollWidth : Math.min(cut.scrollWidth, limit);
    rest += Math.max(0, whole - cut.clientWidth);
  }
  return tile.getBoundingClientRect().width + rest;
};

/** The tiles of a fold in the order the row draws them: its own parts, then its Mate's main's. */
const drawnOrder = <Part extends { readonly key: string; readonly main?: true }>(
  shown: ReadonlyArray<Part>,
) => [...shown.filter((part) => part.main !== true), ...shown.filter((part) => part.main === true)];

export function useTilesThatStand<
  Part extends FoldedPart & { readonly key: string; readonly main?: true },
>({
  on,
  parts,
  most,
  said,
}: {
  /** The row is one line; a row that wraps has `most`. */
  readonly on: boolean;
  readonly parts: ReadonlyArray<Part>;
  readonly most: number;
  /** What sets the tiles' widths: their parts, names and words, a build's meter and clock, never its time. */
  readonly said: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState(most);
  const shownCap = Math.min(cap, most);
  /** Each tile's whole width as last measured, by its part; the `+N`'s. */
  const widths = useRef(new Map<string, number>());
  const more = useRef(MORE_GUESS);
  const latest = useRef(parts);
  useLayoutEffect(() => {
    latest.current = parts;
  });
  useLayoutEffect(() => {
    const element = row.current;
    if (!on || element === null) return;
    const decide = (now: (next: number) => void) => {
      const parts = latest.current;
      const drawn = drawnOrder(foldTiles(parts, shownCap).shown);
      const tiles = element.querySelectorAll<HTMLElement>("[data-change-site]");
      tiles.forEach((tile, index) => {
        const part = drawn[index];
        if (part !== undefined) widths.current.set(part.key, wholeWidth(tile));
      });
      const press = element.querySelector<HTMLElement>("[data-tiles-more]");
      if (press !== null) more.current = press.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0;
      // What else stands in the row: whose tiles they are, how long they last, the main's word.
      let beside = 0;
      for (const child of element.children) {
        if (!(child instanceof HTMLElement) || child.matches("[data-tiles-more]")) continue;
        const other = child.matches("[data-tiles-main]")
          ? child.querySelector<HTMLElement>("[data-tiles-main-word]")
          : child.matches("[data-change-site]") || child.querySelector("[data-change-site]")
            ? null
            : child;
        if (other !== null) beside += other.getBoundingClientRect().width + gap;
      }
      const next = tilesThatStand({
        room: element.clientWidth - beside,
        gap,
        more: more.current,
        folds: Array.from({ length: most }, (_, index) => {
          const fold = foldTiles(parts, index + 1);
          return {
            widths: fold.shown.map(({ key }) => widths.current.get(key)),
            behind: fold.also.length + fold.beside.length > 0,
          };
        }),
      });
      if (next !== shownCap) now(next);
    };
    decide(setCap);
    // The row's own width: the chat grown or narrowed, its card drawn anew.
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      decide((next) => flushSync(() => setCap(next)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [on, most, shownCap, said]);
  return { row, cap: on ? shownCap : most };
}
