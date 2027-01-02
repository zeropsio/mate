/**
 * The pasted files of cropped or marked pictures in the drafts, kept in this browser beside the
 * draft store, which alone writes, reads and sweeps them: too large for the entries the drafts
 * stand in, they are named by the picture's id under the account that pasted it. One goes once no
 * stored draft holds its picture (`sweepOriginals`). Storage that is full or refused keeps nothing:
 * the copy still stands, as it is seen.
 */
import { currentAccountId } from "../zerops/accountLifetime";
import type { ComposerPicture } from "./composerPictures";

const DATABASE = "mate-draft-originals";
const STORE = "originals";
/** One written lately may be of a draft another tab has not saved yet. */
const SWEPT_AFTER_MS = 60 * 60 * 1000;

interface Original {
  readonly file: File;
  readonly at: number;
}

let opening: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    // One that did not open is tried again by the next ask.
    const none = () => {
      opening = null;
      resolve(null);
    };
    try {
      const request = indexedDB.open(DATABASE, 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore(STORE));
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", none);
      request.addEventListener("blocked", none);
    } catch {
      queueMicrotask(none);
    }
  });
  return opening;
}

const ended = (writing: IDBTransaction): Promise<boolean> =>
  new Promise((resolve) => {
    writing.addEventListener("complete", () => resolve(true));
    writing.addEventListener("error", () => resolve(false));
    writing.addEventListener("abort", () => resolve(false));
  });

const prefixOf = (account: string) => `${account}\u0000`;
/** What this page kept already: a picture's pasted file never changes. */
const kept = new Set<string>();

/** Keeps the pasted file of each picture whose copy is not that file itself. */
export async function keepOriginals(
  images: ReadonlyArray<{ readonly id: string; readonly picture?: ComposerPicture }>,
): Promise<void> {
  const account = currentAccountId();
  if (account === null) return;
  const entries = images.flatMap(({ id, picture }) => {
    const key = prefixOf(account) + id;
    return picture === undefined || picture.source === null || picture.asPasted || kept.has(key)
      ? []
      : [{ key, file: picture.source }];
  });
  if (entries.length === 0) return;
  const db = await database();
  if (db === null) return;
  try {
    const writing = db.transaction(STORE, "readwrite");
    for (const { key, file } of entries) {
      writing.objectStore(STORE).put({ file, at: Date.now() } satisfies Original, key);
    }
    if (await ended(writing)) for (const { key } of entries) kept.add(key);
  } catch {
    /* Full or refused: the copy stands alone after a reload. */
  }
}

/** The pasted file of picture `id` under the open account; null for none. */
export async function readOriginal(id: string): Promise<File | null> {
  const account = currentAccountId();
  const db = account === null ? null : await database();
  if (account === null || db === null) return null;
  try {
    const reading = db.transaction(STORE);
    const request = reading.objectStore(STORE).get(prefixOf(account) + id);
    await ended(reading);
    return (request.result as Original | undefined)?.file ?? null;
  } catch {
    return null;
  }
}

/** Lets go of the open account's originals of pictures no draft holds (`held`, by picture id). */
export async function sweepOriginals(held: ReadonlySet<string>): Promise<void> {
  const account = currentAccountId();
  const db = account === null ? null : await database();
  if (account === null || db === null) return;
  const prefix = prefixOf(account);
  try {
    const writing = db.transaction(STORE, "readwrite");
    const cursor = writing.objectStore(STORE).openCursor();
    cursor.addEventListener("success", () => {
      const at = cursor.result;
      if (at === null) return;
      const key = String(at.key);
      const old = Date.now() - (at.value as Original).at > SWEPT_AFTER_MS;
      if (old && key.startsWith(prefix) && !held.has(key.slice(prefix.length))) at.delete();
      at.continue();
    });
    await ended(writing);
  } catch {
    /* Refused: nothing readable is kept. */
  }
}
