/**
 * The design's own pictures (its `assets/` and its library's), read by the app once a revision
 * and handed to every frame that draws a still of its page. A screen's frame is sandboxed, of no
 * origin: the browser keeps nothing it loads in its cache, so each still read every picture again
 * over the network, every frame anew, and one that came later than the still's wait was drawn as
 * the ground under it. The app's own read is cached as any of its requests.
 */
import type { ComposedScreen, ComposeInput } from "@t3tools/shared/design/compose";

import type { DesignSession } from "../designSession";
import { facesUsed, facesWith, lettersOf, sheetResolved } from "./pageBytes.logic";
import type { HandedPicture } from "../frame/protocol";
import type { StillInputs } from "./stills";

/** A font is no picture: a still leaves a page's faces as they are. */
const FONT = /\.(?:woff2?|ttf|otf|eot)$/iu;

interface Read {
  readonly revision: string;
  /** Fails where the app could not read it: the frame then reads it itself. */
  readonly blob: Promise<Blob>;
}

export interface OwnPictures {
  /** Starts reading every own picture not read at its revision yet. */
  readonly read: (state: DesignSession, inputs: StillInputs | null) => void;
  /** The pictures read, by the address a page loads each from; waits at most `ms` for those under way. */
  readonly handed: (
    state: DesignSession,
    inputs: StillInputs | null,
    ms: number,
  ) => Promise<ReadonlyArray<HandedPicture>>;
  /** How many reads have ended so far: a picture drawn before one ended may lack what it brings. */
  readonly ended: () => number;
  /** Whether a read is under way: a picture drawn now may lack what it brings. */
  readonly reading: () => boolean;
}

/** `onEnded` hears each read that ended, read or failed. */
export function ownPictures(onEnded: () => void): OwnPictures {
  const reads = new Map<string, Read>();
  let over = 0;
  let reading = 0;

  /** Each own picture as its pages load it: the address compose wrote, and its revision. */
  const listed = (state: DesignSession, inputs: StillInputs | null) => {
    const out: Array<{ readonly address: string; readonly revision: string }> = [];
    if (!inputs) return out;
    const add = (
      assets: ReadonlyMap<string, { readonly revision: string }> | undefined,
      addressOf: ((file: string) => string | null) | undefined,
    ) => {
      if (!assets || !addressOf) return;
      for (const [file, asset] of assets) {
        if (FONT.test(file)) continue;
        const address = addressOf(file);
        if (address === null || /^(?:data|blob):/u.test(address)) continue;
        out.push({ address, revision: asset.revision });
      }
    };
    add(state.assets, inputs.inputs.assetUrl);
    add(state.library?.assets, inputs.inputs.library?.assetUrl);
    return out;
  };

  const readOf = (address: string, revision: string) => {
    const known = reads.get(address);
    if (known?.revision === revision) return known;
    const read: Read = {
      revision,
      // As the frame reads it itself: no credentials, the Mate answers any origin.
      // No referrer: a frame of no origin names none.
      blob: fetch(address, READ).then((response) => {
        if (!response.ok) throw new Error(`${address} answered ${String(response.status)}`);
        return response.blob();
      }),
    };
    reads.set(address, read);
    reading += 1;
    // One that failed is read again when next asked.
    read.blob.then(
      () => {
        reading -= 1;
        over += 1;
        onEnded();
      },
      () => {
        reading -= 1;
        over += 1;
        if (reads.get(address) === read) reads.delete(address);
        onEnded();
      },
    );
    return read;
  };

  return {
    read: (state, inputs) => {
      for (const { address, revision } of listed(state, inputs)) readOf(address, revision);
    },
    handed: async (state, inputs, ms) => {
      const wanted = listed(state, inputs);
      if (wanted.length === 0) return [];
      const got = new Map<string, HandedPicture>();
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled(
          wanted.map(async ({ address, revision }) => {
            const blob = await readOf(address, revision).blob;
            got.set(address, { address, revision, blob });
          }),
        ),
        new Promise((done) => (timer = setTimeout(done, ms))),
      ]);
      clearTimeout(timer);
      return [...got.values()];
    },
    ended: () => over,
    reading: () => reading > 0,
  };
}

