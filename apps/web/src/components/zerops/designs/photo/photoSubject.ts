/**
 * Select subject's cut-out model, run in the editor's worker on ONNX Runtime Web (MIT): WebGPU
 * where the browser has it, else WebAssembly on one thread (no shared memory: the page is not
 * cross-origin isolated). The runtime and the weights load at the first use and stay.
 */
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";

export type SubjectModel = "u2netp" | "birefnet-lite";

/** Each model's file (served beside the page, never in git) and the square side it reads. */
const MODELS: Record<SubjectModel, { readonly file: string; readonly side: number }> = {
  u2netp: { file: "u2netp.onnx", side: 320 },
  "birefnet-lite": { file: "birefnet-lite-fp16.onnx", side: 1024 },
};

export const modelSide = (model: SubjectModel) => MODELS[model].side;

type Ort = typeof import("onnxruntime-web/webgpu");
type Session = Awaited<ReturnType<Ort["InferenceSession"]["create"]>>;

const sessions = new Map<SubjectModel, Promise<{ ort: Ort; session: Session; on: string }>>();

const open = (model: SubjectModel, base: string) => {
  let made = sessions.get(model);
  if (!made) {
    made = (async () => {
      const ort = await import("onnxruntime-web/webgpu");
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = { wasm: ortWasm };
      // WebGPU where the browser gives an adapter; else WebAssembly.
      const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
      const gpu = nav.gpu ? (await nav.gpu.requestAdapter()) !== null : false;
      const session = await ort.InferenceSession.create(
        `${base}photo-models/${MODELS[model].file}`,
        {
          executionProviders: gpu ? ["webgpu"] : ["wasm"],
        },
      );
      return { ort, session, on: gpu ? "webgpu" : "wasm" };
    })();
    sessions.set(model, made);
  }
  return made;
};

/** ImageNet's mean and spread, the inputs both models were trained with. */
const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

const toHalf = (v: number) => {
  // float32 → float16 bits, rounded to nearest.
  const f = new Float32Array([v]);
  const x = new Uint32Array(f.buffer)[0]!;
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 127 + 15;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | ((x >>> 13) & 0x3ff);
};
const fromHalf = (h: number) => {
  const e = (h >>> 10) & 0x1f,
    m = h & 0x3ff,
    s = h & 0x8000 ? -1 : 1;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? Number.NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
};

/**
 * The subject in `rgba` (the layer squeezed to the model's square): 0…1 a pixel, the model's
 * side square. Answers which runtime path ran and how long the model took.
 */
export async function cutOut(
  model: SubjectModel,
  rgba: Uint8Array,
  base: string,
): Promise<{ matte: Float32Array; side: number; on: string; ms: number }> {
  const { ort, session, on } = await open(model, base);
  const side = MODELS[model].side;
  const n = side * side;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) input[c * n + i] = (rgba[i * 4 + c]! / 255 - MEAN[c]!) / STD[c]!;
  const name = session.inputNames[0]!;
  const t0 = performance.now();
  let result;
  try {
    result = await session.run({ [name]: new ort.Tensor("float32", input, [1, 3, side, side]) });
  } catch {
    // A half-precision model reads half-precision input.
    const half = new Uint16Array(input.length);
    for (let i = 0; i < input.length; i++) half[i] = toHalf(input[i]!);
    result = await session.run({ [name]: new ort.Tensor("float16", half, [1, 3, side, side]) });
  }
  const ms = performance.now() - t0;
  const out = result[session.outputNames[0]!]!;
  const raw = out.data;
  const values = new Float32Array(n);
  for (let i = 0; i < n; i++)
    values[i] = raw instanceof Uint16Array ? fromHalf(raw[i]!) : Number((raw as Float32Array)[i]);
  // One answers in 0…1 already, the other in logits; both are brought to 0…1, darkest to lightest.
  let lo = Infinity,
    hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const logits = lo < 0 || hi > 1;
  for (let i = 0; i < n; i++) {
    const v = logits ? 1 / (1 + Math.exp(-values[i]!)) : values[i]!;
    values[i] = v;
  }
  if (!logits && hi > lo) for (let i = 0; i < n; i++) values[i] = (values[i]! - lo) / (hi - lo);
  return { matte: values, side, on, ms };
}
