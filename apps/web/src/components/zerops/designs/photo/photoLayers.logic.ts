// The layers as one list: which layer of light works only on the layer below it (and so stands
// where that layer stands), how a layer moves up or down with the layers of light that work only
// on it, what goes when a layer is deleted, and a name no other layer has. Pure.

import type { Placed } from "./photoPlace.logic.ts";

export interface Listed extends Placed {
  readonly key: number;
  readonly name: string;
  /** A layer of light: no pixels of its own. */
  readonly adjust?: object | undefined;
  /** A layer of light that works only on the layer below (`clipBase`). */
  readonly clip?: boolean | undefined;
}

const clips = (l: Listed | undefined) => l?.clip === true && l.adjust !== undefined;

/**
 * The layer the layer at `i` works on when it works only on the layer below: the nearest under it
 * that does not itself, when that one has pixels. None for any other layer, nor for one whose
 * layer below is a layer of light for the whole picture.
 */
export function clipBase<L extends Listed>(layers: ReadonlyArray<L>, i: number): L | null {
  if (!clips(layers[i])) return null;
  for (let k = i - 1; k >= 0; k--) {
    const l = layers[k]!;
    if (clips(l)) continue;
    return l.adjust === undefined ? l : null;
  }
  return null;
}

/** Whether the layer at `i` may work only on the layer below: a layer of light over pixels. */
export const mayClip = (layers: ReadonlyArray<Listed>, i: number): boolean =>
  layers[i]?.adjust !== undefined &&
  clipBase([...layers.slice(0, i), { ...layers[i]!, clip: true }], i) !== null;

/**
 * The layers as they are drawn: one working only on the layer below stands where that layer
 * stands (its mask is in that layer's own pixels, so it moves, grows and turns with it); `clip`
 * holds only where there is such a layer. Unchanged layers stay the same objects.
 */
export function standing<L extends Listed>(layers: ReadonlyArray<L>): ReadonlyArray<L> {
  return layers.map((l, i) => {
    const base = clipBase(layers, i);
    if (!base) return l.clip ? { ...l, clip: false } : l;
    return {
      ...l,
      x: base.x,
      y: base.y,
      w: base.w,
      h: base.h,
      sx: base.sx,
      sy: base.sy,
      turn: base.turn,
    };
  });
}

/** Each layer with the layers of light that work only on it: the list cut where none does. */
function blocks<L extends Listed>(layers: ReadonlyArray<L>): Array<Array<L>> {
  const out: Array<Array<L>> = [];
  layers.forEach((l, i) => {
    if (clipBase(layers, i) && out.length > 0) out.at(-1)!.push(l);
    else out.push([l]);
  });
  return out;
}

/**
 * The layer `key` a place up (1) or down (−1): one working only on the layer below moves among
 * the others on that layer only; any other moves with those that work only on it, past the next
 * layer and those on it. The same list when it cannot move.
 */
export function moveBy<L extends Listed>(
  layers: ReadonlyArray<L>,
  key: number,
  by: 1 | -1,
): ReadonlyArray<L> {
  const i = layers.findIndex((l) => l.key === key);
  if (i < 0) return layers;
  if (clipBase(layers, i)) {
    const to = i + by;
    if (to < 0 || to >= layers.length || !clipBase(layers, to)) return layers;
    const list = [...layers];
    [list[i], list[to]] = [list[to]!, list[i]!];
    return list;
  }
  const all = blocks(layers);
  const b = all.findIndex((block) => block[0]!.key === key);
  const to = b + by;
  if (b < 0 || to < 0 || to >= all.length) return layers;
  [all[b], all[to]] = [all[to]!, all[b]!];
  return all.flat();
}

/** The layers without `key`, and without the layers of light that worked only on it. */
export function without<L extends Listed>(layers: ReadonlyArray<L>, key: number): ReadonlyArray<L> {
  const block = blocks(layers).find((b) => b.some((l) => l.key === key));
  const gone = new Set(block?.[0]!.key === key ? block.map((l) => l.key) : [key]);
  return layers.filter((l) => !gone.has(l.key));
}

/** `name`, or with the first count after it that no layer has. */
export function uniqueName(name: string, layers: ReadonlyArray<{ readonly name: string }>): string {
  const taken = new Set(layers.map((l) => l.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

/** What a part copied from a layer is called: "egret cut out", or the whole of it "egret copy". */
export function cutName(from: string, cut: boolean): string {
  const own = from.replace(/ (cut out|copy)( \d+)?$/u, "");
  return `${own} ${cut ? "cut out" : "copy"}`;
}
