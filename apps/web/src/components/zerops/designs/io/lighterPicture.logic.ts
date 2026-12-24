/**
 * How a picture taken into a design is stored: its pixels kept, only its bytes made fewer. A
 * photograph without transparency as WebP at a high quality, at its own size (its longest side at
 * most `PICTURE_LONGEST`, beyond which no screen shows it); one with transparency or few colours
 * without loss. GIF (it may move), SVG (it is a drawing), what is WebP or AVIF already and a small
 * JPEG stay as they are; whatever comes out no smaller stays as it was.
 */

/** No screen shows more of a picture's side than this; a longer one is drawn down to it. */
export const PICTURE_LONGEST = 4096;
/** A JPEG this small or smaller is already as light as it is worth making it. */
export const SMALL_JPEG_BYTES = 1024 * 1024;
/** At most this many colours, a picture is a drawing's or a screenshot's: kept without loss. */
export const FEW_COLOURS = 256;
/** The WebP quality a photograph is stored at: no difference the eye finds at its own size. */
export const PHOTO_QUALITY = 0.92;

export type PictureWay = "keep" | "lossless" | "lossy";

/** Before it is read: what its kind and weight decide alone ("keep"), else null. */
export function keptByKind(type: string, bytes: number): "keep" | null {
  if (!/^image\/(?:png|jpeg|bmp|tiff|x-icon)$/u.test(type)) return "keep";
  return type === "image/jpeg" && bytes <= SMALL_JPEG_BYTES ? "keep" : null;
}

/** Once read: how it is made lighter, by what it holds. */
export function wayOf(read: {
  readonly transparent: boolean;
  readonly colours: number;
}): PictureWay {
  return read.transparent || read.colours <= FEW_COLOURS ? "lossless" : "lossy";
}

/** What is stored: the lighter one, else the picture as it came (a larger one is no gain). */
export function storedOf(came: number, made: number | null, drawnDown: boolean): "made" | "came" {
  if (made === null) return "came";
  return made < came || drawnDown ? "made" : "came";
}
