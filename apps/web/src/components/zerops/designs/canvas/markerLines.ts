/**
 * The Marker's lines: what a hand draws over the screens, kept with its note as runs of `x, y` from
 * the note's own place in the screen's pixels (`DesignNote.lines`), so they move with it.
 */
import type { Box, Point } from "@t3tools/shared/design/model";

type Line = ReadonlyArray<number>;

/** The line without the points it does not need: none left out lies further than `off` from it. */
function thinned(points: ReadonlyArray<Point>, off: number): ReadonlyArray<Point> {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined || points.length < 3) return points;
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  let far = 0;
  let farthest = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]!;
    const from =
      length === 0
        ? Math.hypot(point.x - first.x, point.y - first.y)
        : Math.abs(
            (last.x - first.x) * (first.y - point.y) - (first.x - point.x) * (last.y - first.y),
          ) / length;
    if (from > far) {
      far = from;
      farthest = index;
    }
  }
  if (far <= off) return [first, last];
  return [
    ...thinned(points.slice(0, farthest + 1), off).slice(0, -1),
    ...thinned(points.slice(farthest), off),
  ];
}

/** Points as a note keeps them, from its place `origin`; `zoom` says how fine a hand could draw. */
export const lineFrom = (points: ReadonlyArray<Point>, origin: Point, zoom: number): Line =>
  thinned(points, 0.75 / zoom).flatMap(({ x, y }) => [
    Math.round(x - origin.x),
    Math.round(y - origin.y),
  ]);

const pointsOf = (line: Line): ReadonlyArray<Point> =>
  Array.from({ length: Math.floor(line.length / 2) }, (_, index) => ({
    x: line[index * 2]!,
    y: line[index * 2 + 1]!,
  }));

/** The line as an SVG path, point to point: thinned as finely as it was drawn, it is the hand's. */
export const linePath = (line: Line): string =>
  pointsOf(line)
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"} ${String(x)} ${String(y)}`)
    .join(" ");

/** What the lines take up, from the note's place. */
export function linesBox(lines: ReadonlyArray<Line>): Box {
  const points = lines.flatMap(pointsOf);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(0, ...xs);
  const y = Math.min(0, ...ys);
  return { x, y, width: Math.max(0, ...xs) - x, height: Math.max(0, ...ys) - y };
}

/** How many places along a line, and a side inside a loop, are asked what stands there. */
const ALONG = 12;
const INSIDE = 5;

/**
 * Where to ask what a drawing is about, from the note's place: inside a line that comes back to
 * where it began (what it circles), else along it and at its two ends (what it crosses, what an
 * arrow leaves and points at).
 */
export function placesUnder(lines: ReadonlyArray<Line>): ReadonlyArray<Point> {
  return lines.flatMap((line) => {
    const points = pointsOf(line);
    const first = points[0];
    const last = points.at(-1);
    if (first === undefined || last === undefined) return [];
    const box = linesBox([line.map((value, at) => value - (at % 2 === 0 ? first.x : first.y))]);
    const around = 2 * (box.width + box.height);
    if (Math.hypot(last.x - first.x, last.y - first.y) < around / 8) {
      return Array.from({ length: INSIDE * INSIDE }, (_, at) => ({
        x: first.x + box.x + (box.width * ((at % INSIDE) + 1)) / (INSIDE + 1),
        y: first.y + box.y + (box.height * (Math.floor(at / INSIDE) + 1)) / (INSIDE + 1),
      }));
    }
    const step = Math.max(1, (points.length - 1) / ALONG);
    return [
      ...Array.from(
        { length: Math.ceil((points.length - 1) / step) },
        (_, at) => points[Math.round(at * step)]!,
      ),
      last,
    ];
  });
}
