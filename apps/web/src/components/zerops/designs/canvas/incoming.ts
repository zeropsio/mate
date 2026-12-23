/**
 * What arrives on the canvas from elsewhere, a paste or a drop, offered first to whoever reads
 * such things (`takeIncoming`: SVG, a web page's HTML, pictures, a Figma file); what nobody takes
 * the canvas puts in as it is (`useCanvasHands`). What arrived is read at once into plain data:
 * a browser's own transfer object empties as its event ends.
 */
import type { NodeId, Point } from "@t3tools/shared/design/model";

import type { DesignSessionStore } from "../designSession";

/** A paste or a drop as it arrived: its files, and every kind of words it carried. */
export interface IncomingTransfer {
  readonly files: ReadonlyArray<File>;
  /** By its kind: `text/html`, `text/plain`, `text/uri-list`, `image/svg+xml`… */
  readonly words: Readonly<Record<string, string>>;
}

export interface Incoming {
  readonly kind: "paste" | "drop";
  readonly transfer: IncomingTransfer;
  /**
   * Where it lands in a screen: a parent and a gap among its children as they stand. Null on the
   * canvas's own ground, where a whole page or a frame of another tool becomes a screen.
   */
  readonly place: {
    readonly screen: string;
    readonly parent: NodeId;
    readonly index: number;
  } | null;
  /** The world point it was dropped at, or the view's middle for a paste. */
  readonly at: Point;
}

/**
 * Whether a file is a picture a page shows as it is: by its name first, since some browsers hand
 * a dropped file over without saying what it is, then by what the browser names it.
 */
export const isPictureFile = (file: { readonly name: string; readonly type: string }): boolean =>
  /\.(?:png|jpe?g|gif|webp|avif)$/iu.test(file.name) ||
  (file.type.startsWith("image/") && file.type !== "image/svg+xml");

/** Takes what arrived and answers true, or leaves it to the next and answers false. */
export type IncomingTaker = (store: DesignSessionStore, incoming: Incoming) => boolean;

const takers = new Set<IncomingTaker>();

/** Offers the canvas's pastes and drops to `taker` until the answered function is called. */
export function takeIncoming(taker: IncomingTaker): () => void {
  takers.add(taker);
  return () => {
    takers.delete(taker);
  };
}

/** The first taker that takes it; false when none does. */
export function offerIncoming(store: DesignSessionStore, incoming: Incoming): boolean {
  for (const taker of takers) if (taker(store, incoming)) return true;
  return false;
}

/** A browser's transfer read whole, while its event lasts. */
export function readTransfer(transfer: DataTransfer | null): IncomingTransfer {
  if (!transfer) return { files: [], words: {} };
  const words: Record<string, string> = {};
  for (const type of transfer.types) {
    if (type === "Files") continue;
    const value = transfer.getData(type);
    if (value !== "") words[type] = value;
  }
  return { files: Array.from(transfer.files), words };
}
