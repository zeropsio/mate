// The page's side of the editor's worker (`photo.worker.ts`).
import type { HealInput, HealOutput } from "./photoHeal.logic.ts";

export interface PhotoWork {
  heal(input: HealInput): Promise<HealOutput>;
  close(): void;
}

export function startPhotoWork(): PhotoWork {
  const worker = new Worker(new URL("./photo.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (out: HealOutput) => void>();
  let next = 0;
  worker.addEventListener("message", (e: MessageEvent<HealOutput & { readonly id: number }>) => {
    waiting.get(e.data.id)?.(e.data);
    waiting.delete(e.data.id);
  });
  return {
    heal: (input) =>
      new Promise((done) => {
        const id = ++next;
        waiting.set(id, done);
        worker.postMessage({ id, heal: input }, [input.pixels.buffer]);
      }),
    close: () => worker.terminate(),
  };
}
