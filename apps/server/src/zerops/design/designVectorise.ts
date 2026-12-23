/**
 * A picture traced to SVG, on the Mate itself: vtracer (visioncortex, MIT or Apache-2.0) after sharp
 * has made it a PNG no wider or taller than `TRACE_EDGE`, so a photo-sized picture traces in
 * a moment and the drawing it gives stays small enough to stand in a screen's file.
 *
 * @module designVectorise
 */

/** The longest edge a picture is traced at: logos and flat drawings keep their shapes at it. */
const TRACE_EDGE = 1024;

/**
 * How each look traces: flat colours (a logo, an illustration), or one colour (a mark). Tried on
 * flat shapes: curve simplification made straight edges wobble, so it is off.
 */
const LOOKS = {
  // Few colours, near ones merged: a JPEG's fringe of in-between colours joins its shape instead of
  // tracing as a ragged edge of its own (a flat logo: 5 shapes, not 69).
  flat: {
    preset: "poster",
    colorPrecision: 4,
    layerDifference: 48,
    filterSpeckle: 10,
    cornerThreshold: 60,
    optimize: 1,
  },
  bw: { preset: "bw", filterSpeckle: 4, cornerThreshold: 60, optimize: 1 },
} as const;

export type VectoriseLook = keyof typeof LOOKS;

/** sharp loads libvips and vtracer its wasm: first use pays them, not the server start. */
const loadSharp = () => import("sharp").then((module) => module.default);
const loadTracer = () =>
  import("@visioncortex/vtracer").then((module) => ("default" in module ? module.default : module));

export async function vectorise(bytes: Uint8Array, look: VectoriseLook): Promise<string> {
  const sharp = await loadSharp();
  const png = await sharp(bytes)
    .resize(TRACE_EDGE, TRACE_EDGE, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  const tracer = await loadTracer();
  return tracer.convertBuffer(new Uint8Array(png), LOOKS[look]);
}
