import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Gabarito:wght@500;700;800&family=Rubik:wght@400;500;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.965 0.012 95);
  --color-surface: oklch(0.992 0.005 95);
  --color-ink: oklch(0.26 0.045 265);
  --color-muted: oklch(0.49 0.035 265);
  --color-line: oklch(0.88 0.016 95);
  --color-brand: oklch(0.46 0.13 250);
  --color-brand-ink: oklch(0.99 0.005 95);
  --color-ground: oklch(0.925 0.022 95);
  --color-ground-left: oklch(0.85 0.028 90);
  --color-ground-right: oklch(0.78 0.03 85);
  --color-tile: oklch(0.9 0.025 95);
  --color-road: oklch(0.74 0.018 265);
  --color-road-left: oklch(0.6 0.025 265);
  --color-road-right: oklch(0.48 0.03 265);
  --color-wall: oklch(0.985 0.006 95);
  --color-wall-left: oklch(0.9 0.014 255);
  --color-wall-right: oklch(0.8 0.024 258);
  --color-coral: oklch(0.78 0.13 42);
  --color-coral-left: oklch(0.67 0.17 36);
  --color-coral-right: oklch(0.55 0.16 30);
  --color-coral-ink: oklch(0.25 0.06 30);
  --color-teal: oklch(0.8 0.085 200);
  --color-teal-left: oklch(0.65 0.1 215);
  --color-teal-right: oklch(0.5 0.1 232);
  --color-leaf: oklch(0.8 0.14 150);
  --color-leaf-left: oklch(0.67 0.14 153);
  --color-leaf-right: oklch(0.54 0.12 157);
  --color-sun: oklch(0.91 0.13 96);
  --color-sun-left: oklch(0.83 0.15 86);
  --color-sun-right: oklch(0.73 0.15 76);
  --color-glass: oklch(0.42 0.07 250);
  --font-display: "Gabarito", system-ui, sans-serif;
  --font-body: "Rubik", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.19 0.04 268);
  --color-surface: oklch(0.235 0.045 268);
  --color-ink: oklch(0.955 0.012 95);
  --color-muted: oklch(0.74 0.03 265);
  --color-line: oklch(0.34 0.045 268);
  --color-brand: oklch(0.82 0.1 200);
  --color-brand-ink: oklch(0.19 0.04 268);
  --color-ground: oklch(0.3 0.05 268);
  --color-ground-left: oklch(0.245 0.048 268);
  --color-ground-right: oklch(0.2 0.045 268);
  --color-tile: oklch(0.325 0.052 268);
  --color-road: oklch(0.25 0.04 270);
  --color-road-left: oklch(0.2 0.04 270);
  --color-road-right: oklch(0.16 0.035 270);
  --color-wall: oklch(0.5 0.05 265);
  --color-wall-left: oklch(0.4 0.055 266);
  --color-wall-right: oklch(0.31 0.055 268);
  --color-coral: oklch(0.64 0.14 40);
  --color-coral-left: oklch(0.52 0.15 35);
  --color-coral-right: oklch(0.41 0.13 30);
  --color-coral-ink: oklch(0.17 0.04 30);
  --color-teal: oklch(0.58 0.085 205);
  --color-teal-left: oklch(0.45 0.085 218);
  --color-teal-right: oklch(0.34 0.08 232);
  --color-leaf: oklch(0.47 0.1 155);
  --color-leaf-left: oklch(0.38 0.09 157);
  --color-leaf-right: oklch(0.29 0.075 160);
  --color-sun: oklch(0.93 0.13 96);
  --color-sun-left: oklch(0.86 0.15 88);
  --color-sun-right: oklch(0.76 0.15 78);
  --color-glass: oklch(0.9 0.13 92);
}
`;

const guidance = `Do
- One small world per screen in true isometric projection: x runs to the lower right, y to the lower left, both at 30 degrees, z straight up; a point (x, y, z) stands at ((x − y) × 0.866 × u, (x + y) × 0.5 × u − z × u), u about 30 px for a hero and 20 px for an icon.
- Everything is a box on a half-unit grid, drawn as three flat polygons: the top in the colour, the left face in its -left shade, the right face in its -right shade. The svg has fill="currentColor" stroke="currentColor" stroke-width="0.6" and each polygon only its colour as a text class (text-coral, text-coral-left, text-coral-right), so faces that meet leave no seam. Draw back to front: of two boxes apart on an axis, the one with the smaller x, y or z first.
- Six scene colours, each in three shades: ground (stone), wall (near white), road (grey), coral (the warm one: roofs, a van's stripe, one crate in three), teal (the cool one: cabs, panels, containers), leaf (trees only); sun is for lamps and the rare crate. Windows are glass: dark blue by day, lit yellow at night, which is all the dark theme needs.
- Type: Gabarito 800 for headings, 40 to 68 px, tight (-0.02em); Rubik 16 to 17 px for text; figures in Gabarito 700 with tabular numbers.
- Panels are flat: surface on paper, a 1 px line, 12 px corners. Buttons have 12 px corners; the one action is brand blue, everything else is outlined.
- Icons are small isometric objects from the same boxes (a crate, a van, a house), 80 to 100 px tall, never line icons.
- A coral pill with dark text marks the one thing that is new or late.
- Working pages: fields are surface with the 1 px line and 12 px corners, the label 14 px medium above; tables are flat rows with a hairline under each, figures right-aligned in Gabarito, a state shown as a short teal or coral bar; a dashboard keeps one small scene (the depot, a rack) beside its numbers, and no page has more than one large scene.
Never
- Drop shadows, outlines round objects, gradients on a face, or a vanishing point: the three shades are the only depth.
- An object turned off the grid, text set on the scene's faces, or coral and teal as text colours on paper.`;

type Point = readonly [x: number, y: number, z: number];
interface Face {
  readonly fill: string;
  readonly points: ReadonlyArray<Point>;
}
/** A thing on the grid: the space it takes (for drawing back to front) and its faces. */
interface Solid {
  readonly min: Point;
  readonly max: Point;
  readonly faces: ReadonlyArray<Face>;
}

/** A mark on a face that looks to the lower left: the plane y, from x0 to x1 and z0 to z1. */
const onLeft = (x0: number, x1: number, y: number, z0: number, z1: number, fill: string): Face => ({
  fill,
  points: [
    [x0, y, z1],
    [x1, y, z1],
    [x1, y, z0],
    [x0, y, z0],
  ],
});
/** A mark on a face that looks to the lower right: the plane x, from y0 to y1 and z0 to z1. */
const onRight = (
  x: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  fill: string,
): Face => ({
  fill,
  points: [
    [x, y0, z1],
    [x, y1, z1],
    [x, y1, z0],
    [x, y0, z0],
  ],
});
const onTop = (x0: number, y0: number, x1: number, y1: number, z: number, fill: string): Face => ({
  fill,
  points: [
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
  ],
});

/** A box: its top in the colour, its left face one shade down, its right face two; then its marks. */
const box = (
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  colour: string,
  marks: ReadonlyArray<Face> = [],
): Solid => ({
  min: [x, y, z],
  max: [x + w, y + d, z + h],
  faces: [
    onTop(x, y, x + w, y + d, z + h, `text-${colour}`),
    onLeft(x, x + w, y + d, z, z + h, `text-${colour}-left`),
    onRight(x + w, y, y + d, z, z + h, `text-${colour}-right`),
    ...marks,
  ],
});

/** Paint on the ground: a road, a lane mark, a paving tile. */
const flat = (x: number, y: number, w: number, d: number, fill: string): Solid => ({
  min: [x, y, 0],
  max: [x + w, y + d, 0],
  faces: [onTop(x, y, x + w, y + d, 0, fill)],
});

/** A pyramid on a square: its two faces that show. */
const pyramid = (x: number, y: number, z: number, w: number, h: number, colour: string): Solid => {
  const top: Point = [x + w / 2, y + w / 2, z + h];
  return {
    min: [x, y, z],
    max: [x + w, y + w, z + h],
    faces: [
      {
        fill: `text-${colour}`,
        points: [[x, y + w, z], [x + w, y + w, z], top],
      },
      {
        fill: `text-${colour}-right`,
        points: [[x + w, y, z], [x + w, y + w, z], top],
      },
    ],
  };
};

/** A pitched roof with its ridge along x, the gable end in the wall's colour. */
const gable = (
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  colour: string,
): Solid => ({
  min: [x, y, z],
  max: [x + w, y + d, z + h],
  faces: [
    {
      fill: `text-${colour}`,
      points: [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d / 2, z + h],
        [x, y + d / 2, z + h],
      ],
    },
    {
      fill: `text-${colour}-left`,
      points: [
        [x, y + d, z],
        [x + w, y + d, z],
        [x + w, y + d / 2, z + h],
        [x, y + d / 2, z + h],
      ],
    },
    {
      fill: "text-wall-right",
      points: [
        [x + w, y, z],
        [x + w, y + d, z],
        [x + w, y + d / 2, z + h],
      ],
    },
  ],
});

