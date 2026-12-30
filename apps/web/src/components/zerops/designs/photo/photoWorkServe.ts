// A worker's side of the editor's work: requests answered one at a time, in order, failures said.
import type { WorkReply, WorkRequest } from "./photoWork.ts";

export function serveWork(
  handle: (req: WorkRequest) => Promise<{ reply: WorkReply; transfer: Array<Transferable> }>,
): void {
  const post = (reply: WorkReply, transfer: Array<Transferable>) =>
    (self as unknown as Worker).postMessage(reply, transfer);
  let queue: Promise<void> = Promise.resolve();
  self.addEventListener("message", (e: MessageEvent<WorkRequest>) => {
    const req = e.data;
    queue = queue.then(async () => {
      try {
        const { reply, transfer } = await handle(req);
        post(reply, transfer);
      } catch (error) {
        post({ id: req.id, kind: "failed", error: String(error) }, []);
      }
    });
  });
}

/** The buffers of typed arrays, once each, to hand over without a copy. */
export const buffersOf = (
  ...arrays: ReadonlyArray<{ buffer: ArrayBufferLike } | null | undefined>
) => [...new Set(arrays.flatMap((a) => (a && a.buffer instanceof ArrayBuffer ? [a.buffer] : [])))];
