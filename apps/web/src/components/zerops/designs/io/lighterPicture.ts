/**
 * Every picture taken into a design passes here on its way to the Mate (the session's
 * `putAsset`: a drop, a paste, the Picture menu, a Figma file): the same pixels, fewer bytes
 * (`lighterPicture.logic.ts`), made in a worker so the canvas keeps drawing.
 */
import { keptByKind } from "./lighterPicture.logic";
import type { LighterAsk, LighterTold } from "./lighterPictureWorker";

/** What passed here already (made lighter ahead, while another travelled): never weighed twice. */
const weighed = new WeakSet<File>();

export async function lighterPicture(file: File): Promise<File> {
  if (weighed.has(file)) return file;
  const kept = await made(file);
  weighed.add(kept);
  return kept;
}

async function made(file: File): Promise<File> {
  if (keptByKind(file.type, file.size) === "keep" || typeof Worker === "undefined") return file;
  const worker = new Worker(new URL("./lighterPictureWorker.ts", import.meta.url), {
    type: "module",
  });
  const lighter = await new Promise<Blob | null>((resolve) => {
    worker.addEventListener("message", (event: MessageEvent<LighterTold>) =>
      resolve(event.data.picture),
    );
    worker.addEventListener("error", () => resolve(null));
    worker.postMessage({ picture: file } satisfies LighterAsk);
  });
  worker.terminate();
  if (lighter === null) return file;
  return new File([lighter], file.name.replace(/\.[^.]+$/u, "") + ".webp", { type: "image/webp" });
}
