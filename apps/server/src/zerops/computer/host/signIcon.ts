/**
 * The sign's picture: the Mate mark with a computer behind it, and a warning over the computer while one
 * waits for its person's yes. Both systems draw the same outlines, on whole points and pixels.
 *
 * @module computer/host/signIcon
 */
import { MATE_MARK, SERVICE_STATUS_TONES } from "@t3tools/shared/brand";

/** An outline within another cuts a hole in it. */
export interface SignShape {
  readonly color: string;
  readonly outlines: ReadonlyArray<ReadonlyArray<number>>;
}
export interface SignPicture {
  readonly width: number;
  readonly height: number;
  readonly shapes: ReadonlyArray<SignShape>;
}

/** Readable on a light taskbar and on a dark one. */
const COMPUTER = "#7d858c";
const WARNING = SERVICE_STATUS_TONES.attention.light.dot;
const INK = MATE_MARK.eyes.light;
/** The menu bar colours its picture itself. */
const BAR = "#000000";

const ARC_STEPS = 6;
const near = (value: number) => Math.round(value * 1000) / 1000;

/** The corners of a path of M, L, H, V, Z and round, small, clockwise A. */
export const outlinesOf = (path: string, scale = 1, left = 0, top = 0) => {
  const outlines: Array<Array<number>> = [];
  let x = 0;
  let y = 0;
  const to = (nextX: number, nextY: number) => {
    x = nextX;
    y = nextY;
    outlines.at(-1)?.push(near(left + x * scale), near(top + y * scale));
  };
  for (const [, act = "", rest = ""] of path.matchAll(/([A-Z])([^A-Z]*)/gu)) {
    const [a = 0, b = 0, , , , endX = 0, endY = 0] = rest.trim().split(/[ ,]+/u).map(Number);
    if (act === "M") outlines.push([]);
    if (act === "M" || act === "L") to(a, b);
    if (act === "H") to(a, y);
    if (act === "V") to(x, a);
    if (act !== "A") continue;
    const [alongX, alongY] = [(endX - x) / 2, (endY - y) / 2];
    const half = Math.hypot(alongX, alongY);
    const away = Math.sqrt(Math.max(0, a * a - half * half)) / half;
    const [midX, midY] = [x + alongX - alongY * away, y + alongY + alongX * away];
    const from = Math.atan2(y - midY, x - midX);
    const turn = 2 * Math.asin(Math.min(1, half / a));
    for (let step = 1; step < ARC_STEPS; step++) {
      const angle = from + (turn * step) / ARC_STEPS;
      to(midX + a * Math.cos(angle), midY + a * Math.sin(angle));
    }
    to(endX, endY);
  }
  return outlines;
};

/** The mark without the margin of its box. */
const MARK = { left: 0.46, top: 0.44, width: 42.28, height: 50.49 } as const;
const markHeight = (width: number) => (width * MARK.height) / MARK.width;

const mark = (color: string, width: number, left: number, top: number): SignShape => {
  const { eyeXs, eyeY, eyeWidth, eyeHeight, paths } = MATE_MARK;
  const round = eyeWidth / 2;
  const eyes = eyeXs.map(
    (x) =>
      `M${x},${eyeY + round} A${round},${round} 0 0 1 ${x + eyeWidth},${eyeY + round} ` +
      `V${eyeY + eyeHeight - round} A${round},${round} 0 0 1 ${x},${eyeY + eyeHeight - round} Z`,
  );
  const scale = width / MARK.width;
  return {
    color,
    outlines: [...paths, ...eyes].flatMap((path) =>
      outlinesOf(path, scale, left - MARK.left * scale, top - MARK.top * scale),
    ),
  };
};
const box = (left: number, top: number, right: number, bottom: number) =>
  `M${left},${top} H${right} V${bottom} H${left} Z`;
const shape = (color: string, ...paths: ReadonlyArray<string>): SignShape => ({
  color,
  outlines: paths.flatMap((path) => outlinesOf(path)),
});

export const macPicture = (closed: boolean): SignPicture => ({
  width: 31,
  height: 18,
  shapes: [
    mark(BAR, 14, 0, (18 - markHeight(14)) / 2),
    ...(closed
      ? [
          shape(BAR, "M15,2 H29 A2,2 0 0 1 31,4 V8 H29 V4 H15 Z"),
          shape(BAR, box(15, 11, 20, 13)),
          shape(BAR, "M25,7 H26 L31,17 H20 Z", box(25, 10, 26, 13), box(25, 14, 26, 15)),
        ]
      : [
          shape(BAR, "M15,2 H29 A2,2 0 0 1 31,4 V11 A2,2 0 0 1 29,13 H15 V11 H29 V4 H15 Z"),
          shape(BAR, box(20, 13, 22, 15)),
          shape(BAR, box(16, 15, 26, 17)),
        ]),
  ],
});

/** At 16 pixels the mark leaves too little beside it, so there the screen stands behind all of it. */
const windowsPicture = (size: number, closed: boolean): SignPicture => {
  const line = size < 24 ? 1 : size < 40 ? 2 : 3;
  const width = Math.round(size * 0.64);
  const top = size - markHeight(width);
  const shoulder = Math.floor(top + markHeight(width) * 0.13 - line);
  const beside = width + line;
  const screen = Math.round(size * 0.66);
  const corner = `M0,${shoulder} V0 H${size}`;
  const back = `V${line} H${line} V${shoulder} Z`;
  const drawn = mark(MATE_MARK.color, width, 0, top);
  if (closed) {
    const wide = Math.round(size / 2) + (size < 24 ? 1 : 0);
    const peak = size - wide + 1;
    const middle = size - wide / 2;
    const thick = wide % 2 === 0 ? 2 : line === 1 ? 1 : 3;
    const [from, to] = [middle - thick / 2, middle + thick / 2];
    const dot = size - line - 1;
    return {
      width: size,
      height: size,
      shapes: [
        shape(COMPUTER, `${corner} V${peak - line} H${size - line} ${back}`),
        drawn,
        shape(WARNING, `M${middle},${peak} L${size},${size} H${size - wide} Z`),
        shape(
          INK,
          box(from, peak + Math.round(wide * 0.3), to, dot - 1),
          box(from, dot, to, size - 1),
        ),
      ],
    };
  }
  const foot = screen + Math.max(1, Math.round(size * 0.09));
  const end = (size - beside - line) % 2 === 0 ? size : size - 1;
  const neck = (beside + end - line) / 2;
  return {
    width: size,
    height: size,
    shapes: [
      shape(COMPUTER, `${corner} V${screen} H${beside} V${screen - line} H${size - line} ${back}`),
      shape(COMPUTER, box(neck, screen, neck + line, foot)),
      shape(COMPUTER, box(beside, foot, end, foot + line)),
      drawn,
    ],
  };
};

/** What the tray draws at 100, 125, 150, 200, 250 and 300 %, the smallest first. */
export const WINDOWS_PICTURES = [16, 20, 24, 32, 40, 48].map((size) => ({
  size,
  usual: windowsPicture(size, false),
  waits: windowsPicture(size, true),
}));
