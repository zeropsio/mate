/**
 * A take's picture as a thumbnail shows it. A page that is mostly empty — an
 * API's JSON, a plain-text page — shown whole at thumbnail size is a white
 * box with a smudge along its top, a take that reads as broken (Nova,
 * 2026-09-26: `/api/time` at 126 × 78). Such a picture is cropped to where
 * its content is, its height filling the frame — a line wider than that is
 * cut at the right, never shrunk until its words are a smudge — and never
 * narrower than a quarter of the page, so the thumbnail shows the text as
 * text. A page with content across it is shown whole.
 */
import { useEffect, useRef, useState } from "react";

interface CropBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A picture whose content covers less of it than this is cropped to the content. */
const SPARSE_AREA = 0.2;
/** The crop is never narrower than this share of the page: text stays text-sized. */
const MIN_CROP_WIDTH = 0.25;
/** How far a pixel's channel may stray from the page's background and still be background. */
const INK_DISTANCE = 40;

/**
 * Where a picture's content is, as a box in its own pixels with the frame's
 * aspect, when the content covers little of it; null for a picture with
 * content across it, or none. `pixels` is RGBA, row by row.
 */
export function sparseCropBox(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  aspect: number,
): CropBox | null {
  if (width === 0 || height === 0) return null;
  // The page's background: the colour most of its corners share.
  const at = (x: number, y: number) => (y * width + x) * 4;
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const background =
    corners.find(
      (corner) =>
        corners.filter((other) =>
          [0, 1, 2].every((channel) => pixels[corner + channel] === pixels[other + channel]),
        ).length >= 2,
    ) ?? corners[0]!;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = at(x, y);
      const ink = [0, 1, 2].some(
        (channel) =>
          Math.abs(pixels[pixel + channel]! - pixels[background + channel]!) > INK_DISTANCE,
      );
      if (!ink) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  const inkWidth = right - left + 1;
  const inkHeight = bottom - top + 1;
  if ((inkWidth * inkHeight) / (width * height) >= SPARSE_AREA) return null;
  // The content's height with a margin, in the frame's shape, at least a
  // quarter of the page wide, from the content's top left, inside the
  // picture. Content wider than that runs on past the frame's right edge.
  const margin = Math.round(width * 0.02);
  const cropWidth = Math.min(
    Math.max(Math.round((inkHeight + margin * 2) * aspect), Math.round(width * MIN_CROP_WIDTH)),
    width,
  );
  const cropHeight = Math.min(Math.round(cropWidth / aspect), height);
  const x = Math.min(Math.max(0, left - margin), width - cropWidth);
  const y = Math.min(Math.max(0, top - margin), height - cropHeight);
  return { x, y, width: cropWidth, height: cropHeight };
}

/** The sample a picture is read at: its content is found on this many pixels across. */
const SAMPLE_WIDTH = 160;

async function cropSparse(src: string, aspect: number): Promise<string> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const sampleWidth = Math.min(SAMPLE_WIDTH, image.naturalWidth);
  const scale = sampleWidth / image.naturalWidth;
  const sampleHeight = Math.max(1, Math.round(image.naturalHeight * scale));
  const sample = document.createElement("canvas");
  sample.width = sampleWidth;
  sample.height = sampleHeight;
  const sampleContext = sample.getContext("2d", { willReadFrequently: true });
  if (sampleContext === null) return src;
  sampleContext.drawImage(image, 0, 0, sampleWidth, sampleHeight);
  const box = sparseCropBox(
    sampleContext.getImageData(0, 0, sampleWidth, sampleHeight).data,
    sampleWidth,
    sampleHeight,
    aspect,
  );
  if (box === null) return src;
  // Drawn from the full picture, at twice a thumbnail's width for dense screens.
  const out = document.createElement("canvas");
  out.width = 320;
  out.height = Math.round(320 / aspect);
  const context = out.getContext("2d");
  if (context === null) return src;
  context.drawImage(
    image,
    box.x / scale,
    box.y / scale,
    box.width / scale,
    box.height / scale,
    0,
    0,
    out.width,
    out.height,
  );
  return out.toDataURL("image/png");
}

/**
 * The picture a take's thumbnail draws: the picture itself, or — once read,
 * for a mostly empty page — its content cropped. Read once per picture.
 */
export function useTakeThumbnail(src: string | undefined, aspect: number): string | undefined {
  const [cropped, setCropped] = useState<{ original: string; src: string } | null>(null);
  useEffect(() => {
    if (src === undefined) return;
    let current = true;
    cropSparse(src, aspect).then(
      (thumbnail) => {
        if (current) setCropped({ original: src, src: thumbnail });
      },
      () => {
        if (current) setCropped({ original: src, src });
      },
    );
    return () => {
      current = false;
    };
  }, [aspect, src]);
  return cropped !== null && cropped.original === src ? cropped.src : src;
}

/**
 * The newest frame of a streamed page that is decoded, for the one picture its frames replace
 * each other in. Each frame is decoded off the page first and only then shown, so the one before
 * it stays painted meanwhile: a picture handed a frame not yet decoded paints nothing until it is,
 * and the ground behind it flashed through between frames. A frame decoded after a newer one is
 * dropped.
 */
export function useDecodedFrame(src: string | undefined): string | undefined {
  const [shown, setShown] = useState<{ readonly src: string; readonly order: number }>();
  const asked = useRef(0);
  useEffect(() => {
    if (src === undefined) return;
    const order = ++asked.current;
    const image = new Image();
    image.src = src;
    image.decode().then(
      () => setShown((held) => (held !== undefined && held.order > order ? held : { src, order })),
      () => {
        // A frame that does not decode is never shown: the one before it stays.
      },
    );
  }, [src]);
  return src === undefined ? undefined : shown?.src;
}
