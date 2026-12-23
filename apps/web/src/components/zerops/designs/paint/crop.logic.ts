/**
 * A picture cropped in place: it is scaled inside its own box around a point and clipped back to
 * that box, so the file and the box stay as they are and the crop is three CSS values any browser
 * draws (`scale`, `transform-origin`, `clip-path: inset(…)`) with the picture covering its box.
 */

export interface Crop {
  /** How much larger than its box the picture is drawn: 1 shows it whole. */
  readonly zoom: number;
  /** The point it is scaled around, 0–1 of the box from its top left: what stays in view. */
  readonly x: number;
  readonly y: number;
}

export const NO_CROP: Crop = { zoom: 1, x: 0.5, y: 0.5 };
/** The most a picture is drawn larger than its box. */
export const MAX_CROP_ZOOM = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const percent = (value: number) => `${round(value * 100, 2)}%`;

/** A picture's crop from its computed `scale` and `transform-origin` and its box; null for none. */
export function readCrop(
  scale: string | undefined,
  origin: string | undefined,
  box: { readonly width: number; readonly height: number },
): Crop | null {
  const zoom = Number.parseFloat(scale ?? "");
  if (!Number.isFinite(zoom) || zoom <= 1.0005) return null;
  const [ox = "50%", oy = "50%"] = (origin ?? "").trim().split(/\s+/u);
  const fraction = (value: string, size: number) =>
    value.endsWith("%")
      ? Number.parseFloat(value) / 100
      : size > 0
        ? Number.parseFloat(value) / size
        : 0.5;
  return {
    zoom,
    x: clamp(fraction(ox, box.width), 0, 1),
    y: clamp(fraction(oy, box.height), 0, 1),
  };
}

/**
 * The CSS of a crop; null takes it away and the picture fills its box again. `radius` is the box's
 * corner radius in px: the clip keeps it, drawn before the scale, so it is divided by the zoom.
 */
export function writeCrop(crop: Crop | null, radius = 0): Record<string, string | null> {
  if (crop === null || crop.zoom <= 1.0005) {
    return { scale: null, "transform-origin": null, "clip-path": null };
  }
  const zoom = clamp(crop.zoom, 1, MAX_CROP_ZOOM);
  const x = clamp(crop.x, 0, 1);
  const y = clamp(crop.y, 0, 1);
  // The clip is drawn before the scale: in the picture's own pixels the box is this much of it.
  const keep = 1 - 1 / zoom;
  return {
    "object-fit": "cover",
    scale: String(round(zoom)),
    "transform-origin": `${percent(x)} ${percent(y)}`,
    "clip-path": `inset(${percent(y * keep)} ${percent((1 - x) * keep)} ${percent((1 - y) * keep)} ${percent(x * keep)}${
      radius > 0 ? ` round ${round(radius / zoom, 2)}px` : ""
    })`,
  };
}

/** Where the whole picture stands, scaled, in its box's own pixels: what the crop's frame shows. */
export function cropExtent(crop: Crop, box: { readonly width: number; readonly height: number }) {
  return {
    x: crop.x * box.width * (1 - crop.zoom),
    y: crop.y * box.height * (1 - crop.zoom),
    width: box.width * crop.zoom,
    height: box.height * crop.zoom,
  };
}

/** The crop with the whole picture moved to put its top left at `left`, `top` (box pixels). */
export function cropMovedTo(
  crop: Crop,
  box: { readonly width: number; readonly height: number },
  left: number,
  top: number,
): Crop {
  if (crop.zoom <= 1) return crop;
  return {
    ...crop,
    x: clamp(left / (box.width * (1 - crop.zoom)), 0, 1),
    y: clamp(top / (box.height * (1 - crop.zoom)), 0, 1),
  };
}

/**
 * The crop with the picture drawn `width` box pixels wide, its top left kept where it stands as
 * far as the box allows.
 */
export function cropSizedTo(
  crop: Crop,
  box: { readonly width: number; readonly height: number },
  width: number,
): Crop {
  const zoom = clamp(width / Math.max(1, box.width), 1, MAX_CROP_ZOOM);
  const extent = cropExtent(crop, box);
  return cropMovedTo({ ...crop, zoom }, box, extent.x, extent.y);
}