/** Back to front: of two solids apart on an axis, the one with the smaller coordinates first. */
const ordered = (solids: ReadonlyArray<Solid>): ReadonlyArray<Solid> => {
  const behind = (a: Solid, b: Solid) =>
    a.max[0] <= b.min[0] || a.max[1] <= b.min[1] || a.max[2] <= b.min[2];
  const after = solids.map(() => new Set<number>());
  solids.forEach((a, i) => {
    solids.forEach((b, j) => {
      if (j <= i) return;
      const first = behind(a, b);
      const second = behind(b, a);
      if (first && !second) after[j]?.add(i);
      if (second && !first) after[i]?.add(j);
    });
  });
  const left = new Set(solids.map((_solid, index) => index));
  const drawn: Solid[] = [];
  while (left.size > 0) {
    const free = [...left].find((index) => [...(after[index] ?? [])].every((b) => !left.has(b)));
    const next = free ?? [...left][0] ?? 0;
    left.delete(next);
    const solid = solids[next];
    if (solid) drawn.push(solid);
  }
  return drawn;
};

const round = (value: number) => String(Math.round(value));

/**
 * The solids as one drawing, `unit` pixels to a grid step. Each polygon takes its colour as text
 * colour and the drawing fills and strokes with it, so faces that meet leave no seam.
 */
