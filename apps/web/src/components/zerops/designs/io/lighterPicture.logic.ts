/**
 * How a picture taken into a design is stored: its pixels kept, only its bytes made fewer. A
 * photograph as WebP at a high quality, at its own size (its longest side at most
 * `PICTURE_LONGEST`, beyond which no screen shows it); anything else (transparency, few colours,
 * an interface's screenshot, told by its many pixels equal to the one beside them) without loss,
 * and only where the browser writes WebP without loss. GIF (it may move), SVG (it is a drawing),
 * what is WebP or AVIF already, a small JPEG, and a picture in a colour space wider than sRGB (a
 * phone's P3 photograph: the canvas would fade its reds) stay as they came; whatever comes out
 * no smaller stays as it was.
 */

/** No screen shows more of a picture's side than this; a longer one is drawn down to it. */
export const PICTURE_LONGEST = 4096;
/** A JPEG this small or smaller is already as light as it is worth making it. */
export const SMALL_JPEG_BYTES = 1024 * 1024;
/** At most this many colours, a picture is a drawing's or a screenshot's: kept without loss. */
export const FEW_COLOURS = 256;
/** The WebP quality a photograph is stored at: no difference the eye finds at its own size. */
export const PHOTO_QUALITY = 0.92;
/**
 * The share of pixels equal to the one beside them at or above which a picture is no photograph:
 * photographs measured 4–37 %, interfaces' screenshots (light, dark, a chart, a gradient hero, a
 * photograph inside) 72–97 %; a photograph above it (a dark sky) only goes without loss.
 */
export const DRAWN_EQUAL_SHARE = 0.55;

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
  /** Of its pixels, the share equal to the one on their left. */
  readonly equalShare: number;
}): PictureWay {
  return read.transparent || read.colours <= FEW_COLOURS || read.equalShare >= DRAWN_EQUAL_SHARE
    ? "lossless"
    : "lossy";
}

/** A cICP chunk names its primaries first: 1 is sRGB's (BT.709). */
const SRGB_PRIMARIES = 1;

/**
 * The colour space its file names, from its first bytes: a PNG's `iCCP` (by its profile's name)
 * or `cICP` chunk, a JPEG's ICC profile; "srgb" where it names none or names sRGB.
 */
export function colourSpaceOf(bytes: Uint8Array): "srgb" | "wide" {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(1, 4) === "PNG") {
    for (let at = 8; at + 8 <= bytes.length;) {
      const length =
        ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>>
        0;
      const type = text(at + 4, at + 8);
      if (type === "IDAT" || type === "IEND") break;
      if (type === "cICP") return bytes[at + 8] === SRGB_PRIMARIES ? "srgb" : "wide";
      if (type === "iCCP") {
        const end = bytes.indexOf(0, at + 8);
        return /srgb/iu.test(text(at + 8, end < 0 ? at + 8 : end)) ? "srgb" : "wide";
      }
      at += 12 + length;
    }
    return "srgb";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const head = text(0, Math.min(bytes.length, 65536));
    const icc = head.indexOf("ICC_PROFILE\u0000");
    if (icc < 0) return "srgb";
    return /sRGB|IEC61966/u.test(head.slice(icc, icc + 4096)) ? "srgb" : "wide";
  }
  return "srgb";
}

/** What is stored: the lighter one, else the picture as it came (a larger one is no gain). */
export function storedOf(came: number, made: number | null, drawnDown: boolean): "made" | "came" {
  if (made === null) return "came";
  return made < came || drawnDown ? "made" : "came";
}