/** Read as the frame reads: any origin, no credentials, no referrer (a frame of no origin names none). */
const READ: RequestInit = { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" };

/**
 * What a page names from any address over http(s) (its pictures, its web fonts), read once by the
 * app and written into the page a worker frame loads as its bytes (`data:`), so no frame reads it
 * again: a frame of no origin keeps nothing, and every one read every face and photo of its page
 * anew. The same door as the design's own pictures: only what the frame itself would load as a
 * picture, by element, and the sheets it imports (`pageBytes.logic`), read as the frame would read
 * them; what another origin may not read is left to the frame, which reads it as before. Only a
 * worker's page: a live page is the page itself, handed on and read back as written. A face or a
 * photo changed at its address shows as it was read, as kept pictures do.
 */
export interface PageBytes {
  /**
   * The page composed with what it loads written in as bytes, as far as read within `ms`: composed
   * once to learn what it asks for (`ComposeInput.bytes`), again if more came meanwhile.
   */
  readonly inline: (
    compose: (bytes: NonNullable<ComposeInput["bytes"]>) => ComposedScreen,
    ms: number,
  ) => Promise<ComposedScreen>;
}

/** The most one picture brings in: a larger one is left to the frame. */
const PICTURE_MOST = 2 * 1024 * 1024;
/** What one reader holds at most, pictures and faces together, and how many. */
const BYTES_MOST = 32 * 1024 * 1024;
const COUNT_MOST = 160;

const dataOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("unread")));
    reader.readAsDataURL(blob);
  });

/** What the app made of an address: its bytes or text, or why the frame reads it itself. */
type Reading =
  | { readonly kind: "read"; readonly data: string }
  | { readonly kind: "frame's"; readonly why: "unreadable" | "too large" | "full" | "imports" };

const FRAMES_UNREADABLE: Reading = { kind: "frame's", why: "unreadable" };

export function pageBytes(): PageBytes {
  /** Each address read, as its `data:` address or why the frame reads it itself. */
  const read = new Map<string, Promise<Reading>>();
  /** Each style sheet a page imports, its addresses made absolute, or why the frame reads it. */
  const sheets = new Map<string, Promise<Reading>>();
  let bytes = 0;

  const fetchOnce = (address: string, most: number): Promise<Reading> => {
    const known = read.get(address);
    if (known !== undefined) return known;
    if (read.size >= COUNT_MOST || bytes >= BYTES_MOST)
      return Promise.resolve({ kind: "frame's", why: "full" });
    const reading = fetch(address, READ).then(
      async (response): Promise<Reading> => {
        if (!response.ok) return FRAMES_UNREADABLE;
        const blob = await response.blob();
        if (blob.size > most) return { kind: "frame's", why: "too large" };
        if (bytes + blob.size > BYTES_MOST) return { kind: "frame's", why: "full" };
        bytes += blob.size;
        return { kind: "read", data: await dataOf(blob) };
      },
      (): Reading => FRAMES_UNREADABLE,
    );
    read.set(address, reading);
    return reading;
  };

  const sheetOnce = (address: string): Promise<Reading> => {
    const known = sheets.get(address);
    if (known !== undefined) return known;
    const reading = fetch(address, READ).then(
      async (response): Promise<Reading> => {
        if (!response.ok) return FRAMES_UNREADABLE;
        // Its own addresses hold against where it was answered from, after redirects.
        const css = sheetResolved(await response.text(), response.url || address);
        return css === null ? { kind: "frame's", why: "imports" } : { kind: "read", data: css };
      },
      (): Reading => FRAMES_UNREADABLE,
    );
    sheets.set(address, reading);
    return reading;
  };

  /** What was read, by address, for compose to ask synchronously. */
  const pictures = new Map<string, string>();
  const sheetTexts = new Map<string, string>();
  const faceFiles = new Map<string, string>();
  const bytesNow = (asked: { pictures: Set<string>; sheets: Set<string> }) => ({
    picture: (address: string) => {
      asked.pictures.add(address);
      return pictures.get(address) ?? null;
    },
    sheet: (address: string) => {
      asked.sheets.add(address);
      const css = sheetTexts.get(address);
      return css === undefined ? null : facesWith(css, faceFiles);
    },
  });

  return {
    inline: async (compose, ms) => {
      const asked = { pictures: new Set<string>(), sheets: new Set<string>() };
      const first = compose(bytesNow(asked));
      const letters = lettersOf(first);
      let came = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled([
          ...[...asked.pictures]
            .filter((address) => !pictures.has(address))
            .map(async (address) => {
              const picture = await fetchOnce(address, PICTURE_MOST);
              if (picture.kind !== "read") return;
              pictures.set(address, picture.data);
              came = true;
            }),
          ...[...asked.sheets].map(async (address) => {
            const sheet = await sheetOnce(address);
            if (sheet.kind !== "read") return;
            if (!sheetTexts.has(address)) came = true;
            sheetTexts.set(address, sheet.data);
            await Promise.all(
              facesUsed(sheet.data, letters)
                .filter((file) => !faceFiles.has(file))
                .map(async (file) => {
                  const got = await fetchOnce(file, BYTES_MOST);
                  if (got.kind !== "read") return;
                  faceFiles.set(file, got.data);
                  came = true;
                }),
            );
          }),
        ]),
        new Promise((done) => (timer = setTimeout(done, ms))),
      ]);
      clearTimeout(timer);
      return came ? compose(bytesNow({ pictures: new Set(), sheets: new Set() })) : first;
    },
  };
}
