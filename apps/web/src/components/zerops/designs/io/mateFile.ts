/**
 * A whole design out of its project (`Docs.mate`, `design/io/mateFile`), packed from the files its
 * Mate holds: downloaded, or handed to the project it is copied to, whose Mate's list starts a new
 * design from it as if it were dropped there (`bringMate`).
 */
import {
  MATE_FILE_END,
  packDesign,
  standingAlone,
  unpackDesign,
} from "@t3tools/shared/design/io/mateFile";
import type { DesignText } from "@t3tools/shared/design/model";
import { create } from "zustand";

import { designFileBytes } from "../photo/photoKeep";

/** A design as the panel reads it: its texts, and where each picture, film and font loads from. */
interface ReadDesign {
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
}

/** Files asked of the Mate at once. */
const AT_ONCE = 6;

async function wholeOf(design: ReadDesign) {
  const waiting = [...design.assets];
  const assets = new Map<string, Uint8Array>();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
        const [file, { url }] = next;
        assets.set(file, await designFileBytes(url, file));
      }
    }),
  );
  return {
    texts: new Map([...design.files].map(([file, { text }]) => [file, text] as const)),
    assets,
  };
}

/** The design as a file, standing alone: nothing of it left out unsaid, or it is not made. */
export async function makeMateFile(
  name: string,
  design: ReadDesign,
  library: ReadDesign | null,
): Promise<File> {
  const [own, its] = await Promise.all([
    wholeOf(design),
    library === null ? null : wholeOf(library),
  ]);
  const whole = standingAlone(own, its);
  return new File([packDesign(name, whole)], `${name.replace(/[\\/:]+/gu, " ")}${MATE_FILE_END}`);
}

/** What the design in a file is called: a new design's name before its canvas stands. */
export const mateFileName = async (file: File): Promise<string> =>
  unpackDesign(new Uint8Array(await file.arrayBuffer())).name;

/**
 * A design copied to another project: its file, until the list of the Mate it goes to (`to`, its
 * environment's id) takes it.
 */
export const useHandedDesign = create<{
  readonly handed: { readonly to: string; readonly file: File } | null;
  readonly hand: (to: string, file: File) => void;
  /** Once, for the list of the Mate it was handed to. */
  readonly take: (at: string) => File | undefined;
}>()((set, get) => ({
  handed: null,
  hand: (to, file) => set({ handed: { to, file } }),
  take: (at) => {
    const handed = get().handed;
    if (handed?.to !== at) return undefined;
    set({ handed: null });
    return handed.file;
  },
}));
