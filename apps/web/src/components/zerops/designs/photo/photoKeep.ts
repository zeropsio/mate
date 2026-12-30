/**
 * What a photo being edited keeps in this browser until Done, and the browser's own work for it:
 * tiles made into PNG files (the browser's deflate), named by a digest of what they hold; a flat
 * picture made into a WebP. A session is kept in the browser's own private files (OPFS), by
 * design, photo folder and the state it opened, so a tab that dies opens again where it was;
 * nothing of it reaches the design before Done.
 */
import {
  pngFile,
  pngParts,
  pngPixels,
  pngRows,
  readState,
  type PhotoState,
} from "./photoFolder.logic";

/** Which session: the design, the photo's folder in it, and the state it opened (null: a plain picture). */
export interface KeepKey {
  readonly design: string;
  readonly folder: string;
  readonly from: number | null;
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** A digest of `bytes`, 32 hex letters (128 bits): a tile's name, or a cell's mark. */
export const digestOf = async (bytes: Uint8Array) =>
  hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource)).slice(0, 32);

const through = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(
    await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer(),
  );

/** A tile's PNG file from its pixels (RGBA, or grey for a mask). */
export const tilePng = async (pixels: Uint8Array, w: number, h: number, channels: 1 | 4) =>
  pngFile(
    w,
    h,
    channels,
    await through(pngRows(pixels, w, h, channels), new CompressionStream("deflate")),
  );

/** A tile's pixels from its PNG file, as they were put in; null for another file. */
export async function tilePixels(file: Uint8Array) {
  const parts = pngParts(file);
  if (!parts) return null;
  const rows = await through(parts.deflated, new DecompressionStream("deflate"));
  const pixels = pngPixels(rows, parts.w, parts.h, parts.channels);
  return pixels ? { ...parts, pixels } : null;
}

/** A file of the design at the address the page loads it from: its bytes, or why not. */
export async function designFileBytes(address: string, file: string): Promise<Uint8Array> {
  const answer = await fetch(address, { credentials: "omit" });
  if (!answer.ok) throw new Error(`${file} could not be read`);
  return new Uint8Array(await answer.arrayBuffer());
}

/** The flat picture: the photo as it is, a WebP at quality 90. */
export async function flatWebp(pixels: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}

// ── The session, in the browser's private files ─────────────────────────────────────────────────

const sessionDir = async (key: KeepKey, create: boolean) => {
  const root = await navigator.storage.getDirectory();
  const all = await root.getDirectoryHandle("photo-sessions", { create: true });
  const name = await digestOf(
    new TextEncoder().encode(`${key.design}\n${key.folder}\n${String(key.from)}`),
  );
  try {
    return await all.getDirectoryHandle(name, { create });
  } catch {
    return null;
  }
};

const writeFile = async (dir: FileSystemDirectoryHandle, name: string, bytes: Uint8Array) => {
  const file = await dir.getFileHandle(name, { create: true });
  const out = await file.createWritable();
  await out.write(bytes as BufferSource);
  await out.close();
};

const readFile = async (dir: FileSystemDirectoryHandle, name: string) => {
  try {
    return new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer());
  } catch {
    return null;
  }
};

/** A tile kept for the session (its file's last name), written once. */
export async function keepTile(key: KeepKey, file: string, bytes: Uint8Array) {
  const dir = await sessionDir(key, true);
  if (dir) await writeFile(dir, file.slice(file.lastIndexOf("/") + 1), bytes);
}

/** A tile the session kept; null when it holds none of that name. */
export async function keptTile(key: KeepKey, file: string) {
  const dir = await sessionDir(key, false);
  return dir ? readFile(dir, file.slice(file.lastIndexOf("/") + 1)) : null;
}

/** The session's state, after its tiles: what opens again if the tab dies. */
export async function keepState(key: KeepKey, state: PhotoState) {
  const dir = await sessionDir(key, true);
  if (dir) await writeFile(dir, "state.json", new TextEncoder().encode(JSON.stringify(state)));
}

/** The session's state, whole; null where there is none. */
export async function keptState(key: KeepKey): Promise<PhotoState | null> {
  const dir = await sessionDir(key, false);
  const bytes = dir ? await readFile(dir, "state.json") : null;
  if (!bytes) return null;
  try {
    return readState(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/** The session gone, at Done. */
export async function dropKept(key: KeepKey) {
  const root = await navigator.storage.getDirectory();
  const all = await root.getDirectoryHandle("photo-sessions", { create: true });
  const name = await digestOf(
    new TextEncoder().encode(`${key.design}\n${key.folder}\n${String(key.from)}`),
  );
  await all.removeEntry(name, { recursive: true }).catch(() => undefined);
}
