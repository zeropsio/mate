/**
 * The design's own pictures (its `assets/` and its library's), read by the app once a revision
 * and handed to every frame that draws a still of its page. A screen's frame is sandboxed, of no
 * origin: the browser keeps nothing it loads in its cache, so each still read every picture again
 * over the network, every frame anew, and one that came later than the still's wait was drawn as
 * the ground under it. The app's own read is cached as any of its requests.
 */
import type { DesignSession } from "../designSession";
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
      blob: fetch(address, { mode: "cors", credentials: "omit" }).then((response) => {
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
