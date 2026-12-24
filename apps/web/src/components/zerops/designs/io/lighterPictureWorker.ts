/**
 * A picture made lighter off the page's own thread (`lighterPicture.logic.ts`): its colour space
 * read off its first bytes, then the picture read upright (as its EXIF turns it), its
 * transparency, colours and equal neighbours counted, encoded again as WebP; answers the bytes,
 * or null where the picture stays as it came.
 */
import {
  colourSpaceOf,
  FEW_COLOURS,
  PHOTO_QUALITY,
  PICTURE_LONGEST,
  storedOf,
  wayOf,
} from "./lighterPicture.logic";

export interface LighterAsk {
  readonly picture: Blob;
}
export type LighterTold = { readonly picture: Blob | null };

const port = globalThis as unknown as {
  onmessage: ((event: MessageEvent<LighterAsk>) => void) | null;
  postMessage(message: LighterTold): void;
};

/** Whether this browser writes WebP at quality 1 without loss, tried once on a patch of pixels. */
let losslessWritten: Promise<boolean> | null = null;
const writesLossless = () =>
  (losslessWritten ??= (async () => {
    const side = 16;
    const patch = new OffscreenCanvas(side, side);
    const pen = patch.getContext("2d");
    if (!pen) return false;
    const pixels = pen.createImageData(side, side);
    for (let at = 0; at < pixels.data.length; at += 1)
      pixels.data[at] = at % 4 === 3 ? 255 : (at * 97) & 255;
    pen.putImageData(pixels, 0, 0);
    const made = await patch.convertToBlob({ type: "image/webp", quality: 1 });
    if (made.type !== "image/webp") return false;
    const back = new OffscreenCanvas(side, side).getContext("2d");
    if (!back) return false;
    back.drawImage(await createImageBitmap(made), 0, 0);
    const read = back.getImageData(0, 0, side, side).data;
    return read.every((value, at) => value === pixels.data[at]);
  })());

async function lighter(picture: Blob): Promise<Blob | null> {
  if (colourSpaceOf(new Uint8Array(await picture.slice(0, 262144).arrayBuffer())) === "wide")
    return null;
  // Upright as its EXIF says it stands (`imageOrientation` defaults to the image's own).
  const bitmap = await createImageBitmap(picture);
  const longest = Math.max(bitmap.width, bitmap.height);
  const drawnDown = longest > PICTURE_LONGEST;
  const scale = drawnDown ? PICTURE_LONGEST / longest : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext("2d");
  if (!pen) return null;
  pen.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  // What it holds: any pixel not wholly opaque, its colours up to one past few, and how many
  // pixels are equal to the one on their left (a photograph has next to none, an interface most).
  const { data } = pen.getImageData(0, 0, width, height);
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
  let transparent = false;
  let equal = 0;
  const colours = new Set<number>();
  for (let at = 0; at < pixels.length; at += 1) {
    const pixel = pixels[at]!;
    if (pixel >>> 24 !== 255) transparent = true;
    if (at > 0 && pixel === pixels[at - 1]) equal += 1;
    if (colours.size <= FEW_COLOURS) colours.add(pixel & 0xffffff);
  }
  const way = wayOf({ transparent, colours: colours.size, equalShare: equal / pixels.length });
  if (way === "lossless" && !(await writesLossless())) return null;
  // Quality 1 is WebP without loss where `writesLossless` says so.
  const made = await canvas.convertToBlob({
    type: "image/webp",
    quality: way === "lossless" ? 1 : PHOTO_QUALITY,
  });
  // A browser that writes no WebP answers a PNG: no gain.
  const size = made.type === "image/webp" ? made.size : null;
  return storedOf(picture.size, size, drawnDown) === "made" && size !== null ? made : null;
}

port.onmessage = (event) => {
  void lighter(event.data.picture).then(
    (picture) => port.postMessage({ picture }),
    () => port.postMessage({ picture: null }),
  );
};
