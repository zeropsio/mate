/**
 * What a font file says of itself, read as the Mate takes the file into a design: its family, its
 * weight and whether it is an italic, from its own tables (`shared/design/fonts.ts` reads them,
 * the one place that does). Here the tables are unpacked: WOFF stores them deflated, WOFF2 in one
 * Brotli stream, which a browser cannot unpack for a page.
 */
import * as NodeZlib from "node:zlib";

import {
  readFontTables,
  sfntTables,
  woff2Tables,
  woffTables,
  type FontNamed,
} from "@t3tools/shared/design/fonts";

const WANTED = new Set(["name", "OS/2", "fvar"]);

/** The font's own name and weight; null for a file that is no font or says nothing of itself. */
export function readFontFile(bytes: Uint8Array): FontNamed | null {
  try {
    const tables = new Map<string, Uint8Array>();
    const plain = sfntTables(bytes);
    const woff = plain === null ? woffTables(bytes) : null;
    const woff2 = plain === null && woff === null ? woff2Tables(bytes) : null;
    for (const [tag, at] of plain ?? []) {
      if (WANTED.has(tag)) tables.set(tag, bytes.subarray(at.offset, at.offset + at.length));
    }
    for (const [tag, at] of woff ?? []) {
      if (!WANTED.has(tag)) continue;
      const stored = bytes.subarray(at.offset, at.offset + at.stored);
      tables.set(tag, at.stored < at.length ? NodeZlib.inflateSync(stored) : stored);
    }
    if (woff2 !== null) {
      const { offset, length } = woff2.packed;
      const data = NodeZlib.brotliDecompressSync(bytes.subarray(offset, offset + length));
      for (const [tag, at] of woff2.tables) {
        if (WANTED.has(tag)) tables.set(tag, data.subarray(at.offset, at.offset + at.length));
      }
    }
    return readFontTables((tag) => tables.get(tag) ?? null);
  } catch {
    // A file cut short or packed wrongly: it says nothing, and is called by its file's name.
    return null;
  }
}
