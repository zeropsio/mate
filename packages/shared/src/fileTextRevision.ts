import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Names a file's text for a save that may replace only the text it was typed over. The Mate names
 * the bytes on disk without decoding them: a text file's bytes, its BOM left out, are the UTF-8 of
 * the text its read gave. Not `crypto.subtle`: a browser on a plain-http origin has none.
 */
export function fileTextRevision(text: string | Uint8Array): string {
  return bytesToHex(sha256(typeof text === "string" ? utf8ToBytes(text) : text));
}
