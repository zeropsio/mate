import { expect, it } from "@effect/vitest";
import { MATE_MARK } from "@t3tools/shared/brand";

import { macPicture, outlinesOf, WINDOWS_PICTURES, type SignPicture } from "./signIcon.ts";
import { WINDOWS_SIGN } from "./signWindows.ts";

const boundsOf = (outlines: ReadonlyArray<ReadonlyArray<number>>) => {
  const all = outlines.flat();
  const xs = all.filter((_, at) => at % 2 === 0);
  const ys = all.filter((_, at) => at % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
};
const markOf = (picture: SignPicture) => picture.shapes.find((one) => one.outlines.length === 4);
const pictures = [
  macPicture(false),
  macPicture(true),
  ...WINDOWS_PICTURES.flatMap(({ usual, waits }) => [usual, waits]),
];

// witness: apps/server/src/zerops/computer/host/signIcon.ts | from + (turn * step) → from - (turn * step)
it("YS-SIGNMARK: The sign carries the whole Mate mark in its own proportions, the same one while a computer waits; breaks: the person cannot tell the sign is Mate's", () => {
  const [left, top, right, bottom] = boundsOf(outlinesOf(MATE_MARK.silhouette));
  expect([left, right]).toEqual([0.46, 42.74]);
  expect(top).toBeCloseTo(0.44, 1);
  expect(bottom).toBeCloseTo(50.93, 1);
  for (const picture of pictures) {
    const bounds = boundsOf(markOf(picture)?.outlines ?? []);
    expect((bounds[3] - bounds[1]) / (bounds[2] - bounds[0])).toBeCloseTo(
      (bottom - top) / (right - left),
      2,
    );
    const [x, y, endX, endY] = boundsOf(picture.shapes.flatMap((one) => one.outlines));
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(endX).toBeLessThanOrEqual(picture.width);
    expect(endY).toBeLessThanOrEqual(picture.height + 0.02);
  }
  expect(markOf(macPicture(true))).toEqual(markOf(macPicture(false)));
});

// witness: apps/server/src/zerops/computer/host/signIcon.ts | const end = (size - beside - line) % 2 === 0 ? size : size - 1; → const end = size;
it("YS-SIGNSHARP: The computer's lines lie on whole pixels at every scale, and the picture reaches Windows as plain text; breaks: a blurred sign, or none", () => {
  for (const { usual } of WINDOWS_PICTURES) {
    const computer = usual.shapes.filter((one) => one !== markOf(usual));
    expect(computer.flatMap((one) => one.outlines.flat()).filter((at) => at % 1 !== 0)).toEqual([]);
  }
  expect(WINDOWS_SIGN).toMatch(/^[\x09\x0a\x20-\x7e]*$/u);
  expect(WINDOWS_SIGN).toContain(JSON.stringify(WINDOWS_PICTURES));
});