const scene = (solids: ReadonlyArray<Solid>, unit: number, label: string, classes: string) => {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const polygons = ordered(solids)
    .flatMap((solid) => solid.faces)
    .map((face) => {
      const points = face.points.map(([x, y, z]) => {
        const sx = (x - y) * 0.866 * unit;
        const sy = (x + y) * 0.5 * unit - z * unit;
        left = Math.min(left, sx);
        right = Math.max(right, sx);
        top = Math.min(top, sy);
        bottom = Math.max(bottom, sy);
        return `${round(sx)},${round(sy)}`;
      });
      return `<polygon class="${face.fill}" points="${points.join(" ")}"/>`;
    });
  const view = [left - 2, top - 2, right - left + 4, bottom - top + 4].map(round).join(" ");
  return `<svg viewBox="${view}" class="${classes}" role="img" aria-label="${label}" fill="currentColor" stroke="currentColor" stroke-width="0.6" stroke-linejoin="round">${polygons.join("")}</svg>`;
};

/** A delivery van heading down the x axis. */
const van = (x: number, y: number, stripe = "coral"): ReadonlyArray<Solid> => [
  box(x + 0.1, y + 0.05, 0, 1.9, 0.7, 0.22, "road"),
  box(x, y, 0.22, 1.45, 0.8, 0.95, "wall", [
    onLeft(x + 0.15, x + 1.3, y + 0.8, 0.62, 0.87, `text-${stripe}-left`),
  ]),
  box(x + 1.45, y, 0.22, 0.6, 0.8, 0.7, "teal", [
    onRight(x + 2.05, y + 0.1, y + 0.7, 0.52, 0.84, "text-glass"),
  ]),
];

/** A van heading down the y axis. */
const vanAcross = (x: number, y: number): ReadonlyArray<Solid> => [
  box(x + 0.05, y + 0.1, 0, 0.7, 1.9, 0.22, "road"),
  box(x, y, 0.22, 0.8, 1.45, 0.95, "wall", [
    onRight(x + 0.8, y + 0.15, y + 1.3, 0.62, 0.87, "text-coral-right"),
  ]),
  box(x, y + 1.45, 0.22, 0.8, 0.6, 0.7, "teal", [
    onLeft(x + 0.1, x + 0.7, y + 2.05, 0.52, 0.84, "text-glass"),
  ]),
];

const fir = (x: number, y: number): ReadonlyArray<Solid> => [
  box(x + 0.38, y + 0.38, 0, 0.24, 0.24, 0.4, "road"),
  pyramid(x, y, 0.4, 1, 1.3, "leaf"),
  pyramid(x + 0.17, y + 0.17, 1.15, 0.66, 1.05, "leaf"),
];

const tree = (x: number, y: number): ReadonlyArray<Solid> => [
  box(x + 0.33, y + 0.33, 0, 0.24, 0.24, 0.55, "road"),
  box(x, y, 0.55, 0.9, 0.9, 0.85, "leaf"),
];

const lamp = (x: number, y: number): ReadonlyArray<Solid> => [
  box(x, y, 0, 0.12, 0.12, 1.7, "road"),
  box(x - 0.12, y - 0.12, 1.7, 0.36, 0.36, 0.16, "sun"),
];

