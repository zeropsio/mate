// The page's side of the editor's worker (`photo.worker.ts`).
import type { HealInput, HealOutput } from "./photoHeal.logic.ts";
import type { Opened, WriteLayer } from "./photoPsd.logic.ts";
import type { SelectOp, Size } from "./photoSelect.logic.ts";
import type { SubjectModel } from "./photoSubject.ts";

/** How a selection is made, before it meets the one there is. */
export type SelectMake =
  | {
      readonly kind: "wand";
      readonly pixels: Uint8Array;
      readonly layer: Size;
      readonly ox: number;
      readonly oy: number;
      readonly size: Size;
      readonly x: number;
      readonly y: number;
      readonly tolerance: number;
      readonly contiguous: boolean;
    }
  | {
      readonly kind: "lasso";
      readonly points: ReadonlyArray<{ x: number; y: number }>;
      readonly size: Size;
    }
  | { readonly kind: "feather"; readonly radius: number; readonly size: Size }
  | { readonly kind: "invert"; readonly size: Size }
  | { readonly kind: "mask"; readonly mask: Uint8Array };

export interface SubjectInput {
  readonly model: SubjectModel;
  /** The layer squeezed to the model's square. */
  readonly small: Uint8Array;
  /** The layer itself, for the matte step. */
  readonly pixels: Uint8Array;
  readonly w: number;
  readonly h: number;
  /** Where the layer stands in the picture, and the picture's size: the answer is the picture's size. */
  readonly ox: number;
  readonly oy: number;
  readonly size: Size;
  /** Where the page is served from: the weights stand beside it. */
  readonly base: string;
}

export type WorkRequest =
  | { readonly id: number; readonly kind: "heal"; readonly input: HealInput }
  | {
      readonly id: number;
      readonly kind: "select";
      readonly input: {
        readonly was: Uint8Array | null;
        readonly op: SelectOp;
        readonly make: SelectMake;
      };
    }
  | { readonly id: number; readonly kind: "subject"; readonly input: SubjectInput }
  | { readonly id: number; readonly kind: "openPsd"; readonly input: Uint8Array }
  | {
      readonly id: number;
      readonly kind: "writePsd";
      readonly input: {
        readonly w: number;
        readonly h: number;
        readonly layers: ReadonlyArray<WriteLayer>;
        readonly composite: Uint8Array;
      };
    };

export type WorkReply =
  | { readonly id: number; readonly kind: "heal"; readonly out: HealOutput }
  | { readonly id: number; readonly kind: "select"; readonly mask: Uint8Array }
  | {
      readonly id: number;
      readonly kind: "subject";
      /** The subject, a byte a picture pixel. */
      readonly mask: Uint8Array;
      readonly on: string;
      /** The model's own answer, its side square, 0…1. */
      readonly matte: Float32Array;
      readonly modelMs: number;
      readonly matteMs: number;
    }
  | { readonly id: number; readonly kind: "openPsd"; readonly opened: Opened }
  | {
      readonly id: number;
      readonly kind: "writePsd";
      readonly bytes: Uint8Array;
      readonly notes: ReadonlyArray<string>;
    }
  | { readonly id: number; readonly kind: "failed"; readonly error: string };

export interface PhotoWork {
  heal(input: HealInput): Promise<HealOutput>;
  /** The new selection; `was` is handed over (its buffer goes to the worker). */
  select(was: Uint8Array | null, op: SelectOp, make: SelectMake): Promise<Uint8Array>;
  subject(input: SubjectInput): Promise<Extract<WorkReply, { kind: "subject" }>>;
  /** A Photoshop file opened: its layers and what the editor leaves out. */
  openPsd(bytes: Uint8Array): Promise<Opened>;
  writePsd(
    input: Extract<WorkRequest, { kind: "writePsd" }>["input"],
  ): Promise<{ bytes: Uint8Array; notes: ReadonlyArray<string> }>;
  close(): void;
}

export function startPhotoWork(): PhotoWork {
  const worker = new Worker(new URL("./photo.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, { ok: (r: WorkReply) => void; no: (e: Error) => void }>();
  let next = 0;
  // A worker that cannot start or dies answers every request waiting on it with its error.
  worker.addEventListener("error", (e: ErrorEvent) => {
    for (const w of waiting.values()) w.no(new Error(e.message || "The editor's worker stopped"));
    waiting.clear();
  });
  worker.addEventListener("message", (e: MessageEvent<WorkReply>) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (!w) return;
    if (e.data.kind === "failed") w.no(new Error(e.data.error));
    else w.ok(e.data);
  });
  const ask = (req: Omit<WorkRequest, "id">, transfer: Array<Transferable>) =>
    new Promise<WorkReply>((ok, no) => {
      const id = ++next;
      waiting.set(id, { ok, no });
      worker.postMessage({ ...req, id }, transfer);
    });
  const buffers = (...arrays: ReadonlyArray<Uint8Array | null | undefined>) =>
    arrays.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []));
  return {
    heal: async (input) => {
      const r = await ask({ kind: "heal", input }, buffers(input.pixels));
      return (r as Extract<WorkReply, { kind: "heal" }>).out;
    },
    select: async (was, op, make) => {
      const r = await ask(
        { kind: "select", input: { was, op, make } },
        buffers(was, make.kind === "wand" ? make.pixels : make.kind === "mask" ? make.mask : null),
      );
      return (r as Extract<WorkReply, { kind: "select" }>).mask;
    },
    subject: async (input) =>
      (await ask({ kind: "subject", input }, buffers(input.small, input.pixels))) as Extract<
        WorkReply,
        { kind: "subject" }
      >,
    openPsd: async (bytes) =>
      (
        (await ask({ kind: "openPsd", input: bytes }, buffers(bytes))) as Extract<
          WorkReply,
          { kind: "openPsd" }
        >
      ).opened,
    writePsd: async (input) => {
      const r = (await ask(
        { kind: "writePsd", input },
        buffers(input.composite, ...input.layers.flatMap((l) => [l.pixels, l.mask])),
      )) as Extract<WorkReply, { kind: "writePsd" }>;
      return { bytes: r.bytes, notes: r.notes };
    },
    close: () => worker.terminate(),
  };
}
