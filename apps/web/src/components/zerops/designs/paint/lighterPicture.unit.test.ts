import { expect, it } from "vite-plus/test";

import { keptByKind, SMALL_JPEG_BYTES, storedOf, wayOf } from "../io/lighterPicture.logic";

// witness: apps/web/src/components/zerops/designs/io/lighterPicture.logic.ts | return made < came || drawnDown ? "made" : "came"; → return "made";
it("PNT-LIGHTER: A picture taken in keeps its pixels in fewer bytes: a photograph as WebP, one with transparency or few colours without loss; GIF, SVG, WebP, AVIF and a small JPEG stay as they came, and so does whatever comes out no smaller; breaks: a design whose pictures grow, blur or stop moving as they are taken in", () => {
  expect(keptByKind("image/gif", 9_000_000)).toBe("keep");
  expect(keptByKind("image/svg+xml", 9_000_000)).toBe("keep");
  expect(keptByKind("image/webp", 9_000_000)).toBe("keep");
  expect(keptByKind("image/avif", 9_000_000)).toBe("keep");
  expect(keptByKind("video/mp4", 9_000_000)).toBe("keep");
  expect(keptByKind("image/jpeg", SMALL_JPEG_BYTES)).toBe("keep");
  expect(keptByKind("image/jpeg", SMALL_JPEG_BYTES + 1)).toBeNull();
  expect(keptByKind("image/png", 2_000)).toBeNull();

  expect(wayOf({ transparent: false, colours: 257 })).toBe("lossy");
  expect(wayOf({ transparent: true, colours: 257 })).toBe("lossless");
  expect(wayOf({ transparent: false, colours: 12 })).toBe("lossless");

  expect(storedOf(5_000_000, 900_000, false)).toBe("made");
  expect(storedOf(5_000_000, 5_200_000, false)).toBe("came");
  expect(storedOf(5_000_000, 5_200_000, true)).toBe("made");
  expect(storedOf(5_000_000, null, false)).toBe("came");
});
