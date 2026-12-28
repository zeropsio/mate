/**
 * The list's cards draw their pages as pictures, never as frames: one tab-wide pair of unseen frames
 * (`makeWorker`, the canvas's own) draws each page a card asks for, in the order asked, and the
 * picture is held under the page's content key (`pagePictures`), where the canvas and the browser's
 * memory find it too: a page pictured on its card opens on the canvas without being drawn again,
 * and one drawn on a canvas or kept from an earlier visit stands on its card at once. A list of
 * hundreds holds three frames at most, and none once it has rested.
 */
import type { ComposeTailwind } from "@t3tools/shared/design/compose";
import { deviceHeight } from "@t3tools/shared/design/format";
import { useEffect, useState } from "react";

import { composeFrame, composeInputsOf, SHOWN_AS_DESIGNED } from "../frame/composeFrame";
import type { DesignSource } from "../source";
import { holdPagePicture, pageContentKey, pagePicture } from "../stage/pagePictures";
import { pageBytes } from "../stage/ownPictures";
import { encodedPicture } from "../stage/pictureEncoder";
import { makeWorker } from "../stage/stills";
import { onAccountLifetimeClose } from "~/zerops/accountLifetime";

/**
 * How many unseen frames draw the cards' pages at once: three filled a screen of cards no later than
 * two and the first card sooner (harness, ninety distinct designs, six loads each, 27 Dec).
 */
const WORKERS = 3;
/** A card's page is drawn this wide at most: enough for its sheet, sharp on a dense screen. */
const CARD_WIDTH = 480;
/** The longest a card's page waits for what it names from other addresses before a frame reads it. */
const BYTES_WAIT_MS = 4000;
/** How long a picture replaced stays readable: past the fade of the one that took its place. */
const GONE_AFTER_MS = 1000;
/** When a card's page drawn before its faces or pictures came is drawn again: then twice as late. */
const RETAKE_FIRST_MS = 1000;
const RETAKE_MOST_MS = 30_000;
/** How long the frames stay once nothing is asked: a list at rest holds none. */
const RESTS_AFTER_MS = 8000;

interface Ask {
  readonly content: string;
  readonly text: string;
  readonly design: CardDesign;
  readonly tailwind: ComposeTailwind;
  readonly pageWidth: number;
  readonly path: string;
  /** `settled`: drawn with every face and picture of the page in, and so kept. */
  readonly done: (picture: Blob | null, settled: boolean) => void;
  /** Also kept under this name, where the asker finds it again before reading the page. */
  readonly keptAs: string | undefined;
  gone: boolean;
}

/** What a card has read of its design, as `composeInputsOf` takes it. */
export type CardDesign = Pick<DesignSource, "files" | "assets" | "library">;

const asked: Ask[] = [];
/** What the list's pages name from other addresses, read once; the account's alone. */
let listBytes = pageBytes();
let firstSent = false;
onAccountLifetimeClose(() => {
  listBytes = pageBytes();
  firstSent = false;
});
let workers: Array<ReturnType<typeof makeWorker>> = [];
let busy = 0;
let rest: ReturnType<typeof setTimeout> | undefined;
/** How tall each frame stands, by the screen it draws: its device's viewport. */
const frameHeights = new Map<string, number>();

const frames = () => {
  if (workers.length === 0)
    workers = Array.from({ length: WORKERS }, () =>
      makeWorker(
        (screen) => frameHeights.get(screen) ?? deviceHeight(1440),
        // A card's page is measured with its picture (`FrameStill.holds`).
        () => undefined,
      ),
    );
  clearTimeout(rest);
  return workers;
};

const restLater = () => {
  clearTimeout(rest);
  rest = setTimeout(() => {
    if (busy > 0 || asked.length > 0) return;
    for (const worker of workers) worker.dispose();
    workers = [];
  }, RESTS_AFTER_MS);
};

const pump = () => {
  const all = frames();
  while (busy < all.length) {
    // In the order asked, the list's top first; what a scroll passed is taken back by its card.
    const next = asked.shift();
    if (next === undefined) break;
    if (next.gone) continue;
    const worker = all[busy % all.length]!;
    busy += 1;
    void draw(worker, next).finally(() => {
      busy -= 1;
      pump();
      if (busy === 0 && asked.length === 0) restLater();
    });
  }
};