/** A shipping container lying along x. */
const container = (x: number, y: number, z: number, colour: string): Solid =>
  box(x, y, z, 2.6, 1.1, 1, colour, [
    onRight(x + 2.6, y + 0.12, y + 0.5, z + 0.1, z + 0.9, `text-${colour}-left`),
    onRight(x + 2.6, y + 0.6, y + 0.98, z + 0.1, z + 0.9, `text-${colour}-left`),
  ]);

const range = (count: number) => Array.from({ length: count }, (_value, index) => index);

const paving = range(6).flatMap((column) =>
  range(5)
    .filter((row) => (column + row) % 2 === 0)
    .map((row) => flat(column * 3, row * 3, 3, Math.min(3, 14 - row * 3), "text-tile")),
);

const town: ReadonlyArray<Solid> = [
  box(0, 0, -0.5, 18, 14, 0.5, "ground"),
  ...paving,
  // The two roads and their lane marks.
  flat(0, 10, 18, 1.6, "text-road"),
  flat(11.2, 0, 1.6, 10, "text-road"),
  flat(11.2, 11.6, 1.6, 2.4, "text-road"),
  ...range(9)
    .filter((index) => index !== 5 && index !== 6)
    .map((index) => flat(0.5 + index * 2, 10.75, 0.9, 0.1, "text-wall")),
  ...range(7)
    .filter((index) => index !== 5)
    .map((index) => flat(11.95, 0.5 + index * 2, 0.1, 0.9, "text-wall")),
  // The depot: four dock doors to the yard, a row of windows to the road, panels on the roof.
  box(1, 1.5, 0, 8.5, 6, 2.4, "wall", [
    ...range(4).map((door) =>
      onLeft(1.8 + door * 1.9, 3.2 + door * 1.9, 7.5, 0, 1.5, "text-road-left"),
    ),
    ...range(4).map((window) =>
      onRight(9.5, 2 + window * 1.35, 2.95 + window * 1.35, 1, 1.75, "text-glass"),
    ),
  ]),
  box(1, 1.5, 2.4, 8.5, 6, 0.28, "coral"),
  box(1.9, 2.4, 2.68, 1.3, 1.3, 0.55, "wall"),
  box(4.4, 2.2, 2.68, 3.4, 1.9, 0.1, "teal"),
  box(4.4, 4.7, 2.68, 3.4, 1.9, 0.1, "teal"),
  box(8.5, 6.5, 2.68, 0.4, 0.4, 1.5, "wall"),
  box(8.3, 6.3, 4.18, 0.8, 0.8, 0.5, "sun"),
  // The yard: a belt with four crates, and a van at its end.
  box(1.5, 8.3, 0, 6.6, 0.9, 0.45, "road"),
  box(2, 8.45, 0.45, 0.6, 0.6, 0.55, "coral"),
  box(3.45, 8.45, 0.45, 0.6, 0.6, 0.55, "sun"),
  box(4.9, 8.45, 0.45, 0.6, 0.6, 0.55, "teal"),
  box(6.35, 8.45, 0.45, 0.6, 0.6, 0.55, "coral"),
  ...van(8.6, 8.4),
  // Parcel lockers by the road.
  box(
    10,
    2,
    0,
    0.7,
    2.6,
    1.4,
    "teal",
    range(4).flatMap((door) =>
      range(2).map((row) =>
        onRight(
          10.7,
          2.15 + door * 0.62,
          2.65 + door * 0.62,
          0.2 + row * 0.6,
          0.65 + row * 0.6,
          "text-wall",
        ),
      ),
    ),
  ),
  // The office over the road, and the stack of containers below it.
  box(13.6, 1, 0, 3.4, 3.2, 4.6, "wall", [
    ...range(4).map((floor) => onLeft(13.9, 16.7, 4.2, 0.6 + floor, 1.2 + floor, "text-glass")),
    ...range(4).map((floor) => onRight(17, 1.3, 3.9, 0.6 + floor, 1.2 + floor, "text-glass")),
  ]),
  box(13.6, 1, 4.6, 3.4, 3.2, 0.22, "teal"),
  box(15.5, 2.3, 4.82, 1, 1, 0.5, "wall"),
  box(14.2, 1.6, 4.82, 0.14, 0.14, 1.5, "road"),
  container(13.5, 5.5, 0, "teal"),
  container(13.5, 6.8, 0, "coral"),
  container(13.5, 8.1, 0, "wall"),
  container(13.5, 5.5, 1, "sun"),
  container(13.5, 6.8, 1, "teal"),
  box(16.5, 5.5, 0, 1.1, 2.6, 1, "coral"),
  box(16.5, 5.5, 1, 1.1, 2.6, 1, "wall"),
  box(16.5, 8.4, 0, 1.1, 0.8, 0.8, "sun"),
  // Traffic.
  ...van(2.6, 10.15),
  ...van(8.7, 10.75, "sun"),
  ...vanAcross(11.4, 3.2),
  // Trees at the corners, lamps at the crossing.
  ...fir(0.2, 7.9),
  ...fir(9.9, 0.3),
  ...fir(17, 0.1),
  ...lamp(10.7, 9.6),
  ...lamp(13.05, 9.6),
  ...lamp(0.6, 9.6),
  // The strip in front: a kiosk, a bench, the bike hub and its trees.
  ...fir(0.6, 12.3),
  ...tree(2.4, 12.8),
  ...fir(4.3, 12.1),
  box(6.3, 12.3, 0, 1.7, 1.2, 1.1, "wall", [onLeft(6.55, 7.75, 13.5, 0.45, 0.9, "text-glass")]),
  box(6.15, 12.15, 1.1, 2, 1.6, 0.16, "coral"),
  box(8.9, 13.1, 0, 1.3, 0.3, 0.25, "sun"),
  box(13.4, 12, 0, 2.6, 1.5, 1.3, "teal", [
    onLeft(13.7, 14.4, 13.5, 0, 0.95, "text-glass"),
    onLeft(14.7, 15.7, 13.5, 0.45, 0.95, "text-glass"),
  ]),
  box(13.3, 11.9, 1.3, 2.8, 1.7, 0.14, "wall"),
  box(16.5, 12.5, 0, 0.9, 0.35, 0.45, "coral"),
  box(16.5, 13.2, 0, 0.9, 0.35, 0.45, "sun"),
  ...tree(17, 11.75),
  ...lamp(12.95, 13.4),
];

