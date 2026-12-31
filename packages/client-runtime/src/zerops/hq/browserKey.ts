// @effect-diagnostics globalTimers:off -- The boot entry bounds the proof before Effect loads.
/**
 * This browser's own key, by which HQ tells it from one the person has not used before (mate-hq
 * `spec/sign-in.md`, Browsers). One P-256 pair serves every account of this origin and stays over a
 * sign-out; its private half cannot be read out, by this page neither. The boot entry and the app are
 * two bundles and share one acquisition on the page.
 *
 * Signing in never fails because of it and waits at most `LIMIT_MS`: without a proof the door is told
 * an empty browser, which HQ counts as new. No key, proof or code goes into a log or an error.
 *
 * @module zerops/hq/browserKey
 */
export type DoorBrowser =
  | { readonly id: string; readonly known: true; readonly signedOutAt?: string }
  | {
      readonly id: string;
      readonly known: false;
      readonly code: string;
      readonly signedOutAt?: string;
    }
  | { readonly known: false; readonly id?: never; readonly signedOutAt?: never };

const LIMIT_MS = 1500;
const STORE = "keys";
const SLOT = "browser";

// The Mate's server compiles this module too, without a browser's types: what is used of IndexedDB.
interface KeyRequest<Result> extends EventTarget {
  readonly result: Result;
  onsuccess: (() => void) | null;
}
interface KeyStore {
  get(slot: string): KeyRequest<CryptoKeyPair | undefined>;
  add(pair: CryptoKeyPair, slot: string): unknown;
}
interface KeyDatabase {
  createObjectStore(name: string): unknown;
  transaction(
    name: string,
    mode: "readwrite",
  ): EventTarget & { objectStore(name: string): KeyStore };
  close(): void;
}
interface KeyOpening extends KeyRequest<KeyDatabase> {
  onupgradeneeded: (() => void) | null;
  readonly transaction: { abort(): void } | null;
}

function open(): Promise<KeyDatabase> {
  return new Promise((resolve, reject) => {
    const { indexedDB } = globalThis as unknown as {
      indexedDB: { open(name: string, version: number): KeyOpening };
    };
    const request = indexedDB.open("mate-browser-key", 1);
    request.onupgradeneeded = () => {
      try {
        request.result.createObjectStore(STORE);
      } catch {
        request.transaction?.abort();
      }
    };
    request.addEventListener("error", () => reject());
    request.onsuccess = () => resolve(request.result);
  });
}

// IndexedDB serializes the windows' writes. Only completion says the winner survived the write.
async function firstStored(generated: CryptoKeyPair): Promise<CryptoKeyPair> {
  const db = await open();
  try {
    return await new Promise<CryptoKeyPair>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      let read = store.get(SLOT);
      const fail = () => reject();
      const complete = () => (read.result ? resolve(read.result) : reject());
      tx.addEventListener("complete", complete);
      tx.addEventListener("abort", fail);
      tx.addEventListener("error", fail);
      read.onsuccess = () => {
        try {
          if (read.result === undefined) {
            store.add(generated, SLOT);
            read = store.get(SLOT);
          }
        } catch {
          fail();
        }
      };
    });
  } finally {
    db.close();
  }
}

/** `window`: storage kept nothing, so this window forgets who it is; `none`: it has no key at all. */
type Kind = "stored" | "window" | "none";
type Acquisition = { kind: Kind; pair: Promise<CryptoKeyPair | null> };
const page = globalThis as { __mateBrowserKey?: Acquisition };

async function acquire(state: { kind: Kind }): Promise<CryptoKeyPair | null> {
  try {
    const generated = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"],
    );
    try {
      const stored = await firstStored(generated);
      state.kind = "stored";
      return stored;
    } catch {
      state.kind = "window";
      return generated;
    }
  } catch {
    return null;
  }
}

function acquisition(): Acquisition {
  if (page.__mateBrowserKey) return page.__mateBrowserKey;
  const state: Acquisition = { kind: "none", pair: Promise.resolve().then(() => acquire(state)) };
  page.__mateBrowserKey = state;
  return state;
}

export function prepare(): void {
  acquisition();
}

export const kind = (): Kind => page.__mateBrowserKey?.kind ?? "none";

async function bounded<T>(
  work: (pair: CryptoKeyPair | null) => Promise<T>,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = performance.now() + LIMIT_MS;
    const limit = new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), LIMIT_MS);
    });
    const result = await Promise.race([limit, acquisition().pair.then(work)]);
    return performance.now() > deadline ? fallback : result;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

const encode = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
const utf8 = (text: string) => new TextEncoder().encode(text);
const digest = (text: string) => crypto.subtle.digest("SHA-256", utf8(text));
const keyOf = async (pair: CryptoKeyPair) =>
  encode(await crypto.subtle.exportKey("raw", pair.publicKey));
const sign = async (pair: CryptoKeyPair, text: string) =>
  encode(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, utf8(text)));

export const publicKey = () => bounded(async (pair) => pair && keyOf(pair), null);
export const signText = (text: string) => bounded(async (pair) => pair && sign(pair, text), null);

type Proof = { key: string; proof: string; name: string } | Record<string, never>;

export function prove(accessToken: string, name: string): Promise<Proof> {
  return bounded<Proof>(async (held) => {
    if (!held) return {};
    const key = await keyOf(held);
    const proof = await sign(held, "mate-browser-door-v1|" + encode(await digest(accessToken)));
    return { key, proof, name: name.replace(/[^ -~]/gu, "").slice(0, 60) };
  }, {});
}

export async function browserCode(key: string, number: string) {
  const bytes = await digest(`mate-browser-code-v1|${key}|${number}`);
  return String(new DataView(bytes).getBigUint64(0) % 1000000n).padStart(6, "0");
}