async function draw(worker: ReturnType<typeof makeWorker>, ask: Ask): Promise<void> {
  // The frame's own name for the page, its width in it for the frame's height.
  const screen = ask.content;
  frameHeights.set(screen, deviceHeight(ask.pageWidth));
  let picture: Blob | null = null;
  let settled = false;
  try {
    const inputs = composeInputsOf(ask.design);
    // What the page names from other addresses goes in as bytes the list read once.
    // The list's first page goes as today, its frame reading what it names itself while the list
    // reads it for the pages after (`stills.ts`'s `waitFor`).
    const composed = await listBytes.inline(
      (bytes) => composeFrame(ask.text, inputs, ask.tailwind, undefined, SHOWN_AS_DESIGNED, bytes),
      firstSent ? BYTES_WAIT_MS : 0,
    );
    firstSent = true;
    // Its card went while what it names was read: nothing is drawn for it.
    if (ask.gone) return;
    const width = Math.min(CARD_WIDTH, ask.pageWidth);
    const drawn = await worker.draw(screen, composed, ask.pageWidth, width, Promise.resolve([]));
    if (drawn === "again" || drawn === null) {
      worker.reset();
      return;
    }
    picture = await encodedPicture(drawn.bitmap, width);
    settled = drawn.settled === true;
    // Kept only as drawn with every face and picture in, its height the one measured with it.
    if (picture !== null && drawn.whole && settled && drawn.holds !== undefined) {
      const kept = {
        picture,
        width: drawn.bitmap.width,
        page: drawn.page,
        height: drawn.holds,
        design: ask.path,
      };
      holdPagePicture(ask.content, kept);
      if (ask.keptAs !== undefined) holdPagePicture(ask.keptAs, kept);
    }
    drawn.bitmap.close();
  } catch {
    picture = null;
  } finally {
    frameHeights.delete(screen);
    ask.done(picture, settled);
  }
}

/**
 * The page's picture for a card: held or kept, else drawn when a frame is free. Null while it is
 * on its way, or where it could not be drawn; `failed` once its first drawing gave none (it is
 * tried again later all the same).
 */
export function useCardPicture(
  page: {
    readonly text: string;
    readonly pageWidth: number;
    readonly design: CardDesign;
    readonly path: string;
  } | null,
  tailwind: ComposeTailwind | null,
  /** A name the page's picture is kept under besides its content key (`Ask.keptAs`). */
  keptAs?: string,
): { readonly url: string | null; readonly failed: boolean } {
  const [url, setUrl] = useState<{ readonly of: string; readonly url: string } | null>(null);
  // The page whose first drawing gave no picture: its card stands on its quiet ground, not waiting.
  const [failed, setFailed] = useState<string | null>(null);
  const text = page?.text;
  const design = page?.design;
  const pageWidth = page?.pageWidth;
  const path = page?.path;
  useEffect(() => {
    if (text === undefined || design === undefined || tailwind === null) return;
    if (pageWidth === undefined || path === undefined) return;
    let left = false;
    let ask: Ask | null = null;
    const show = (content: string, picture: Blob) => {
      if (left) return;
      setUrl({ of: content, url: URL.createObjectURL(picture) });
    };
    const inputs = composeInputsOf(design);
    void pageContentKey(text, inputs, tailwind, undefined, SHOWN_AS_DESIGNED).then(
      async (content) => {
        if (left || content === null) return;
        const known = await pagePicture(content);
        if (left) return;
        if (known !== null) {
          show(content, known.picture);
          if (keptAs !== undefined) holdPagePicture(keptAs, known);
          return;
        }
        // Drawn before its faces or pictures came: shown for now, drawn again later each time
        // until it is drawn with them in, however long that takes.
        const askFor = (times: number) => {
          const asking: Ask = {
            content,
            text,
            design,
            tailwind,
            pageWidth,
            path,
            keptAs,
            gone: false,
            done: (picture, settled) => {
              if (picture !== null) show(content, picture);
              else if (times === 0 && !left) setFailed(text);
              if (settled || left) return;
              again = setTimeout(
                () => askFor(times + 1),
                Math.min(RETAKE_MOST_MS, RETAKE_FIRST_MS * 2 ** times),
              );
            },
          };
          ask = asking;
          asked.push(asking);
          pump();
        };
        askFor(0);
      },
    );
    let again: ReturnType<typeof setTimeout> | undefined;
    return () => {
      left = true;
      clearTimeout(again);
      if (ask !== null) ask.gone = true;
    };
  }, [design, keptAs, pageWidth, path, tailwind, text]);
  // The picture shown stays until the next one has come and faded in over it: let go after that.
  useEffect(() => {
    if (url === null) return;
    return () => {
      setTimeout(() => URL.revokeObjectURL(url.url), GONE_AFTER_MS);
    };
  }, [url]);
  return { url: url?.url ?? null, failed: failed !== null && failed === text };
}