const crateIcon: ReadonlyArray<Solid> = [
  box(0, 0, 0, 1.6, 1.6, 1.3, "coral", [
    onTop(0.65, 0, 0.95, 1.6, 1.3, "text-sun"),
    onLeft(0.65, 0.95, 1.6, 0, 1.3, "text-sun-left"),
    onRight(1.6, 0.25, 0.95, 0.3, 0.8, "text-wall"),
  ]),
];

const beltIcon: ReadonlyArray<Solid> = [
  box(0, 0, 0, 3.2, 1, 0.5, "road"),
  box(0.3, 0.2, 0.5, 0.6, 0.6, 0.55, "teal"),
  box(1.3, 0.2, 0.5, 0.6, 0.6, 0.55, "coral"),
  box(2.3, 0.2, 0.5, 0.6, 0.6, 0.55, "sun"),
];

const vanIcon: ReadonlyArray<Solid> = [flat(-0.4, -0.3, 2.9, 1.4, "text-road"), ...van(0, 0)];

const doorIcon: ReadonlyArray<Solid> = [
  box(0, 0, 0, 2, 1.6, 1.1, "wall", [
    onLeft(0.3, 0.75, 1.6, 0, 0.8, "text-coral-left"),
    onLeft(1.1, 1.7, 1.6, 0.4, 0.8, "text-glass"),
  ]),
  gable(0, 0, 1.1, 2, 1.6, 0.8, "coral"),
  box(0.35, 1.85, 0, 0.4, 0.4, 0.35, "sun"),
];

const cubeMark: ReadonlyArray<Solid> = [box(0, 0, 0, 1, 1, 1, "coral")];

/** A hub on its own plot of ground. */
const plot = (...things: ReadonlyArray<Solid | ReadonlyArray<Solid>>): ReadonlyArray<Solid> => [
  box(0, 0, -0.3, 4.4, 4.4, 0.3, "ground"),
  ...things.flat(),
];

