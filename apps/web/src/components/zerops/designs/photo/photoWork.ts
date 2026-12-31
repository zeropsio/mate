// The page's side of the editor's worker (`photo.worker.ts`).
import type { HealInput, HealOutput } from "./photoHeal.logic.ts";
import type { Note, Opened, WriteLayer } from "./photoPsd.logic.ts";
import type { SelectOp, Size } from "./photoSelect.logic.ts";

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
  | { readonly kind: "invert"; readonly size: Size };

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
  | { readonly id: number; readonly kind: "openPsd"; readonly opened: Opened }
  | {
      readonly id: number;
      readonly kind: "writePsd";
      readonly bytes: Uint8Array;
      readonly notes: ReadonlyArray<Note>;
    }
  | { readonly id: number; readonly kind: "failed"; readonly error: string };

export interface PhotoWork {
  heal(input: HealInput): Promise<HealOutput>;
  /** The new selection; `was` is handed over (its buffer goes to the worker). */
  select(was: Uint8Array | null, op: SelectOp, make: SelectMake): Promise<Uint8Array>;
  /** A Photoshop file opened: its layers and what the editor leaves out. */
  openPsd(bytes: Uint8Array): Promise<Opened>;
  writePsd(
    input: Extract<WorkRequest, { kind: "writePsd" }>["input"],
  ): Promise<{ bytes: Uint8Array; notes: ReadonlyArray<Note> }>;
  close(): void;
}

/** One worker, started at its first request; requests to it are answered in order. */
function lane(start: () => Worker) {
  let worker: Worker | null = null;
  const waiting = new Map<number, { ok: (r: WorkReply) => void; no: (e: Error) => void }>();
  let next = 0;
  const up = () => {
    if (worker) return worker;
    const w = start();
    // A worker that cannot start or dies answers every request waiting on it with its error.
    w.addEventListener("error", (e: ErrorEvent) => {
      for (const one of waiting.values())
        one.no(new Error(e.message || "The editor's worker stopped"));
      waiting.clear();
    });
    w.addEventListener("message", (e: MessageEvent<WorkReply>) => {
      const one = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (!one) return;
      if (e.data.kind === "failed") one.no(new Error(e.data.error));
      else one.ok(e.data);
    });
    worker = w;
    return w;
  };
  return {
    ask: (req: Omit<WorkRequest, "id">, transfer: Array<Transferable>) =>
      new Promise<WorkReply>((ok, no) => {
        const id = ++next;
        waiting.set(id, { ok, no });
        up().postMessage({ ...req, id }, transfer);
      }),
    close: () => worker?.terminate(),
  };
}

export function startPhotoWork(): PhotoWork {
  // Two workers: the heavy library (ag-psd) loads only when first needed.
  const base = lane(
    () => new Worker(new URL("./photo.worker.ts", import.meta.url), { type: "module" }),
  );
  const psd = lane(
    () => new Worker(new URL("./photoPsd.worker.ts", import.meta.url), { type: "module" }),
  );
  const buffers = (...arrays: ReadonlyArray<Uint8Array | null | undefined>) =>
    arrays.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []));
  return {
    heal: async (input) => {
      const r = await base.ask({ kind: "heal", input }, buffers(input.pixels));
      return (r as Extract<WorkReply, { kind: "heal" }>).out;
    },
    select: async (was, op, make) => {
      const r = await base.ask(
        { kind: "select", input: { was, op, make } },
        buffers(was, make.kind === "wand" ? make.pixels : null),
      );
      return (r as Extract<WorkReply, { kind: "select" }>).mask;
    },
    openPsd: async (bytes) =>
      (
        (await psd.ask({ kind: "openPsd", input: bytes }, buffers(bytes))) as Extract<
          WorkReply,
          { kind: "openPsd" }
        >
      ).opened,
    writePsd: async (input) => {
      const r = (await psd.ask(
        { kind: "writePsd", input },
        buffers(input.composite, ...input.layers.flatMap((l) => [l.pixels, l.mask])),
      )) as Extract<WorkReply, { kind: "writePsd" }>;
      return { bytes: r.bytes, notes: r.notes };
    },
    close: () => {
      base.close();
      psd.close();
    },
  };
}
