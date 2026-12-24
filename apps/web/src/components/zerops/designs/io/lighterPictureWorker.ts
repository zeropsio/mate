/**
 * A picture made lighter off the page's own thread (`lighterPicture.logic.ts`): read, its
 * transparency and colours counted, encoded again as WebP; answers the bytes, or null where the
 * picture stays as it came.
 */
import {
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

async function lighter(picture: Blob): Promise<Blob | null> {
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
  // What it holds: any pixel not wholly opaque, and its colours up to one past few.
  const { data } = pen.getImageData(0, 0, width, height);
  let transparent = false;
  const colours = new Set<number>();
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3]! < 255) transparent = true;
    if (colours.size <= FEW_COLOURS)
      colours.add((data[at]! << 16) | (data[at + 1]! << 8) | data[at + 2]!);
    if (transparent && colours.size > FEW_COLOURS) break;
  }
  const way = wayOf({ transparent, colours: colours.size });
  // Quality 1 is WebP without loss.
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