const hubs: ReadonlyArray<readonly [name: string, fact: string, drawing: ReadonlyArray<Solid>]> = [
  [
    "Quarry Road",
    "The depot. Open 6 to 22.",
    plot(
      box(0.5, 0.6, 0, 3.2, 2.3, 1.3, "wall", [
        onLeft(0.9, 1.7, 2.9, 0, 0.9, "text-road-left"),
        onLeft(2.1, 2.9, 2.9, 0, 0.9, "text-road-left"),
        onRight(3.7, 1, 2.5, 0.5, 0.95, "text-glass"),
      ]),
      box(0.5, 0.6, 1.3, 3.2, 2.3, 0.2, "coral"),
      box(3.2, 3.4, 0, 0.55, 0.55, 0.5, "sun"),
      box(2.5, 3.5, 0, 0.5, 0.5, 0.45, "teal"),
    ),
  ],
  [
    "Mill Lane",
    "Lockers, open all night.",
    plot(
      box(0.7, 0.8, 0, 2.3, 1.9, 1.3, "wall", [
        onLeft(1, 1.5, 2.7, 0, 0.85, "text-teal-left"),
        onLeft(1.9, 2.7, 2.7, 0.45, 0.9, "text-glass"),
      ]),
      gable(0.7, 0.8, 1.3, 2.3, 1.9, 0.9, "coral"),
      fir(3.3, 0.2),
      box(0.4, 3.3, 0, 1.6, 0.5, 0.9, "teal", [
        onLeft(0.5, 0.9, 3.8, 0.1, 0.8, "text-wall"),
        onLeft(1, 1.4, 3.8, 0.1, 0.8, "text-wall"),
        onLeft(1.5, 1.9, 3.8, 0.1, 0.8, "text-wall"),
      ]),
    ),
  ],
  [
    "Station Square",
    "Under the clock.",
    plot(
      box(
        0.4,
        1,
        0,
        3.6,
        1.7,
        1.1,
        "wall",
        range(4).map((arch) =>
          onLeft(0.7 + arch * 0.85, 1.25 + arch * 0.85, 2.7, 0, 0.8, "text-glass"),
        ),
      ),
      box(0.4, 1, 1.1, 3.6, 1.7, 0.16, "teal"),
      box(1.7, 1.3, 1.26, 0.9, 0.9, 1.7, "wall", [
        onLeft(1.9, 2.4, 2.2, 2.2, 2.7, "text-sun-left"),
      ]),
      pyramid(1.6, 1.2, 2.96, 1.1, 0.8, "coral"),
      van(1.2, 3.3),
    ),
  ],
  [
    "Old Tannery",
    "The yard behind the chimney.",
    plot(
      box(0.5, 0.9, 0, 2.6, 2, 1.2, "coral", [
        onLeft(0.8, 1.3, 2.9, 0.4, 0.9, "text-glass"),
        onLeft(1.6, 2.1, 2.9, 0.4, 0.9, "text-glass"),
        onLeft(2.4, 2.9, 2.9, 0, 0.9, "text-road-left"),
      ]),
      box(0.5, 0.9, 1.2, 2.6, 2, 0.16, "wall"),
      box(3.3, 0.6, 0, 0.6, 0.6, 3, "coral"),
      box(3.2, 0.5, 3, 0.8, 0.8, 0.2, "wall"),
      tree(0.5, 3.3),
    ),
  ],
  [
    "Harbour Steps",
    "Beside the crane.",
    plot(
      box(0.5, 0.5, 0, 0.3, 0.3, 3, "road"),
      box(0.5, 0.5, 3, 3.4, 0.3, 0.3, "sun"),
      box(3.3, 0.55, 2.2, 0.12, 0.12, 0.8, "road"),
      container(1.2, 1.4, 0, "teal"),
      container(1.2, 2.7, 0, "coral"),
      container(1.2, 1.4, 1, "wall"),
      box(0.4, 3.2, 0, 0.6, 0.6, 0.5, "sun"),
    ),
  ],
  [
    "Northfield",
    "At the silo, by the fields.",
    plot(
      box(0.8, 0.7, 0, 1.3, 1.3, 2.5, "wall", [onLeft(1.2, 1.7, 2, 0, 0.8, "text-road-left")]),
      pyramid(0.7, 0.6, 2.5, 1.5, 0.7, "teal"),
      box(2.4, 1.4, 0, 1.5, 1.8, 0.9, "teal", [onLeft(2.7, 3.6, 3.2, 0, 0.7, "text-glass")]),
      box(2.4, 1.4, 0.9, 1.5, 1.8, 0.14, "wall"),
      fir(0.3, 3.1),
      fir(1.5, 3.3),
    ),
  ],
];

const step = (number: string, icon: string, title: string, text: string) =>
  `<li class="flex flex-col rounded-xl border border-line bg-surface p-6"><div class="flex h-24 items-end">${icon}</div><p class="mt-5 font-display text-[15px] font-bold text-muted tabular-nums">${number}</p><h3 class="mt-1 font-display text-[24px] leading-tight font-extrabold">${title}</h3><p class="mt-2 text-[16px] leading-relaxed text-muted">${text}</p></li>`;

