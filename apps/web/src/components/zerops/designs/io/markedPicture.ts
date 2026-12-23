/**
 * The part of a screen somebody drew over with the Marker, their lines on it: what the Mate looks
 * at when it is asked about a drawing. The screen as an export draws it (`exportFrame.ts`), cut to
 * the drawing and what stands around it, so a long page's words stay readable.
 */
import type { Point } from "@t3tools/shared/design/model";

import { linePath, linesBox } from "../canvas/markerLines";
import type { DesignSession } from "../designSession";
import { drawScreen, pictureScale, rasterize } from "./exportFrame";

/** What is shown over and under the drawing, in the screen's pixels. */
const AROUND = 240;
/** A picture's longest side as every coding agent reads it whole. */
const LONGEST = 2000;
/** The notes' pink, as a picture's notes have it: it is burnt into the pixels, in either theme. */
const INK = "#e5267a";
const HALO = "rgba(255,255,255,.92)";

export async function markedPicture(
  session: DesignSession,
  input: {
    readonly screen: string;
    /** Where the note stands on its screen. */
    readonly at: Point;
    readonly lines: ReadonlyArray<ReadonlyArray<number>>;
  },
): Promise<File> {
  const drawn = await drawScreen(session, input.screen, null);
  const box = linesBox(input.lines);
  const top = Math.max(0, Math.min(input.at.y + box.y - AROUND, drawn.height - 1));
  const bottom = Math.min(
    drawn.height,
    Math.max(top + 1, input.at.y + box.y + box.height + AROUND),
  );
  const scale = pictureScale(drawn, Math.min(2, LONGEST / drawn.width, LONGEST / (bottom - top)));
  const page = await createImageBitmap(await rasterize(drawn, scale, "image/png"));
  const canvas = document.createElement("canvas");
  canvas.width = page.width;
  canvas.height = Math.max(1, Math.round((bottom - top) * scale));
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("This browser cannot draw pictures.");
  context.drawImage(page, 0, -Math.round(top * scale));
  page.close();
  context.scale(scale, scale);
  context.translate(input.at.x, input.at.y - top);
  context.lineCap = "round";
  context.lineJoin = "round";
  // As wide on the picture as on the canvas, however far the screen was drawn down.
  const width = Math.max(3, drawn.width / 360);
  for (const [ink, wide] of [
    [HALO, width * 1.8],
    [INK, width],
  ] as const) {
    context.strokeStyle = ink;
    context.lineWidth = wide;
    for (const line of input.lines) context.stroke(new Path2D(linePath(line)));
  }
  const picture = await new Promise<Blob | null>((made) => canvas.toBlob(made, "image/png"));
  if (picture === null) throw new Error("The picture could not be made.");
  return new File([picture], `${session.screenName(input.screen)}, drawn on.png`, {
    type: "image/png",
  });
}
