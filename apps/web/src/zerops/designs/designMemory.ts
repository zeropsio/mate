/**
 * What this person last saw of a design, kept in this browser under their account: one picture of
 * the canvas's view as it stood, made of the pages' own pictures, and the view it shows. A design
 * opened again draws it from its first frame, while its Mate is read, and the live canvas takes
 * over once it has drawn. It holds no page text, no note and no name of anybody: only pixels and
 * where they stood. Nothing is edited or sent on it.
 *
 * It is forgotten at sign-out (`forgetDesignMemory`), when the design is gone or refused
 * (`forgetDesign`), and never read for another account: every entry is keyed by the account it was
 * kept under. Storage that is full or refused keeps nothing, and nothing is said.
 */
import { currentAccountId } from "../accountLifetime";

/** The canvas's view a picture shows: its place and zoom, as the session holds them. */
export interface KeptView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface DesignMemory {
  readonly view: KeptView;
  /** The room the picture covers, in CSS px from the canvas's top left. */
  readonly width: number;
  readonly height: number;
  readonly picture: Blob;
}

interface Entry extends DesignMemory {
  /** When it was kept: the oldest goes first. */
  readonly at: number;
}

const DATABASE = "mate-design-memory";
const STORE = "designs";
/** About the designs a person moves between, and their pictures together, at most. */
const DESIGNS_KEPT = 10;
const BYTES_KEPT = 30 * 1024 * 1024;

let opening: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DATABASE, 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore(STORE));
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => resolve(null));
      request.addEventListener("blocked", () => resolve(null));
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** The entry's key: the account it belongs to and the design (`keeps`: its Mate and path). */
const keyOf = (design: string): string | null => {
  const account = currentAccountId();
  return account === null ? null : `${account}\u0000${design}`;
};

const done = (request: IDBRequest | IDBTransaction): Promise<void> =>
  new Promise((resolve) => {
    if (request instanceof IDBTransaction) {
      request.addEventListener("complete", () => resolve());
      request.addEventListener("error", () => resolve());
      request.addEventListener("abort", () => resolve());
    } else {
      request.addEventListener("success", () => resolve());
      request.addEventListener("error", () => resolve());
    }
  });

/** What was kept of the design under the open account; null for nothing. */
export async function recallDesign(design: string): Promise<DesignMemory | null> {
  const key = keyOf(design);
  const db = key === null ? null : await database();
  if (key === null || db === null) return null;
  try {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
    await done(request);
    const entry = request.result as Entry | undefined;
    // Read for the account that kept it only, as it stands now.
    return entry === undefined || keyOf(design) !== key ? null : entry;
  } catch {
    return null;
  }
}

/** Keeps the design's picture, the oldest others going past the bounds. */
export async function keepDesign(design: string, memory: DesignMemory): Promise<void> {
  const key = keyOf(design);
  const db = key === null ? null : await database();
  if (key === null || db === null) return;
  try {
    const entry: Entry = { ...memory, at: Date.now() };
    const writing = db.transaction(STORE, "readwrite");
    const store = writing.objectStore(STORE);
    store.put(entry, key);
    // Past the bounds the oldest go: every entry is small but its picture.
    const all: Array<{ readonly key: IDBValidKey; readonly at: number; readonly bytes: number }> =
      [];
    const cursor = store.openCursor();
    cursor.addEventListener("success", () => {
      const at = cursor.result;
      if (at === null) {
        all.sort((a, b) => b.at - a.at);
        let bytes = 0;
        for (const [index, each] of all.entries()) {
          bytes += each.bytes;
          if (index >= DESIGNS_KEPT || bytes > BYTES_KEPT) store.delete(each.key);
        }
        return;
      }
      const value = at.value as Entry;
      all.push({ key: at.key, at: value.at, bytes: value.picture.size });
      at.continue();
    });
    await done(writing);
  } catch {
    /* Full or refused: nothing is kept, and the design opens as a new one. */
  }
}

/** Forgets the design under the open account: it is gone, or this person may not see it. */
export async function forgetDesign(design: string): Promise<void> {
  const key = keyOf(design);
  const db = key === null ? null : await database();
  if (key === null || db === null) return;
  try {
    const writing = db.transaction(STORE, "readwrite");
    writing.objectStore(STORE).delete(key);
    await done(writing);
  } catch {
    /* Nothing kept, nothing to forget. */
  }
}

/** Forgets every design every account kept in this browser: at sign-out. */
export function forgetDesignMemory(): void {
  try {
    void database().then((db) => {
      if (db === null) return;
      try {
        db.transaction(STORE, "readwrite").objectStore(STORE).clear();
      } catch {
        /* Refused: it holds nothing readable either. */
      }
    });
  } catch {
    /* No storage: nothing was kept. */
  }
}
