/**
 * A picture turned into shapes, in the browser: its colours reduced to a few by k-means, each
 * colour's area traced into outlines by marching squares, the outlines simplified by
 * Ramer–Douglas–Peucker, and written as one SVG path per colour (holes by the even-odd rule).
 * Written here for Mate; the three algorithms are the textbook ones.
 */

/** Pixels as a canvas's `getImageData` answers them: RGBA rows, top first. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

export interface TraceOptions {
  /** How many colours the picture keeps, 2 to 16. */
  readonly colors: number;
  /** How far an outline may stray from the pixels when simplified, in traced pixels. */
  readonly tolerance: number;
}

export interface TracedShape {
  /** `#rrggbb`. */
  readonly color: string;
  /** SVG path data over the traced pixel grid. */
  readonly d: string;
  /** Pixels of this colour, for drawing the largest first. */
  readonly area: number;
}

export interface Traced {
  readonly width: number;
  readonly height: number;
  readonly shapes: ReadonlyArray<TracedShape>;
}

type Rgb = readonly [number, number, number];

const hex = ([r, g, b]: Rgb) =>
  `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

/** Pixels below this alpha are no colour: they stay see-through. */
const OPAQUE = 128;

/**
 * Colour classes by k-means over the opaque pixels, started from colours spread through the
 * picture so the result does not depend on chance; each pixel answers its class, -1 for clear.
 */
export function quantize(pixels: Pixels, count: number): { classes: Int16Array; palette: Rgb[] } {
  const { width, height, data } = pixels;
  const total = width * height;
  const classes = new Int16Array(total).fill(-1);
  const opaque: number[] = [];
  for (let index = 0; index < total; index += 1) {
    if ((data[index * 4 + 3] ?? 255) >= OPAQUE) opaque.push(index);
  }
  if (opaque.length === 0) return { classes, palette: [] };
  const k = Math.max(1, Math.min(count, opaque.length));
  // Start from pixels spread evenly through the opaque ones, ordered by brightness.
  const byLight = [...opaque].sort(
    (a, b) =>
      data[a * 4]! +
      data[a * 4 + 1]! +
      data[a * 4 + 2]! -
      (data[b * 4]! + data[b * 4 + 1]! + data[b * 4 + 2]!),
  );
  let palette: Rgb[] = Array.from({ length: k }, (_, i) => {
    const at = byLight[Math.floor(((i + 0.5) / k) * byLight.length)]! * 4;
    return [data[at]!, data[at + 1]!, data[at + 2]!] as const;
  });
  for (let round = 0; round < 12; round += 1) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    let moved = false;
    for (const index of opaque) {
      const r = data[index * 4]!;
      const g = data[index * 4 + 1]!;
      const b = data[index * 4 + 2]!;
      let best = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < palette.length; c += 1) {
        const [pr, pg, pb] = palette[c]!;
        const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = c;
        }
      }
      if (classes[index] !== best) moved = true;
      classes[index] = best;
      const sum = sums[best]!;
      sum[0]! += r;
      sum[1]! += g;
      sum[2]! += b;
      sum[3]! += 1;
    }
    palette = palette.map((colour, c) => {
      const [r, g, b, n] = sums[c]!;
      return n! > 0 ? ([r! / n!, g! / n!, b! / n!] as const) : colour;
    });
    if (!moved) break;
  }
  return { classes, palette };
}

type Point = readonly [x: number, y: number];

/**
 * Outlines of the cells where `inside` holds, as closed loops on the grid's corners. Marching
 * squares over a grid one cell larger on every side, so an area at the edge closes too.
 */
export function outlines(width: number, height: number, inside: (x: number, y: number) => boolean) {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && inside(x, y);
  // Edges between corners, each from a cell's boundary: keyed by their start, so loops follow.
  const next = new Map<string, Point[]>();
  const key = (x: number, y: number) => `${x},${y}`;
  const edge = (a: Point, b: Point) => {
    const list = next.get(key(a[0], a[1]));
    if (list) list.push(b);
    else next.set(key(a[0], a[1]), [b]);
  };
  for (let y = -1; y <= height; y += 1) {
    for (let x = -1; x <= width; x += 1) {
      if (!at(x, y)) continue;
      // Each side of an inside cell that meets an outside one is an edge, wound so inside is left.
      if (!at(x, y - 1)) edge([x, y], [x + 1, y]);
      if (!at(x + 1, y)) edge([x + 1, y], [x + 1, y + 1]);
      if (!at(x, y + 1)) edge([x + 1, y + 1], [x, y + 1]);
      if (!at(x - 1, y)) edge([x, y + 1], [x, y]);
    }
  }
  const loops: Point[][] = [];
  for (const [start, ends] of next) {
    while (ends.length > 0) {
      const [sx, sy] = start.split(",").map(Number) as [number, number];
      const loop: Point[] = [[sx, sy]];
      let current = ends.pop()!;
      while (!(current[0] === sx && current[1] === sy)) {
        loop.push(current);
        const onward = next.get(key(current[0], current[1]));
        const step = onward?.pop();
        if (step === undefined) break;
        current = step;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  return loops;
}

const distanceToSegment = (p: Point, a: Point, b: Point) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};

/** Ramer–Douglas–Peucker over an open run of points. */
function simplifyRun(points: ReadonlyArray<Point>, tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let far = 0;
  let farIndex = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const distance = distanceToSegment(points[index]!, first, last);
    if (distance > far) {
      far = distance;
      farIndex = index;
    }
  }
  if (far <= tolerance) return [first, last];
  const left = simplifyRun(points.slice(0, farIndex + 1), tolerance);
  return [...left.slice(0, -1), ...simplifyRun(points.slice(farIndex), tolerance)];
}

/** A closed loop simplified: split at its two farthest-apart points so both halves keep their ends. */
export function simplifyLoop(loop: ReadonlyArray<Point>, tolerance: number): Point[] {
  if (loop.length < 4) return [...loop];
  let opposite = 0;
  let far = -1;
  for (let index = 1; index < loop.length; index += 1) {
    const distance = Math.hypot(loop[index]![0] - loop[0]![0], loop[index]![1] - loop[0]![1]);
    if (distance > far) {
      far = distance;
      opposite = index;
    }
  }
  const one = simplifyRun(loop.slice(0, opposite + 1), tolerance);
  const two = simplifyRun([...loop.slice(opposite), loop[0]!], tolerance);
  return [...one.slice(0, -1), ...two.slice(0, -1)];
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * A loop as a smooth closed path: each corner a quadratic curve between the midpoints of its two
 * sides, so pixel stairs read as the curve they stood for and straight runs stay straight.
 */
function smoothPath(loop: ReadonlyArray<Point>): string {
  const mid = (a: Point, b: Point) => `${round((a[0] + b[0]) / 2)} ${round((a[1] + b[1]) / 2)}`;
  const last = loop[loop.length - 1]!;
  let d = `M${mid(last, loop[0]!)}`;
  loop.forEach((point, index) => {
    const following = loop[(index + 1) % loop.length]!;
    d += `Q${round(point[0])} ${round(point[1])} ${mid(point, following)}`;
  });
  return `${d}Z`;
}

/** The picture's shapes, one per colour, the largest first; an area smaller than `speck` is dropped. */
export function trace(pixels: Pixels, options: TraceOptions): Traced {
  const { width, height } = pixels;
  const { classes, palette } = quantize(
    pixels,
    Math.max(2, Math.min(16, Math.round(options.colors))),
  );
  const speck = Math.max(2, Math.round((width * height) / 4000));
  const shapes: TracedShape[] = [];
  palette.forEach((colour, c) => {
    let area = 0;
    for (let index = 0; index < classes.length; index += 1) if (classes[index] === c) area += 1;
    if (area < speck) return;
    const loops = outlines(width, height, (x, y) => classes[y * width + x] === c)
      .map((loop) => simplifyLoop(loop, options.tolerance))
      .filter((loop) => loop.length >= 3);
    if (loops.length === 0) return;
    const d = loops.map(smoothPath).join("");
    shapes.push({ color: hex(colour), d, area });
  });
  return { width, height, shapes: shapes.toSorted((a, b) => b.area - a.area) };
}

/**
 * The shapes as an element of the screen: an SVG that keeps the picture's classes and name, its
 * shapes outlined in their own colour so no seam shows between neighbours.
 */
export function tracedSvg(
  traced: Traced,
  attributes: { readonly className: string; readonly label: string; readonly name: string | null },
): string {
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  const paths = traced.shapes
    .map(
      (shape) =>
        `<path d="${shape.d}" fill="${shape.color}" stroke="${shape.color}" stroke-width="0.6" fill-rule="evenodd" />`,
    )
    .join("");
  return `<svg viewBox="0 0 ${traced.width} ${traced.height}" preserveAspectRatio="xMidYMid slice"${
    attributes.className ? ` class="${escape(attributes.className)}"` : ""
  }${attributes.name ? ` data-name="${escape(attributes.name)}"` : ""} role="img" aria-label="${escape(attributes.label)}">${paths}</svg>`;
}
