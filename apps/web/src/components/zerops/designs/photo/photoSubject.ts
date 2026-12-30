/**
 * Select subject's cut-out model, run in the editor's worker on ONNX Runtime Web (MIT): WebGPU
 * where the browser has it, else WebAssembly on one thread (no shared memory: the page is not
 * cross-origin isolated). The runtime and the weights load at the first use and stay.
 */
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";

/**
 * IS-Net, general use (Apache-2.0), its convolution weights kept in 8 bits (44 MB, a quarter of
 * the original; the answer within a thousandth of it): served beside the page, never in git. It
 * reads a 1024 square, each channel brought to −0.5…0.5.
 */
const MODEL = "isnet-general-use-int8.onnx";
export const MODEL_SIDE = 1024;

type Ort = typeof import("onnxruntime-web/webgpu");
type Session = Awaited<ReturnType<Ort["InferenceSession"]["create"]>>;

let session: Promise<{ ort: Ort; session: Session; on: string }> | null = null;

const open = (base: string) =>
  (session ??= (async () => {
    const ort = await import("onnxruntime-web/webgpu");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { wasm: ortWasm };
    // WebGPU where the browser gives an adapter; else WebAssembly.
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
    const gpu = nav.gpu ? (await nav.gpu.requestAdapter()) !== null : false;
    const session = await ort.InferenceSession.create(`${base}photo-models/${MODEL}`, {
      executionProviders: gpu ? ["webgpu"] : ["wasm"],
    });
    return { ort, session, on: gpu ? "webgpu" : "wasm" };
  })());

/**
 * The subject in `rgba` (the layer squeezed to the model's square): 0…1 a pixel, the model's
 * side square. Answers which runtime path ran and how long the model took.
 */
export async function cutOut(
  rgba: Uint8Array,
  base: string,
): Promise<{ matte: Float32Array; side: number; on: string; ms: number }> {
  const { ort, session, on } = await open(base);
  const side = MODEL_SIDE;
  const n = side * side;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) input[c * n + i] = rgba[i * 4 + c]! / 255 - 0.5;
  const name = session.inputNames[0]!;
  const t0 = performance.now();
  const result = await session.run({
    [name]: new ort.Tensor("float32", input, [1, 3, side, side]),
  });
  const ms = performance.now() - t0;
  const raw = result[session.outputNames[0]!]!.data as Float32Array;
  // Brought to 0…1, darkest to lightest, as the model's authors read it.
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < n; i++) {
    lo = Math.min(lo, raw[i]!);
    hi = Math.max(hi, raw[i]!);
  }
  const matte = new Float32Array(n);
  if (hi > lo) for (let i = 0; i < n; i++) matte[i] = (raw[i]! - lo) / (hi - lo);
  return { matte, side, on, ms };
}