const hub = (
  name: string,
  rider: string,
  inbound: string,
  out: string,
  next: string,
  load: string,
  late = "",
) =>
  `<tr class="border-t border-line"><th scope="row" class="py-3.5 pr-4 text-left font-medium">${name}<span class="block text-[14px] font-normal text-muted sm:inline sm:pl-2">${rider}</span></th><td class="hidden py-3.5 pr-4 text-right font-display text-[18px] font-bold tabular-nums sm:table-cell">${inbound}</td><td class="py-3.5 pr-4 text-right font-display text-[18px] font-bold tabular-nums">${out}</td><td class="hidden py-3.5 pr-4 md:table-cell"><span class="block h-2 w-28 rounded-full bg-ground"><span class="block h-2 rounded-full ${late === "" ? "bg-teal-left" : "bg-coral-left"} ${load}"></span></span></td><td class="py-3.5 text-right tabular-nums">${late === "" ? next : `<span class="rounded-full bg-coral px-2.5 py-1 text-[14px] font-medium whitespace-nowrap text-coral-ink">${next}<span class="hidden sm:inline">, ${late}</span></span>`}</td></tr>`;

const sample = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="mx-auto flex max-w-[1344px] items-center justify-between gap-6 px-5 py-5 lg:px-8">
    <a class="flex items-center gap-2.5 font-display text-[22px] font-extrabold whitespace-nowrap">${scene(cubeMark, 14, "", "h-8 w-auto")}Fernwood Loop</a>
    <nav class="hidden items-center gap-8 text-[16px] font-medium text-muted md:flex"><a class="text-ink">Send</a><a>Hubs</a><a>For shops</a><a>Track</a></nav>
    <a class="hidden rounded-xl bg-brand px-5 py-2.5 text-[16px] font-medium whitespace-nowrap text-brand-ink sm:block">Book a pickup</a>
  </header>
  <main>
    <section data-name="Hero" class="mx-auto grid max-w-[1344px] items-center gap-8 px-5 pb-4 lg:grid-cols-[400px_1fr] lg:gap-4 lg:px-8">
      <div>
        <p class="inline-block rounded-full bg-coral px-3 py-1 text-[14px] font-medium text-coral-ink">New: the Mill Lane hub is open</p>
        <h1 class="mt-5 font-display text-[44px] leading-[1.02] font-extrabold tracking-[-0.02em] lg:text-[64px]">Across town by six, from one small depot.</h1>
        <p class="mt-5 max-w-md text-[17px] leading-relaxed text-muted">Drop a parcel at the depot or any hub by ten. Fourteen electric vans drive one loop of the city all day, and it is at the door the same evening.</p>
        <p class="mt-7 flex flex-wrap gap-3"><a class="rounded-xl bg-brand px-6 py-3 text-[17px] font-medium text-brand-ink">Book a pickup</a><a class="rounded-xl border border-line bg-surface px-6 py-3 text-[17px] font-medium">Find a hub</a></p>
        <dl class="mt-9 grid grid-cols-3 gap-4 border-t border-line pt-6">
          <div><dd class="font-display text-[34px] leading-none font-extrabold tabular-nums">2,180</dd><dt class="mt-1.5 text-[14px] text-muted">parcels today</dt></div>
          <div><dd class="font-display text-[34px] leading-none font-extrabold tabular-nums">14</dd><dt class="mt-1.5 text-[14px] text-muted">vans on the loop</dt></div>
          <div><dd class="font-display text-[34px] leading-none font-extrabold tabular-nums">96%</dd><dt class="mt-1.5 text-[14px] text-muted">at the door by six</dt></div>
        </dl>
      </div>
      ${scene(town, 30, "The depot with its yard, the office, a stack of containers, vans on two roads and a strip of trees", "w-full h-auto lg:-mr-6")}
    </section>
    <section data-name="Steps" class="mx-auto max-w-[1344px] px-5 py-8 lg:px-8">
      <div class="flex flex-wrap items-end justify-between gap-4"><h2 class="font-display text-[34px] leading-tight font-extrabold tracking-[-0.02em] lg:text-[44px]">How a parcel crosses the city</h2><p class="text-[16px] text-muted">Four stops, about seven hours.</p></div>
      <ol class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        ${step("10:00", scene(crateIcon, 30, "A crate", "h-24 w-auto"), "Drop it by ten", "At the depot on Quarry Road or any of six hubs. No label printer needed: we print it.")}
        ${step("11:30", scene(beltIcon, 26, "Three crates on a belt", "h-24 w-auto"), "Sorted in the yard", "One belt, six chutes, one for each hub. Your parcel is weighed and scanned once.")}
        ${step("13:00", scene(vanIcon, 30, "A van", "h-24 w-auto"), "Once round the loop", "Vans leave every forty minutes and stop at every hub, so nothing waits long.")}
        ${step("18:00", scene(doorIcon, 26, "A house with a parcel at its door", "h-24 w-auto"), "At the door by six", "The last mile is a cargo bike from the nearest hub. You get one message, when it is there.")}
      </ol>
    </section>
    <section data-name="Loop now" class="mx-auto grid max-w-[1344px] gap-4 px-5 py-8 lg:grid-cols-[1fr_380px] lg:px-8">
      <div class="rounded-xl border border-line bg-surface p-6 lg:p-8">
        <div class="flex flex-wrap items-baseline justify-between gap-3"><h2 class="font-display text-[28px] font-extrabold tracking-[-0.02em]">The loop right now</h2><p class="text-[15px] text-muted tabular-nums">Wednesday, 14:20</p></div>
        <table class="mt-5 w-full text-[16px]">
          <thead><tr class="text-[14px] text-muted"><th class="pb-2.5 text-left font-medium">Hub</th><th class="hidden pb-2.5 pr-4 text-right font-medium sm:table-cell">In</th><th class="pb-2.5 pr-4 text-right font-medium">Out</th><th class="hidden pb-2.5 text-left font-medium md:table-cell">Van load</th><th class="pb-2.5 text-right font-medium">Next van</th></tr></thead>
          <tbody>
            ${hub("Quarry Road depot", "Ana", "612", "540", "14:40", "w-[82%]")}
            ${hub("Mill Lane", "Ben", "208", "171", "14:52", "w-[64%]")}
            ${hub("Station Square", "Mira", "344", "290", "15:05", "w-[71%]")}
            ${hub("Old Tannery", "Juno", "187", "122", "15:31", "w-[96%]", "12 min late")}
            ${hub("Harbour Steps", "Ana", "265", "248", "15:20", "w-[45%]")}
            ${hub("Northfield", "Ben", "151", "139", "15:40", "w-[38%]")}
          </tbody>
          <tfoot><tr class="border-t-2 border-ink"><th scope="row" class="pt-3.5 text-left font-medium">All six</th><td class="hidden pt-3.5 pr-4 text-right font-display text-[18px] font-bold tabular-nums sm:table-cell">1,767</td><td class="pt-3.5 pr-4 text-right font-display text-[18px] font-bold tabular-nums">1,510</td><td class="hidden md:table-cell"></td><td class="pt-3.5 text-right text-muted">every 40 min</td></tr></tfoot>
        </table>
      </div>
      <form data-name="Pickup" class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6 lg:p-8">
        <h2 class="font-display text-[28px] font-extrabold tracking-[-0.02em]">Book a pickup</h2>
        <label class="block text-[14px] font-medium">Street and number<input class="mt-1.5 block w-full rounded-xl border border-line bg-paper px-4 py-3 text-[16px] font-normal" value="18 Weaver's Row" /></label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block text-[14px] font-medium">Parcels<input class="mt-1.5 block w-full rounded-xl border border-line bg-paper px-4 py-3 text-[16px] font-normal tabular-nums" value="3" /></label>
          <label class="block text-[14px] font-medium">Window<select class="mt-1.5 block w-full rounded-xl border border-line bg-paper px-4 py-3 text-[16px] font-normal"><option>8 to 10</option><option>10 to 12</option></select></label>
        </div>
        <p class="flex items-baseline justify-between border-t border-line pt-4 text-[16px] text-muted">Three parcels, same day<span class="font-display text-[28px] font-extrabold text-ink tabular-nums">€11.40</span></p>
        <button type="button" class="rounded-xl bg-brand px-6 py-3 text-[17px] font-medium text-brand-ink">Book for tomorrow</button>
        <p class="text-[14px] text-muted">A rider rings once. Not in? It goes to the Mill Lane lockers.</p>
      </form>
    </section>
    <section data-name="Hubs" class="mx-auto max-w-[1344px] px-5 pt-8 pb-12 lg:px-8">
      <div class="flex flex-wrap items-end justify-between gap-4"><h2 class="font-display text-[34px] leading-tight font-extrabold tracking-[-0.02em] lg:text-[44px]">Six hubs, one loop</h2><p class="text-[16px] text-muted">None is more than 900 metres from a door in Fernwood.</p></div>
      <ul class="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
        ${hubs.map(([name, fact, drawing]) => `<li><div class="flex h-44 items-end justify-center">${scene(drawing, 22, name, "h-auto max-h-full w-full max-w-[190px]")}</div><h3 class="mt-3 font-display text-[20px] font-bold">${name}</h3><p class="mt-0.5 text-[15px] text-muted">${fact}</p></li>`).join("")}
      </ul>
    </section>
  </main>
  <footer data-name="Footer" class="border-t border-line"><div class="mx-auto flex max-w-[1344px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[14px] text-muted lg:px-8"><p>Fernwood Loop, Quarry Road depot. Open 6 to 22, every day.</p><p>A co-operative of the city's shops since 2019.</p></div></footer>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
