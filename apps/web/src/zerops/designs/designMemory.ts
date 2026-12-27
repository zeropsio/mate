/**
 * What this person last saw of a design, kept in this browser under their account: one picture of
 * the canvas's view as it stood, made of the pages' own pictures, and the view it shows; and each
 * page's own picture and height under the page's content key (a hash of all it is drawn from), so
 * a page that has not changed stands whole at its height the moment its text is read. A design
 * opened again draws the view's picture from its first frame, while its Mate is read, and the live
 * canvas takes over once it has drawn. It holds no page text, no note and no name of anybody: only
 * pixels, heights and where they stood. Nothing is edited or sent on it.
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
/** What is kept: since 3 only pictures taken with every face and picture in, with their heights. */
const KEPT_VERSION = 3;
const STORE = "designs";
const PAGES = "pages";
/** About the designs a person moves between, their views' pictures and their pages' together, at most. */
const DESIGNS_KEPT = 10;
const BYTES_KEPT = 6 * 1024 * 1024;
const PAGES_KEPT = 600;
const PAGE_BYTES_KEPT = 24 * 1024 * 1024;

/** One page's picture as its page drew it, and how tall it stands, under its content key. */
export interface PageMemory {
  readonly picture: Blob;
  /** Its pixels across: a narrower one never takes a wider one's place. */
  readonly width: number;
  /** CSS px of the page the picture shows. */
  readonly page: { readonly width: number; readonly height: number };
  /** How tall the page stands on the canvas, as it measured itself. */
  readonly height: number;
  /** The folder of the design it was drawn in: forgotten with it. */
  readonly design: string;
}

let opening: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DATABASE, KEPT_VERSION);
      request.addEventListener("upgradeneeded", (event) => {
        const db = request.result;
        // Before version 3 a picture was kept as taken, its faces and pictures in or not, and its
        // height as it stood (a guess among them): none of those is kept on.
        if (event.oldVersion < 3)
          for (const name of [STORE, PAGES])
            if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(PAGES)) db.createObjectStore(PAGES);
      });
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
    bound(store, DESIGNS_KEPT, BYTES_KEPT);
    await done(writing);
  } catch {
    /* Full or refused: nothing is kept, and the design opens as a new one. */
  }
}

/** Past `count` entries or `bytes` of pictures, the oldest go: every entry is small but its picture. */
function bound(store: IDBObjectStore, count: number, bytes: number): void {
  const all: Array<{ readonly key: IDBValidKey; readonly at: number; readonly bytes: number }> = [];
  const cursor = store.openCursor();
  cursor.addEventListener("success", () => {
    const at = cursor.result;
    if (at === null) {
      all.sort((a, b) => b.at - a.at);
      let sum = 0;
      for (const [index, each] of all.entries()) {
        sum += each.bytes;
        if (index >= count || sum > bytes) store.delete(each.key);
      }
      return;
    }
    const value = at.value as { readonly at: number; readonly picture: Blob };
    all.push({ key: at.key, at: value.at, bytes: value.picture.size });
    at.continue();
  });
}

/** A page's picture kept under its content key for the open account; null for none. */
export async function recallPage(content: string): Promise<PageMemory | null> {
  const key = keyOf(content);
  const db = key === null ? null : await database();
  if (key === null || db === null) return null;
  try {
    const request = db.transaction(PAGES).objectStore(PAGES).get(key);
    await done(request);
    const entry = request.result as (PageMemory & { readonly at: number }) | undefined;
    return entry === undefined || keyOf(content) !== key ? null : entry;
  } catch {
    return null;
  }
}

/** Keeps a page's picture under its content key, the oldest others going past the bounds. */
export async function keepPage(content: string, memory: PageMemory): Promise<void> {
  const key = keyOf(content);
  const db = key === null ? null : await database();
  if (key === null || db === null) return;
  try {
    const writing = db.transaction(PAGES, "readwrite");
    const store = writing.objectStore(PAGES);
    const kept = store.get(key);
    kept.addEventListener("success", () => {
      const was = kept.result as (PageMemory & { readonly at: number }) | undefined;
      // A sharper picture of the same page stays; only when it was used is said.
      store.put(
        was !== undefined && was.width >= memory.width
          ? { ...was, at: Date.now() }
          : { ...memory, at: Date.now() },
        key,
      );
      bound(store, PAGES_KEPT, PAGE_BYTES_KEPT);
    });
    await done(writing);
  } catch {
    /* Full or refused: the page is drawn anew next time. */
  }
}

/**
 * Forgets the view's picture alone: a page in it changed, and until the view is kept again a
 * reload shows no picture of it rather than one of the page before (its pages' own pictures, each
 * by what it is drawn from, stay).
 */
export async function forgetView(design: string): Promise<void> {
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

/**
 * Forgets the design under the open account, and its pages' pictures by its folder (`path`): it is
 * gone, or this person may not see it.
 */
export async function forgetDesign(design: string, path: string): Promise<void> {
  const key = keyOf(design);
  const db = key === null ? null : await database();
  if (key === null || db === null) return;
  try {
    const writing = db.transaction([STORE, PAGES], "readwrite");
    writing.objectStore(STORE).delete(key);
    // Its pages' pictures go with it, whatever page they were of.
    const pages = writing.objectStore(PAGES);
    const cursor = pages.openCursor();
    cursor.addEventListener("success", () => {
      const at = cursor.result;
      if (at === null) return;
      if ((at.value as PageMemory).design === path) at.delete();
      at.continue();
    });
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
        const writing = db.transaction([STORE, PAGES], "readwrite");
        writing.objectStore(STORE).clear();
        writing.objectStore(PAGES).clear();
      } catch {
        /* Refused: it holds nothing readable either. */
      }
    });
  } catch {
    /* No storage: nothing was kept. */
  }
}
