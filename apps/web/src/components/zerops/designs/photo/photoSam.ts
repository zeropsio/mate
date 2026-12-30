/**
 * Segment Anything 2.1 (tiny, Apache-2.0 from Meta), run in the cut-out worker on ONNX Runtime Web:
 * the picture is read once (the image encoder, the slow part), then each press on it is answered
 * from what was read (the prompt decoder, quick). Its 16-bit form (77 MB, the masks as the 32-bit
 * one's): served beside the page, never in git.
 */
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";

type Ort = typeof import("onnxruntime-web/webgpu");
type Session = Awaited<ReturnType<Ort["InferenceSession"]["create"]>>;
type Tensor = InstanceType<Ort["Tensor"]>;

/** The encoder's square, and the decoder's answer (a square of logits). */
export const SAM_SIDE = 1024;
export const SAM_MASK = 256;
const DIR = "photo-models/sam2.1-tiny";
const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

let opened: Promise<{ ort: Ort; encoder: Session; decoder: Session; on: string }> | null = null;

const open = (base: string) =>
  (opened ??= (async () => {
    const ort = await import("onnxruntime-web/webgpu");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { wasm: ortWasm };
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
    const gpu = nav.gpu ? (await nav.gpu.requestAdapter()) !== null : false;
    const session = (name: string) =>
      ort.InferenceSession.create(`${base}${DIR}/${name}.onnx`, {
        executionProviders: gpu ? ["webgpu"] : ["wasm"],
        externalData: [{ path: `${name}.onnx_data`, data: `${base}${DIR}/${name}.onnx_data` }],
      });
    // One after the other: the WebGPU runtime makes one session at a time.
    const encoder = await session("vision_encoder_fp16");
    const decoder = await session("prompt_encoder_mask_decoder_fp16");
    return { ort, encoder, decoder, on: gpu ? "webgpu" : "wasm" };
  })());

/** What the encoder made of the picture, kept for the presses on it. */
export interface Read {
  readonly embeddings: Record<string, Tensor>;
  readonly on: string;
  readonly ms: number;
}

/** The picture read once: `rgba` is the layer squeezed to the encoder's square. */
export async function readPicture(rgba: Uint8Array, base: string): Promise<Read> {
  const { ort, encoder, on } = await open(base);
  const n = SAM_SIDE * SAM_SIDE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) input[c * n + i] = (rgba[i * 4 + c]! / 255 - MEAN[c]!) / STD[c]!;
  const t0 = performance.now();
  const out = await encoder.run({
    pixel_values: new ort.Tensor("float32", input, [1, 3, SAM_SIDE, SAM_SIDE]),
  });
  return { embeddings: out as Record<string, Tensor>, on, ms: performance.now() - t0 };
}

/**
 * The thing under the presses: points on the encoder's square, each taking in or leaving out. The
 * best of the decoder's three answers, 0…1, `SAM_MASK` square.
 */
export async function pick(
  read: Read,
  points: ReadonlyArray<{ readonly x: number; readonly y: number; readonly keep: boolean }>,
  base: string,
): Promise<{ matte: Float32Array; ms: number; score: number }> {
  const { ort, decoder } = await open(base);
  const xy = new Float32Array(points.flatMap((p) => [p.x, p.y]));
  const labels = BigInt64Array.from(points.map((p) => (p.keep ? 1n : 0n)));
  const t0 = performance.now();
  const out = await decoder.run({
    input_points: new ort.Tensor("float32", xy, [1, 1, points.length, 2]),
    input_labels: new ort.Tensor("int64", labels, [1, 1, points.length]),
    input_boxes: new ort.Tensor("float32", new Float32Array(0), [1, 0, 4]),
    "image_embeddings.0": read.embeddings["image_embeddings.0"]!,
    "image_embeddings.1": read.embeddings["image_embeddings.1"]!,
    "image_embeddings.2": read.embeddings["image_embeddings.2"]!,
  });
  const ms = performance.now() - t0;
  const scores = out["iou_scores"]!.data as Float32Array;
  const masks = out["pred_masks"]!.data as Float32Array;
  let best = 0;
  for (let k = 1; k < scores.length; k++) if (scores[k]! > scores[best]!) best = k;
  const n = SAM_MASK * SAM_MASK;
  const matte = new Float32Array(n);
  for (let i = 0; i < n; i++) matte[i] = 1 / (1 + Math.exp(-masks[best * n + i]!));
  return { matte, ms, score: scores[best]! };
}
