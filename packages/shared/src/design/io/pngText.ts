/**
 * A PNG's own words: a `tEXt` chunk put in before its end and read back by its keyword. A picture of
 * a page carries its elements' boxes this way (`elementBoxes.ts`), so the picture is the one file
 * that knows where its parts stand, wherever it is copied.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > 8 && SIGNATURE.every((byte, index) => bytes[index] === byte);

const latin1 = (text: string): Uint8Array =>
  Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

/** Each chunk of a PNG: its type, where its data starts, and its length. */
function* chunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + length > bytes.length) return;
    yield { type, start: at, data: at + 8, length };
    at += 12 + length;
  }
}

/**
 * The PNG with `text` under `keyword` before its end; the bytes as they were where they are no PNG.
 * The text is written as UTF-8 escaped to Latin-1 (`encodeURIComponent`), which `tEXt` holds.
 */
export function withPngText(bytes: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!isPng(bytes)) return bytes;
  const end = [...chunks(bytes)].find((chunk) => chunk.type === "IEND");
  if (end === undefined) return bytes;
  const body = latin1(`tEXt${keyword}\u0000${encodeURIComponent(text)}`);
  const chunk = new Uint8Array(body.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.length - 4);
  chunk.set(body, 4);
  view.setUint32(body.length + 4, crc32(body));
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, end.start), 0);
  out.set(chunk, end.start);
  out.set(bytes.subarray(end.start), end.start + chunk.length);
  return out;
}

/** The text a PNG carries under `keyword`, or null. */
export function pngText(bytes: Uint8Array, keyword: string): string | null {
  if (!isPng(bytes)) return null;
  for (const chunk of chunks(bytes)) {
    if (chunk.type !== "tEXt") continue;
    // A long page's text is hundreds of kilobytes: decoded whole, never spread into one call.
    const data = new TextDecoder().decode(bytes.subarray(chunk.data, chunk.data + chunk.length));
    const split = data.indexOf("\u0000");
    if (split < 0 || data.slice(0, split) !== keyword) continue;
    try {
      return decodeURIComponent(data.slice(split + 1));
    } catch {
      return null;
    }
  }
  return null;
}

/** A PNG's width and height from its header, or null. */
export function pngSize(
  bytes: Uint8Array,
): { readonly width: number; readonly height: number } | null {
  if (!isPng(bytes) || bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
