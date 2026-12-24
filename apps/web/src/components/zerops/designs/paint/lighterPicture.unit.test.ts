import { expect, it } from "vite-plus/test";

import {
  colourSpaceOf,
  keptByKind,
  SMALL_JPEG_BYTES,
  storedOf,
  wayOf,
} from "../io/lighterPicture.logic";

// witness: apps/web/src/components/zerops/designs/io/lighterPicture.logic.ts | return made < came || drawnDown ? "made" : "came"; → return "made";
it("PNT-LIGHTER: A picture taken in keeps its pixels in fewer bytes: a photograph as WebP, a screenshot (many pixels equal to the one beside them), transparency or few colours without loss; GIF, SVG, WebP, AVIF, a small JPEG and a picture in a wider colour space than sRGB stay as they came, and so does whatever comes out no smaller; breaks: a design whose pictures grow, blur, fade or stop moving as they are taken in", () => {
  expect(keptByKind("image/gif", 9_000_000)).toBe("keep");
  expect(keptByKind("image/svg+xml", 9_000_000)).toBe("keep");
  expect(keptByKind("image/webp", 9_000_000)).toBe("keep");
  expect(keptByKind("image/avif", 9_000_000)).toBe("keep");
  expect(keptByKind("video/mp4", 9_000_000)).toBe("keep");
  expect(keptByKind("image/jpeg", SMALL_JPEG_BYTES)).toBe("keep");
  expect(keptByKind("image/jpeg", SMALL_JPEG_BYTES + 1)).toBeNull();
  expect(keptByKind("image/png", 2_000)).toBeNull();

  // A photograph measured 4–37 % equal neighbours, a screenshot 72–97 %.
  expect(wayOf({ transparent: false, colours: 257, equalShare: 0.37 })).toBe("lossy");
  expect(wayOf({ transparent: false, colours: 257, equalShare: 0.72 })).toBe("lossless");
  expect(wayOf({ transparent: true, colours: 257, equalShare: 0.04 })).toBe("lossless");
  expect(wayOf({ transparent: false, colours: 12, equalShare: 0.04 })).toBe("lossless");

  const png = (chunk: string, data: number[]) =>
    Uint8Array.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      0,
      0,
      0,
      13,
      ...[..."IHDR"].map((c) => c.charCodeAt(0)),
      ...Array<number>(17).fill(0),
      0,
      0,
      0,
      data.length,
      ...[...chunk].map((c) => c.charCodeAt(0)),
      ...data,
    ]);
  const named = (name: string) => [...name].map((c) => c.charCodeAt(0)).concat(0, 0);
  expect(colourSpaceOf(png("iCCP", named("Display P3")))).toBe("wide");
  expect(colourSpaceOf(png("iCCP", named("sRGB IEC61966-2.1")))).toBe("srgb");
  expect(colourSpaceOf(png("cICP", [12, 13, 0, 1]))).toBe("wide");
  expect(colourSpaceOf(png("tEXt", named("Title")))).toBe("srgb");

  expect(storedOf(5_000_000, 900_000, false)).toBe("made");
  expect(storedOf(5_000_000, 5_200_000, false)).toBe("came");
  expect(storedOf(5_000_000, 5_200_000, true)).toBe("made");
  expect(storedOf(5_000_000, null, false)).toBe("came");
});
