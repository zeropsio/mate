/**
 * Pictures written as WebP off the page's own thread: each piece's bitmap copied (the caller keeps
 * its own), handed to one worker, the bytes answered. Encoding a page's picture on the page's
 * thread took 8 to 11 ms a press while somebody nudged; the worker draws and writes it beside the
 * page instead. Where no worker can start, nothing is encoded: what would have been kept is not.
 */
import type { EncodeAsk, EncodePiece, EncodeTold } from "./pictureEncoderWorker";

let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, (picture: Blob | null) => void>();

const encoder = (): Worker | null => {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./pictureEncoderWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event: MessageEvent<EncodeTold>) => {
      waiting.get(event.data.id)?.(event.data.picture);
      waiting.delete(event.data.id);
    });
    worker.addEventListener("error", () => {
      for (const done of waiting.values()) done(null);
      waiting.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
};

/** One canvas of `width` × `height` px, the pieces drawn on its ground, written as WebP. */
export async function encodePicture(input: {
  readonly width: number;
  readonly height: number;
  readonly ground: string | null;
  readonly pieces: ReadonlyArray<EncodePiece>;
}): Promise<Blob | null> {
  const into = encoder();
  if (into === null) return null;
  try {
    // Copies the worker takes over: the stage goes on drawing its own.
    const pieces = await Promise.all(
      input.pieces.map(async (piece) => ({
        ...piece,
        bitmap: await createImageBitmap(piece.bitmap),
      })),
    );
    const id = ++next;
    const ask: EncodeAsk = { id, ...input, pieces };
    return await new Promise<Blob | null>((done) => {
      waiting.set(id, done);
      into.postMessage(
        ask,
        pieces.map((piece) => piece.bitmap),
      );
    });
  } catch {
    return null;
  }
}

/** A picture made at most `width` px wide, written as WebP off the page's thread. */
export function encodedPicture(bitmap: ImageBitmap, width: number): Promise<Blob | null> {
  const scale = Math.min(1, width / bitmap.width);
  const across = Math.max(1, Math.round(bitmap.width * scale));
  const tall = Math.max(1, Math.round(bitmap.height * scale));
  return encodePicture({
    width: across,
    height: tall,
    ground: null,
    pieces: [
      {
        bitmap,
        from: { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
        to: { x: 0, y: 0, width: across, height: tall },
      },
    ],
  });
}
