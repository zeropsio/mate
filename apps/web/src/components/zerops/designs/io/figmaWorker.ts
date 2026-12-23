/**
 * Figma read and turned into design files off the page's own thread: a large file takes seconds
 * and the canvas keeps drawing meanwhile. Asked once, it tells how far it is (its components, then
 * its screens) and answers the design files, or why it could not.
 */
import {
  figmaToDesign,
  readFigFile,
  readFigmaClipboard,
  type FigmaImport,
} from "@t3tools/shared/design/io/figma";
import { failureWords } from "@t3tools/shared/failureWords";

export type FigmaAsk =
  | { readonly kind: "file"; readonly bytes: ArrayBuffer; readonly taken: ReadonlyArray<string> }
  | { readonly kind: "clipboard"; readonly html: string; readonly taken: ReadonlyArray<string> };

export type FigmaTold =
  | {
      readonly kind: "progress";
      readonly stage: "components" | "screens";
      readonly done: number;
      readonly total: number;
    }
  | { readonly kind: "done"; readonly design: FigmaImport }
  | { readonly kind: "failed"; readonly message: string };

const port = globalThis as unknown as {
  onmessage: ((event: MessageEvent<FigmaAsk>) => void) | null;
  postMessage(message: FigmaTold): void;
};

port.onmessage = (event) => {
  const ask = event.data;
  try {
    const document =
      ask.kind === "file" ? readFigFile(new Uint8Array(ask.bytes)) : readFigmaClipboard(ask.html);
    if (document === null) {
      port.postMessage({ kind: "failed", message: "That Figma copy could not be read." });
      return;
    }
    const taken = new Set(ask.taken);
    const design = figmaToDesign(
      document,
      (file) => taken.has(file),
      (stage, done, total) => port.postMessage({ kind: "progress", stage, done, total }),
    );
    port.postMessage({ kind: "done", design });
  } catch (error) {
    port.postMessage({
      kind: "failed",
      message: failureWords(error, "That Figma file could not be read."),
    });
  }
};
