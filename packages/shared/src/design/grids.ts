/**
 * Layout grids: columns, rows or an even grid a page or a frame is drawn to. They stand on the
 * element itself, in its file, so they move and copy with it and a Mate reads them where it
 * draws: `<body data-grid="columns 12 gutter 24 margin 80; grid 8">` is the page's. The canvas
 * draws them for the drawing hand only; no export, link or Play carries them.
 */
import type { Box } from "./model.ts";

export const GRID_ATTRIBUTE = "data-grid";

export type LayoutGrid =
  /** Columns side by side (rows one under another), stretched between the margins. */
  | {
      readonly kind: "columns" | "rows";
      readonly count: number;
      readonly gutter: number;
      readonly margin: number;
    }
  /** Even squares of `size` pixels from the top left corner. */
  | { readonly kind: "grid"; readonly size: number };

export type GridKind = LayoutGrid["kind"];

const positive = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;

/** Reads what it can of an attribute's grids; a grid it cannot read is left out. */
export function readGrids(value: string | null | undefined): ReadonlyArray<LayoutGrid> {
  if (!value) return [];
  return value.split(";").flatMap((part): ReadonlyArray<LayoutGrid> => {
    const words = part.trim().toLowerCase().split(/\s+/u);
    const kind = words[0];
    const first = Number.parseFloat(words[1] ?? "");
    const named = (name: string) => {
      const at = words.indexOf(name);
      return at < 0 ? undefined : Number.parseFloat(words[at + 1] ?? "");
    };
    if (kind === "grid") {
      const size = positive(first, 0);
      return size >= 1 ? [{ kind, size }] : [];
    }
    if (kind !== "columns" && kind !== "rows") return [];
    const count = Math.round(positive(first, 0));
    if (count < 1) return [];
    return [
      { kind, count, gutter: positive(named("gutter"), 0), margin: positive(named("margin"), 0) },
    ];
  });
}

/** The attribute's value for `grids`; null for none, and the attribute goes. */
export function writeGrids(grids: ReadonlyArray<LayoutGrid>): string | null {
  if (grids.length === 0) return null;
  return grids
    .map((grid) =>
      grid.kind === "grid"
        ? `grid ${String(grid.size)}`
        : `${grid.kind} ${String(grid.count)} gutter ${String(grid.gutter)} margin ${String(grid.margin)}`,
    )
    .join("; ");
}

/**
 * A new grid of `kind` for a thing this wide: a desktop page's twelve columns, a phone's four; a
 * frame's run to its edges, its own padding is its margin.
 */
export function newGrid(kind: GridKind, width: number, page = true): LayoutGrid {
  if (kind === "grid") return { kind, size: 8 };
  const narrow = width < 768;
  if (kind === "rows") return { kind, count: narrow ? 6 : 8, gutter: 16, margin: 0 };
  const margin = page ? (narrow ? 16 : 80) : 0;
  return narrow ? { kind, count: 4, gutter: 16, margin } : { kind, count: 12, gutter: 24, margin };
}

/** Each column (or row) of a grid on a box `width` by `height`, in its own pixels; a grid's none. */
export function gridBands(grid: LayoutGrid, width: number, height: number): ReadonlyArray<Box> {
  if (grid.kind === "grid") return [];
  const length = grid.kind === "columns" ? width : height;
  const each = (length - 2 * grid.margin - grid.gutter * (grid.count - 1)) / grid.count;
  if (!(each > 0)) return [];
  return Array.from({ length: grid.count }, (_, index) => {
    const at = grid.margin + index * (each + grid.gutter);
    return grid.kind === "columns"
      ? { x: at, y: 0, width: each, height }
      : { x: 0, y: at, width, height: each };
  });
}

/** Where an edge snaps on grids over a box `width` by `height`: every band's two sides, every line of a grid. */
export function gridLines(
  grids: ReadonlyArray<LayoutGrid>,
  width: number,
  height: number,
): { readonly x: ReadonlyArray<number>; readonly y: ReadonlyArray<number> } {
  const x: number[] = [];
  const y: number[] = [];
  for (const grid of grids) {
    if (grid.kind === "grid") {
      for (let at = 0; at <= width; at += grid.size) x.push(at);
      for (let at = 0; at <= height; at += grid.size) y.push(at);
      continue;
    }
    for (const band of gridBands(grid, width, height)) {
      if (grid.kind === "columns") x.push(band.x, band.x + band.width);
      else y.push(band.y, band.y + band.height);
    }
  }
  return { x, y };
}

/** A file's text without its grids: what a design handed on carries of its pages. */
export const withoutGrids = (text: string): string =>
  text.replace(/\sdata-grid\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "");
