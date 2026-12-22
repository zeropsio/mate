import { expect, it } from "vite-plus/test";
import { drawPictureComposite, type SizedImage } from "./pictureDrawing";

// witness: apps/web/src/lib/pictureDrawing.ts | Math.min(region.h * imageScale, input.image.height - y) → region.h * imageScale
it("WL-PICTUREEDGE: A picture kept smaller than its original is drawn from inside its own whole pixels, also where the scaled region ends a fraction past its edge; breaks: Safari draws nothing and a wide photo reaches the Mate all white", () => {
  const drawn: Array<ReadonlyArray<unknown>> = [];
  const context = { drawImage: (...from: ReadonlyArray<unknown>) => void drawn.push(from) };
  drawPictureComposite(context as unknown as OffscreenCanvasRenderingContext2D, {
    // 4288 x 2848 kept at 2000 px wide: 1328.36 rows, held as 1328.
    image: { width: 2000, height: 1328 } as unknown as SizedImage,
    imageScale: 2000 / 4288,
    crop: { x: 0, y: 0, w: 4288, h: 2848 },
    marks: [],
    width: 2000,
    height: 1328,
    mode: "fit",
    minRadius: 12,
  });
  expect(drawn[0]?.slice(1, 5)).toEqual([0, 0, 2000, 1328]);
});
