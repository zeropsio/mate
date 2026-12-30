/**
 * The pictures of pages (`PageStills`): every screen the stage does not show live is drawn as a
 * picture its own page made of itself. A live screen's picture comes from its own frame; any other
 * from one of a few unseen frames that load its pages one after another, in the order the stage
 * wants them (nearest first), never started while the person moves the view: each first at most
 * `FIRST_WIDTH` wide, sharper ones once the view has rested `REST_MS`. The pictures are held by
 * what the page shows, so a changed page is drawn again and an unchanged one never is; they live
 * as long as the design's session (`heldSessions`), so a design opened again in the tab shows all
 * at once, small (`HELD_WIDTH`) while another design is shown. All of the tab's pictures together,
 * those being made included, stay within `PICTURE_BYTES` (`stillWidths`): the pages nearest the
 * view as sharp as they stand, the farther ones smaller.
 */
import { useEffect } from "react";

import type { ComposedScreen, ComposeInput, ComposeTailwind } from "@t3tools/shared/design/compose";

import { deviceHeight } from "@t3tools/shared/design/format";

import type { DesignSession, DesignSessionStore, FrameStill } from "../designSession";
import { drawScreen, rasterize } from "../io/exportFrame";
import { composeFrame, htmlDataOf, shownAsOf, type ComposeInputs } from "../frame/composeFrame";
import {
  frameEnvelope,
  readFrameMessage,
  type FromFrame,
  type HandedPicture,
  type ToFrame,
} from "../frame/protocol";
import { ownPictures, pageBytes } from "./ownPictures";
import type { PageStill, PageStills } from "./pageStills";
import { looseThingOf } from "@t3tools/shared/design/loose";
import { paperShown } from "../canvas/loosePages";
import { groundOf, pageTheme } from "./ground";
import {
  FAILS_GIVEN_UP,
  PICTURE_BYTES,
  pictureFailed,
  retakeAfter,
  stillNeed,
  stillWidths,
} from "./stillNeed";
import { watchViewMoving } from "./viewMoving";
import { holdPagePicture, pageContentKey, pagePicture } from "./pagePictures";
import { encodedPicture } from "./pictureEncoder";
import { keepMeasured } from "../pageHeights";
import { PAGE_RESTS_MS, pictureIsNow } from "./pictureNow";

/**
 * How many unseen frames draw pictures at once. Measured at 2, 3 and 5 (M3 Max): 300 pages took
 * 10.3, 12.3 and 9.0 s and late frames grew with the number; fewer is the cheaper way.
 */
const WORKERS = 2;
/** How many pages a worker frame draws before it is made anew: Tailwind's rules for every page it drew grow in it. */
const PAGES_A_FRAME = 40;
/** How long the view rests before pictures are drawn sharper than the first. */
const REST_MS = 400;
/** The longest one page may take to load and draw; past it, the page "will not load". */
const PAGE_WAIT_MS = 12_000;
/** The widest a design's pictures stand while another design is shown in the tab. */
const HELD_WIDTH = 256;
/**
 * The longest a page laid out for its height waits for what it names from other addresses (its
 * faces set its height): past it the frame reads what is left itself.
 */
const LAY_WAIT_MS = 1500;
/** How long the design rests before its pages' new pictures are written for the browser's memory. */
const KEPT_AFTER_REST_MS = 4000;
/** The longest a page waits for the browser's memory before a frame draws it. */
const RECALL_WAIT_MS = 120;
/**
 * The widest a page's picture is kept in the browser for the next opening (`designMemory`): enough
 * for a page seen whole; a sharper one is drawn again when the view asks for it.
 */
const KEPT_PAGE_WIDTH = 1024;
/** The longest a still waits for the app's read of the design's own pictures, a worker's page loading meanwhile. */
const HANDED_WAIT_MS = 4000;

/** What composes a screen's page as the canvas would: its live frame loads the same page. */
export interface StillInputs {
  readonly inputs: ComposeInputs;
  readonly tailwind: ComposeTailwind;
  /** A design handed on: each screen's rules as built then (`HandedFrames`). */
  readonly built: ReadonlyMap<string, string> | undefined;
}

export interface PageStillsMaker extends PageStills {
  /** The inputs pages are composed from, as they change. */
  readonly compose: (inputs: StillInputs) => void;
  /** Pictures are made while a canvas shows the design; `stop` lets the frames go, not the pictures. */
  readonly start: () => void;
  readonly stop: () => void;
  /** A copy just made shows the picture of the screen it copies until its own is made. */
  readonly standIn: (copy: string, of: string) => void;
}

interface Kept {
  readonly still: PageStill;
  /** Which page it showed (`pageOf`). */
  readonly key: string;
  used: number;
  /** Taken with every face and picture of the page in (`FrameStill.settled`): it may be kept. */
  readonly settled: boolean;
  /** What the page held, as measured with this picture; unknown for one made another way. */
  readonly holds: number | undefined;
}

const bytesOf = (still: PageStill) => still.bitmap.width * still.bitmap.height * 4;

interface InTab {
  readonly running: () => boolean;
  readonly bytes: () => number;
  readonly shrink: () => void;
}
/**
 * The tab's designs' pictures, one budget for them all: what each holds and whether it is shown.
 * Held weakly: a design let go with its tab (`heldSessions`) leaves with its pictures.
 */
const inTab = new Set<WeakRef<InTab>>();
/** The tab's designs still held. */
const designsInTab = (): InTab[] =>
  [...inTab].flatMap((ref) => {
    const each = ref.deref();
    if (each === undefined) inTab.delete(ref);
    return each === undefined ? [] : [each];
  });

/** A page's height per unit of its width, as its frame stands. */
const tallOf = (state: DesignSession, screen: string) =>
  frameHeightOf(state, screen) / Math.max(1, pageWidthOf(state, screen));

/** The width a screen's page is laid out at. */
const pageWidthOf = (state: DesignSession, screen: string) =>
  state.tree(screen)?.head.width ?? state.places.get(screen)?.width ?? 1440;

/**
 * The height a worker's frame stands at while it lays a page out and pictures it: the page's own
 * viewport (the height it names, else its device's), never the height measured of it. A frame as
 * tall as a guess gave the page's `min-h-screen` that guess, and the page measured it back: a height
 * once too tall never shrank. The picture is drawn as tall as the page holds all the same.
 */
const viewportOf = (state: DesignSession, screen: string) => {
  const head = state.tree(screen)?.head;
  const width = head?.width ?? pageWidthOf(state, screen);
  return head?.height ?? deviceHeight(width);
};

/** The height a screen's frame stands at on the canvas. */
const frameHeightOf = (state: DesignSession, screen: string) =>
  state.heights.get(screen) ?? state.places.get(screen)?.height ?? 900;

/**
 * One unseen frame that loads pages and draws their pictures, one at a time: the first page as it
 * loads, each later one changed in place (`morph`), so Tailwind and the fonts load once. Also the
 * list's (`pagePictures.ts`).
 */
export function makeWorker(
  /** How tall the frame stands for a screen while it draws it. */
  frameHeight: (screen: string) => number,
  /** What the page holds, said as a live frame says it. */
  /** `settled`: measured with every face and picture in (a still's); a guess otherwise (`laid`). */
  measured: (screen: string, holds: number, settled: boolean) => void,
) {
  let frame: HTMLIFrameElement | null = null;
  let version = 0;
  let nextId = 0;
  let listener: ((message: FromFrame) => void) | null = null;
  const onMessage = (event: MessageEvent) => {
    if (!frame || event.source !== frame.contentWindow) return;
    const message = readFrameMessage(event.data);
    if (message) listener?.(message);
  };
  window.addEventListener("message", onMessage);
  const post = (message: ToFrame) => frame?.contentWindow?.postMessage(frameEnvelope(message), "*");
  /** The next message that `pick` takes, or null when `ms` pass first. */
  const next = <T>(pick: (message: FromFrame) => T | null, ms: number) =>
    new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => {
        listener = null;
        resolve(null);
      }, ms);
      listener = (message) => {
        const picked = pick(message);
        if (picked === null) return;
        clearTimeout(timer);
        listener = null;
        resolve(picked);
      };
    });
  const place = (width: number, height: number) => {
    if (!frame) return;
    // One column of it in the window: the browser keeps drawing it and paints only that.
    frame.style.left = `${1 - width}px`;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
  };
  /**
   * Out of the window while the view moves: a frame in the page's tree that is busy drawing
   * holds the page's own frames back (a quarter of them late, Chrome 159), and none is started
   * meanwhile; its work waits for it to come back.
   */
  let parks = 0;
  let pages = 0;
  const park = (parked: boolean) => {
    if (parked) parks += 1;
    if (frame) frame.style.transform = parked ? "translateX(-100000px)" : "";
  };
  const close = () => {
    pages = 0;
    frame?.remove();
    frame = null;
    listener = null;
  };
  return {
    /**
     * The page drawn `width` px wide; null when it did not load or draw in time, `again` when it
     * was out of the window meanwhile and may simply not have had its frames.
     */
    draw: async (
      screen: string,
      composed: ComposedScreen,
      pageWidth: number,
      width: number,
      pictures: Promise<ReadonlyArray<HandedPicture>>,
    ): Promise<FrameStill | null | "again"> => {
      if (pages >= PAGES_A_FRAME) close();
      pages += 1;
      const parked = parks;
      const drawn = await drawPage(screen, composed, pageWidth, width, pictures);
      return drawn === null && parks !== parked ? "again" : drawn;
    },
    /**
     * The page laid out in the frame, its picture not drawn: how tall it stands with its fonts
     * (`laid`), said at once; null when it did not load in time.
     */
    lay: async (
      screen: string,
      composed: ComposedScreen,
      pageWidth: number,
    ): Promise<number | null> => {
      if (pages >= PAGES_A_FRAME) close();
      pages += 1;
      return layPage(screen, composed, pageWidth);
    },
    reset: close,
    park,
    dispose: () => {
      close();
      window.removeEventListener("message", onMessage);
    },
  };

  async function layPage(
    screen: string,
    composed: ComposedScreen,
    pageWidth: number,
  ): Promise<number | null> {
    const began = performance.now();
    const left = () => Math.max(0, PAGE_WAIT_MS - (performance.now() - began));
    const laid = (message: FromFrame) => (message.kind === "laid" ? message.height : null);
    let height: number | null;
    if (!frame) {
      height = await loadFrame(screen, composed, pageWidth, laid, left());
    } else {
      place(pageWidth, frameHeight(screen));
      version += 1;
      const asked = version;
      let seen = false;
      const answer = next((message) => {
        // Its height said after its own change is drawn, never an earlier page's.
        if (message.kind === "drawn" && message.version === asked) seen = true;
        return seen ? laid(message) : null;
      }, left());
      post({
        kind: "morph",
        ...composed.live,
        html: htmlDataOf(composed.document),
        animate: false,
        marked: false,
        version: asked,
      });
      height = await answer;
    }
    if (height !== null) measured(screen, Math.max(1, height), false);
    return height;
  }

  /** A new frame loading the page, until `pick` takes a message of it; null when `ms` pass first. */
  function loadFrame<T>(
    screen: string,
    composed: ComposedScreen,
    pageWidth: number,
    pick: (message: FromFrame) => T | null,
    ms: number,
  ): Promise<T | null> {
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    // Over everything with one column in the window, where the browser keeps drawing it at
    // full pace, and seen by nobody: a frame wholly out of the window, under another element
    // or wholly see-through gets about one frame a second to draw in (Chrome 159); one a
    // thousandth opaque is drawn at once and changes no pixel by a step.
    Object.assign(frame.style, {
      position: "fixed",
      top: "0",
      opacity: "0.001",
      zIndex: "2147483647",
      border: "0",
      pointerEvents: "none",
    });
    place(pageWidth, frameHeight(screen));
    version = 0;
    frame.srcdoc = composed.document;
    const loaded = next(pick, ms);
    document.body.append(frame);
    return loaded;
  }

  async function drawPage(
    screen: string,
    composed: ComposedScreen,
    pageWidth: number,
    width: number,
    pictures: Promise<ReadonlyArray<HandedPicture>>,
  ): Promise<FrameStill | null> {
    const began = performance.now();
    const left = () => Math.max(0, PAGE_WAIT_MS - (performance.now() - began));
    if (!frame) {
      const loaded = await loadFrame(
        screen,
        composed,
        pageWidth,
        (message) => {
          // Laid out with its fonts, it stands at its height while its pictures come and it is drawn.
          if (message.kind === "laid") measured(screen, Math.max(1, message.height), false);
          return message.kind === "whole" ? true : null;
        },
        left(),
      );
      if (loaded === null) return null;
    } else {
      place(pageWidth, frameHeight(screen));
      version += 1;
      const asked = version;
      const drawn = next(
        (message) => (message.kind === "drawn" && message.version === asked ? true : null),
        left(),
      );
      post({
        kind: "morph",
        ...composed.live,
        html: htmlDataOf(composed.document),
        animate: false,
        marked: false,
        version: asked,
      });
      if ((await drawn) === null) return null;
    }
    const id = ++nextId;
    const answer = next((message) => {
      // A page changed in place says its height once drawn, its fonts in: its box stands so now.
      if (message.kind === "laid") measured(screen, Math.max(1, message.height), false);
      return message.kind === "still" && message.id === id ? message : null;
    }, left());
    post({
      kind: "still",
      id,
      width,
      frame: { width: pageWidth, height: frame?.clientHeight ?? frameHeight(screen) },
      pictures: await pictures,
    });
    const still = await answer;
    if (!still?.bitmap || !still.page) return null;
    // What the page holds, as a live frame says it: the canvas lays the screen out by it, and the
    // picture, drawn as tall, is of the frame it lays out.
    if (still.holds !== null) measured(screen, Math.max(1, still.holds), still.settled);
    return {
      bitmap: still.bitmap,
      page: still.page,
      whole: still.whole,
      ...(still.settled ? { settled: true as const } : {}),
      ...(still.holds === null ? {} : { holds: Math.max(1, still.holds) }),
    };
  }
}

/** Where HTML-in-Canvas is missing, a picture is the export's own (`io/exportRuntime`). */
const drawsItself = () =>
  typeof CanvasRenderingContext2D !== "undefined" &&
  "drawElementImage" in CanvasRenderingContext2D.prototype;

async function exportStill(
  state: DesignSession,
  screen: string,
  width: number,
): Promise<(FrameStill & { readonly holds: number; readonly settled: true }) | null> {
  try {
    const drawn = await drawScreen(state, screen, null);
    const blob = await rasterize(drawn, width / Math.max(1, drawn.width), "image/png");
    const bitmap = await createImageBitmap(blob);
    return {
      bitmap,
      page: { width: drawn.width, height: drawn.height },
      whole: drawn.missing.length === 0,
      // The export's frame draws once its faces are ready and every picture is decoded, with no
      // wait of its own that ends sooner (`exportRuntime`'s `settled`): never taken before they came.
      settled: true,
      holds: drawn.holds,
    };
  } catch {
    return null;
  }
}

export function createPageStills(store: DesignSessionStore): PageStillsMaker {
  const kept = new Map<string, Kept>();
  /** Pages whose picture failed, by the page it was of and how many times in a row (`stillNeed`). */
  const failures = new Map<string, { readonly key: string; readonly times: number }>();
  /** Screens whose picture left out a part it could not read (a photo of a site without CORS). */
  const partial = new Map<string, string>();
  /**
   * Screens whose last picture lacked a part, by the page it was of (`pageOf`'s key, a live
   * page's drawing) and the app's reads of the design's own pictures by then (`OwnPictures.ended`):
   * made again once another has come in, else it stands as it is.
   */
  const lacking = new Map<
    string,
    { readonly key: string; readonly drawn: number; readonly ended: number }
  >();
  const told = new Set<(screen: string) => void>();
  let wants: ReadonlyArray<{
    readonly screen: string;
    readonly width: number;
    readonly enough?: number;
    readonly seen?: true;
  }> = [];
  let inputs: StillInputs | null = null;
  /** Each screen's page as last asked: what it is made from, a name of its own, composed once asked. */
  const pages = new Map<
    string,
    {
      readonly from: readonly unknown[];
      readonly key: string;
      readonly composed: () => ComposedScreen;
      readonly composedWith: (bytes: NonNullable<ComposeInput["bytes"]>) => ComposedScreen;
      /** What it is drawn from as one name that outlives the page (`pageContentKey`), asked once. */
      readonly content: () => Promise<string | null>;
    }
  >();
  /**
   * When each page last changed while shown, and the word that it has rested since: its picture
   * of the newest page stands for it only then (`pictureIsNow`).
   */
  const changedAt = new Map<string, { at: number; timer: ReturnType<typeof setTimeout> }>();
  const changedNow = (screen: string) => {
    clearTimeout(changedAt.get(screen)?.timer);
    changedAt.set(screen, {
      at: performance.now(),
      timer: setTimeout(() => tell(screen), PAGE_RESTS_MS),
    });
  };
  /** Pages laid out for their height alone, by the page laid: each page once. */
  const laid = new Map<string, string>();
  /** Pages whose height was measured with every face and picture in: no guess replaces it. */
  const trueHeights = new Set<string>();
  /**
   * Pages whose picture was taken before every face and picture was in, by the page it showed and
   * how many times: taken again, later each time, until one is or `retakeAfter` gives up.
   */
  const retakes = new Map<
    string,
    {
      readonly key: string;
      readonly times: number;
      due: boolean;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  const retakeLater = (screen: string, key: string) => {
    const before = retakes.get(screen);
    clearTimeout(before?.timer);
    const times = before?.key === key ? before.times + 1 : 0;
    const entry: {
      key: string;
      times: number;
      due: boolean;
      timer?: ReturnType<typeof setTimeout>;
    } = {
      key,
      times,
      due: false,
    };
    const after = retakeAfter(times);
    // Given up, the entry stays: a sharper picture of the same page asks no new round.
    if (after !== null)
      entry.timer = setTimeout(() => {
        entry.due = true;
        pump();
      }, after);
    retakes.set(screen, entry);
  };
  /** Pages looked for in the browser's memory, by the page asked for: each page once. */
  const recalled = new Map<string, string>();
  const recalling = new Set<string>();
  let pageCount = 0;
  let workers: Array<ReturnType<typeof makeWorker>> = [];
  let idle = new Set<number>();
  /** Pictures being made, by screen: the bytes each will hold, which the budget counts already. */
  const making = new Map<string, number>();
  let moving: ReturnType<typeof watchViewMoving> | null = null;
  let unsubscribe = () => {};
  let running = false;
  /** Which start the frames belong to: a run from before a stop gives nothing back. */
  let started = 0;
  const own = ownPictures(() => pump());
  /** What the design's pages name from other addresses, read once for every worker's page. */
  const bytes = pageBytes();
  /**
   * The first page a worker loads goes as today, its frame reading what it names itself while the
   * app reads it for the pages after: waiting for the app's read first made it stand 140 ms later
   * on a fast link (harness, five loads); every later page takes what was read.
   */
  let firstSent = false;
  const waitFor = (ms: number) => {
    if (firstSent) return ms;
    firstSent = true;
    return 0;
  };
  /** A live frame that drew no picture, by the drawing it could not: asked again at the next. */
  const liveMissed = new Map<string, number>();

  /**
   * A screen's page as its frame would load it now; null for a screen gone. Named by what it is
   * made from, so a page is composed only when it is drawn (a long screen takes milliseconds).
   */
  const pageOf = (state: DesignSession, screen: string) => {
    const text = state.files.get(screen)?.text;
    if (text === undefined || !inputs) return null;
    const { inputs: composeInputs, tailwind } = inputs;
    const shown = shownAsOf(state, screen);
    const built = inputs.built?.get(screen);
    // By what they hold, never by identity: a canvas mounted again finds its pictures current.
    const from = [
      text,
      composeInputs.key,
      tailwind,
      built,
      shown.theme,
      shown.variant,
      shown.axes,
      JSON.stringify(shown.cardGround),
      shown.paper,
    ];
    const known = pages.get(screen);
    if (known && known.from.every((each, index) => each === from[index])) return known;
    if (known) changedNow(screen);
    let content: Promise<string | null> | undefined;
    const made = {
      from,
      content: () => (content ??= pageContentKey(text, composeInputs, tailwind, built, shown)),
      key: String(++pageCount),
      // Composed when drawn and not kept: a thousand pages' documents held a few hundred MB.
      // With the inputs as they are then: a picture's address renewed since keys no page anew.
      composed: () => composeFrame(text, inputs?.inputs ?? composeInputs, tailwind, built, shown),
      /** The same, with what it loads that the app read written in (`pageBytes`): a worker's page. */
      composedWith: (bytes: NonNullable<ComposeInput["bytes"]>) =>
        composeFrame(text, inputs?.inputs ?? composeInputs, tailwind, built, shown, bytes),
    };
    pages.set(screen, made);
    return made;
  };

  /** A screen gone takes its picture with it. */
  const sweep = (state: DesignSession) => {
    for (const [screen, entry] of kept) {
      if (state.files.has(screen)) continue;
      entry.still.bitmap.close();
      kept.delete(screen);
      pages.delete(screen);
      clearTimeout(changedAt.get(screen)?.timer);
      changedAt.delete(screen);
      failures.delete(screen);
      partial.delete(screen);
      lacking.delete(screen);
      grounds.delete(screen);
      tell(screen);
    }
  };

  const colours = { theme: undefined as string | null | undefined, of: pageTheme(null) };
  const grounds = new Map<
    string,
    {
      readonly text: string;
      readonly shown: string | null;
      readonly paper: boolean;
      readonly ground: string;
    }
  >();

  const tell = (screen: string) => {
    for (const listener of told) listener(screen);
  };

  /**
   * A page with no picture yet is first looked for in the browser's memory, by all it is drawn
   * from: kept from an earlier opening, it stands at once at the height it stood, and no frame
   * draws it. True while it is looked for.
   */
  const recall = (screen: string, page: NonNullable<ReturnType<typeof pageOf>>): boolean => {
    if (recalled.get(screen) === page.key) return recalling.has(screen);
    recalled.set(screen, page.key);
    recalling.add(screen);
    const generation = started;
    // The memory answers in milliseconds; one that does not is not waited for: a frame draws the
    // page meanwhile, and a picture the memory brings later still stands until the frame's comes.
    // Not found in time, or at all: the page has no picture to stand as yet, which is told.
    const looked = () => {
      if (!recalling.delete(screen)) return;
      if (!kept.has(screen)) tell(screen);
      pump();
    };
    const late = setTimeout(looked, RECALL_WAIT_MS);
    void page
      .content()
      .then((content) => (content === null ? null : pagePicture(content)))
      .then(async (memory) => {
        if (memory === null) return;
        const bitmap = await createImageBitmap(memory.picture);
        const state = store.getState();
        if (generation !== started || kept.has(screen) || pageOf(state, screen)?.key !== page.key) {
          bitmap.close();
          return;
        }
        // Kept only as taken with every face and picture in: the page's height.
        measured(screen, memory.height, true);
        keep(
          screen,
          page.key,
          { bitmap, page: memory.page, whole: true, settled: true, holds: memory.height },
          state.drawn.get(screen) ?? 0,
        );
      })
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(late);
        looked();
      });
    return true;
  };

  /** Lays the page out in a worker for its height alone; its picture is drawn in a later turn. */
  const layOut = async (
    screen: string,
    page: NonNullable<ReturnType<typeof pageOf>>,
    worker: number,
  ) => {
    const generation = started;
    making.set(screen, 0);
    try {
      const painter = workers[worker];
      const state = store.getState();
      // A page that hung is let go with its frame, as one being drawn is: the next loads anew.
      const composed = painter ? await bytes.inline(page.composedWith, waitFor(LAY_WAIT_MS)) : null;
      if (
        painter &&
        composed !== null &&
        generation === started &&
        (await painter.lay(screen, composed, pageWidthOf(state, screen))) === null
      )
        painter.reset();
    } finally {
      if (generation === started) {
        making.delete(screen);
        idle.add(worker);
      }
    }
    if (generation === started) pump();
  };

  /**
   * Pages whose whole picture is owed to the browser's memory: kept once the design rests some
   * seconds, is let go or its tab hidden, never between two presses (encoding one cost the page
   * 8 to 11 ms a press while somebody nudged). A picture redrawn meanwhile is kept as it is then.
   */
  const owed = new Map<string, NonNullable<ReturnType<typeof pageOf>>>();
  let owedTimer: ReturnType<typeof setTimeout> | undefined;
  const keepOwed = () => {
    clearTimeout(owedTimer);
    const pages = [...owed];
    owed.clear();
    for (const [screen, page] of pages) void keepInMemory(screen, page);
  };
  const remember = (
    screen: string,
    page: NonNullable<ReturnType<typeof pageOf>>,
    made: FrameStill,
  ) => {
    // Only a whole picture taken with every face and picture in is the page's to keep.
    if (!made.whole || made.settled !== true) return;
    owed.set(screen, page);
    clearTimeout(owedTimer);
    owedTimer = setTimeout(keepOwed, KEPT_AFTER_REST_MS);
  };
  /** The page's picture as it stands, written off the page's thread and kept under its content key. */
  const keepInMemory = async (screen: string, page: NonNullable<ReturnType<typeof pageOf>>) => {
    const content = await page.content();
    const state = store.getState();
    const entry = kept.get(screen);
    // Changed since, or gone: a picture of what it was is no picture of it. Its height is the one
    // measured with it, every face and picture in, never a guess that stood meanwhile.
    const height = entry?.settled === true ? entry.holds : undefined;
    if (content === null || height === undefined || entry?.key !== page.key) return;
    const width = Math.min(KEPT_PAGE_WIDTH, entry.still.bitmap.width);
    const picture = await encodedPicture(entry.still.bitmap, width);
    if (picture === null) return;
    holdPagePicture(content, {
      picture,
      width,
      page: entry.still.page,
      height,
      design: state.path,
    });
  };
  const hidden = () => {
    if (document.visibilityState === "hidden") keepOwed();
  };

  const keep = (screen: string, key: string, made: FrameStill, drawn: number) => {
    const before = kept.get(screen);
    const still: PageStill = {
      screen,
      drawn,
      width: made.bitmap.width,
      bitmap: made.bitmap,
      page: made.page,
      settled: made.settled === true,
    };
    kept.set(screen, {
      still,
      key,
      used: performance.now(),
      settled: made.settled === true,
      holds: made.holds,
    });
    if (made.settled === true) retakes.delete(screen);
    else retakeLater(screen, key);
    failures.delete(screen);
    // A picture with a part it could not read stands where nothing better can, never as true.
    if (made.whole) partial.delete(screen);
    else partial.set(screen, key);
    if (before && before.still.bitmap !== made.bitmap) before.still.bitmap.close();
    tell(screen);
    fit();
  };

  /** The bytes a picture of a screen `width` wide holds. */
  const bytesAt = (state: DesignSession, screen: string, width: number) =>
    width * Math.max(1, Math.round(width * tallOf(state, screen))) * 4;
  /** What this design's pictures hold, those being made included. */
  const held = () => {
    let bytes = 0;
    for (const entry of kept.values()) bytes += bytesOf(entry.still);
    for (const under of making.values()) bytes += under;
    return bytes;
  };
  /** What the tab leaves this design: the budget less what its other designs hold. */
  const budget = () => {
    let others = 0;
    for (const each of designsInTab()) if (each !== member) others += each.bytes();
    return Math.max(0, PICTURE_BYTES - others);
  };
  /**
   * Within the budget: pictures no longer wanted go, oldest first; then the wanted ones wider than
   * the budget gives them are made smaller from themselves, farthest first, until a worker draws
   * them at their width (a picture owed is always made: `stillNeed`).
   */
  const fit = () => {
    let bytes = held();
    const room = budget();
    if (bytes <= room) return;
    const wanted = new Map(wants.map((want) => [want.screen, want.width]));
    const oldest = [...kept].filter(([screen]) => !wanted.has(screen));
    oldest.sort((a, b) => a[1].used - b[1].used);
    for (const [screen, entry] of oldest) {
      if (bytes <= room) return;
      bytes -= bytesOf(entry.still);
      entry.still.bitmap.close();
      kept.delete(screen);
      tell(screen);
    }
    for (const { screen, width } of wants.toReversed()) {
      if (bytes <= room) return;
      const entry = kept.get(screen);
      if (!entry || entry.still.width <= width) continue;
      bytes -= bytesOf(entry.still) - bytesAt(store.getState(), screen, width);
      shrink(screen, entry, width);
    }
  };
  /** Pictures being made smaller from themselves now. */
  const shrinking = new Set<Kept>();
  /** A kept picture made smaller from itself: the old one stands until the smaller one comes. */
  const shrink = (screen: string, entry: Kept, width: number) => {
    if (shrinking.has(entry)) return;
    shrinking.add(entry);
    const { bitmap } = entry.still;
    const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
    void createImageBitmap(bitmap, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "high",
    })
      .then((smaller) => {
        if (kept.get(screen) !== entry) return smaller.close();
        keep(
          screen,
          entry.key,
          {
            bitmap: smaller,
            page: entry.still.page,
            whole: partial.get(screen) !== entry.key,
            ...(entry.settled ? { settled: true as const } : {}),
            ...(entry.holds === undefined ? {} : { holds: entry.holds }),
          },
          entry.still.drawn,
        );
      })
      .catch(() => undefined)
      .finally(() => shrinking.delete(entry));
  };
  /** Shown no more (another design is): every picture as small as `HELD_WIDTH`, made smaller from itself. */
  const shrinkAll = () => {
    for (const [screen, entry] of kept)
      if (entry.still.width > HELD_WIDTH) shrink(screen, entry, HELD_WIDTH);
  };
  const member: InTab = { running: () => running, bytes: held, shrink: shrinkAll };
  inTab.add(new WeakRef(member));

  /** What a wanted screen still needs: a picture at all, of what it shows now, and as sharp. */
  const needs = (
    state: DesignSession,
    want: { readonly screen: string; readonly width: number; readonly enough?: number },
  ) => {
    const page = pageOf(state, want.screen);
    if (!page) return null;
    const entry = kept.get(want.screen);
    const live = state.frame(want.screen) !== undefined && state.frame(want.screen) !== null;
    const drawn = state.drawn.get(want.screen) ?? 0;
    const lack = lacking.get(want.screen);
    const failed = failures.get(want.screen);
    const need = stillNeed({
      key: page.key,
      width: want.width,
      ...(want.enough === undefined ? {} : { enough: want.enough }),
      live,
      drawn,
      missed: liveMissed.get(want.screen),
      failures: failed?.key === page.key ? failed.times : 0,
      lacks:
        lack?.key === page.key && (!live || lack.drawn === drawn) && lack.ended === own.ended(),
      // Taken before its faces or pictures came: again, once its time is due.
      again:
        lack?.key === page.key ||
        (retakes.get(want.screen)?.key === page.key && retakes.get(want.screen)?.due === true),
      kept:
        entry === undefined
          ? undefined
          : {
              key: entry.key,
              drawn: entry.still.drawn,
              width: entry.still.width,
              page: entry.still.page,
            },
    });
    return need === null ? null : { page, ...need };
  };
  const rested = () => moving !== null && moving.stillFor() >= REST_MS;
  /**
   * When each page's drawing last changed. A live page drawn anew (a nudge, a key held) shows
   * itself: its picture, which nobody sees while the frame stands, waits until the drawing rests
   * `REST_MS`, or until the view begins to move, when the frame may give way to it.
   */
  const changed = new Map<string, { readonly drawn: number; readonly at: number }>();
  const changedLately = (state: DesignSession, screen: string) => {
    const drawn = state.drawn.get(screen) ?? 0;
    const last = changed.get(screen);
    const at = performance.now();
    if (last === undefined) {
      changed.set(screen, { drawn, at: -Infinity });
      return 0;
    }
    if (last.drawn !== drawn) changed.set(screen, { drawn, at });
    const since = at - (last.drawn !== drawn ? at : last.at);
    return since >= REST_MS ? 0 : REST_MS - since;
  };

  const run = async (
    want: { readonly screen: string; readonly width: number },
    page: NonNullable<ReturnType<typeof pageOf>>,
    worker: number | null,
    /** Its live frame pictures it (`stillNeed`); else a worker does. */
    byFrame: boolean,
  ) => {
    const { screen, width } = want;
    const generation = started;
    const retake = retakes.get(screen);
    if (retake !== undefined) retake.due = false;
    /** The canvas closed meanwhile, or opened again with workers of its own: it says nothing more. */
    const over = () => !running || generation !== started;
    const painter = worker === null ? undefined : workers[worker];
    const state = store.getState();
    making.set(screen, bytesAt(state, screen, width));
    const drawn = state.drawn.get(screen) ?? 0;
    const live = byFrame ? state.frame(screen) : null;
    const ended = own.ended();
    let made: FrameStill | null = null;
    /**
     * No picture came of this text: tried again once (a fresh frame), then given up, and the page
     * stands as its last picture or its own live frame (`useLiveScreens`).
     */
    const failed = () => {
      if (over()) return;
      const before = failures.get(screen);
      failures.set(screen, {
        key: page.key,
        times: before?.key === page.key ? before.times + 1 : 1,
      });
      tell(screen);
    };
    try {
      // Read as the page loads (a worker's), or at once (a live page's): over by then, mostly.
      const pictures = drawsItself() ? own.handed(state, inputs, HANDED_WAIT_MS) : null;
      if (live) made = pictures ? await live.still(width, await pictures) : null;
      else if (!drawsItself()) {
        const drawn = await exportStill(state, screen, width);
        // What the page holds, as a worker's frame says it: the canvas stands the page that tall.
        if (drawn) measured(screen, Math.max(1, drawn.holds), true);
        else failed();
        made = drawn;
      } else if (painter) {
        const pageWidth = pageWidthOf(state, screen);
        // What the page names from other addresses goes in as bytes the app read once.
        const composed = await bytes.inline(page.composedWith, waitFor(HANDED_WAIT_MS));
        // Closed meanwhile: nothing is drawn, and it is no failure of the page.
        const drawn = over()
          ? undefined
          : await painter.draw(screen, composed, pageWidth, width, pictures!);
        // A page that hung is let go of with its frame: the next page loads in a new one.
        if (drawn === "again") painter.reset();
        else if (drawn === null) {
          painter.reset();
          failed();
        } else if (drawn !== undefined) made = drawn;
      }
      // A live page that could not draw itself (no HTML-in-Canvas) is pictured the export's way.
      if (live && !made && !drawsItself()) made = await exportStill(state, screen, width);
      if (live && !made && !over()) liveMissed.set(screen, drawn);
    } finally {
      if (generation === started) {
        making.delete(screen);
        if (worker !== null) idle.add(worker);
      }
    }
    if (over()) {
      made?.bitmap.close();
      return;
    }
    if (made?.whole) lacking.delete(screen);
    else if (made) {
      lacking.set(screen, { key: page.key, drawn, ended });
      // The last whole picture stays: one that lacks a part is never drawn as if it were whole.
      // With none, it stands only where no read under way may bring the part (another site's).
      const before = kept.get(screen);
      if ((before && partial.get(screen) !== before.key) || own.reading()) {
        made.bitmap.close();
        made = null;
        // The page has no true picture now: told, so that in sight its frame shows it.
        tell(screen);
      }
    }
    if (made) {
      keep(screen, page.key, made, drawn);
      remember(screen, page, made);
    }
    pump();
  };

  let pumpQueued = false;
  /** Starts what is wanted next, nearest first, as frames come free; nothing while the view moves. */
  const pump = () => {
    // A tab nobody sees draws nothing: it is drawn again as it is shown (`visibilitychange`).
    if (!running || !moving || pumpQueued || document.hidden) return;
    if (moving.moving()) {
      // The view begins to move: a live page's picture held back for its drawing to rest is made
      // now, while its frame stands, so the page never steps back to the picture before it.
      const state = store.getState();
      for (const want of wants) {
        if (making.has(want.screen) || !kept.has(want.screen)) continue;
        const need = needs(state, want);
        if (need?.live && need.first)
          void run({ ...want, width: need.width }, need.page, null, true);
      }
      pumpQueued = true;
      moving.whenStill(() => {
        pumpQueued = false;
        pump();
      });
      return;
    }
    const state = store.getState();
    // While something moves on the canvas (a hand, a drag, a glide) one frame draws at a time:
    // a busy frame holds the page's own frames back.
    const allowed =
      state.hands.length > 0 || state.drag !== null || state.gliding ? 1 : workers.length;
    let sharper = false;
    /** The soonest a live page's held-back picture is due. */
    let resting = Infinity;
    /**
     * Starts one pass's pictures, nearest first (of the pages in sight only, `seen`); true when no
     * frame is free or the budget is full, and what is left waits for one to end.
     */
    const draw = (pass: "first" | "sharper", seen: boolean): boolean => {
      for (const want of wants) {
        if (making.has(want.screen) || (seen && want.seen !== true)) continue;
        if (!kept.has(want.screen)) {
          const page = pageOf(state, want.screen);
          if (page && recall(want.screen, page)) continue;
        }
        const need = needs(state, want);
        if (!need) continue;
        if (need.first !== (pass === "first")) continue;
        if (!need.first && !rested()) {
          sharper = true;
          continue;
        }
        const asked = { screen: want.screen, width: need.width };
        // Beside what is held and being made, within the budget: past it one at a time, the next
        // asked again as one ends.
        if (making.size > 0 && held() + bytesAt(state, want.screen, need.width) > budget())
          return true;
        if (need.live) {
          // Leaving (its frame given up, or about to be), it is made at once.
          const wait =
            kept.has(want.screen) && state.live.includes(want.screen)
              ? changedLately(state, want.screen)
              : 0;
          if (wait > 0) {
            resting = Math.min(resting, wait);
            continue;
          }
          void run(asked, need.page, null, true);
          continue;
        }
        const worker = idle.values().next();
        if (worker.done || workers.length - idle.size >= allowed) return true;
        idle.delete(worker.value);
        void run(asked, need.page, worker.value, false);
        // One page composed and sent a frame: the canvas's own frame keeps its time.
        if (idle.size > 0) {
          cancelAnimationFrame(nextFrame);
          nextFrame = requestAnimationFrame(pump);
        }
        return true;
      }
      return false;
    };
    /**
     * Lays out the wanted pages (of those in sight, or of the rest) for their height alone, in a
     * frame without their picture: the boxes stand at their true sizes while the pictures, which
     * wait for photos and easing, come after. True when no frame is free.
     */
    const lay = (seen: boolean): boolean => {
      for (const want of wants) {
        if ((want.seen === true) !== seen) continue;
        if (making.has(want.screen) || kept.has(want.screen) || recalling.has(want.screen))
          continue;
        if (state.heights.has(want.screen) || state.frame(want.screen)) continue;
        const page = pageOf(state, want.screen);
        if (!page || laid.get(want.screen) === page.key) continue;
        if (recall(want.screen, page)) continue;
        const worker = idle.values().next();
        if (worker.done || workers.length - idle.size >= allowed) return true;
        idle.delete(worker.value);
        laid.set(want.screen, page.key);
        void layOut(want.screen, page, worker.value);
      }
      return false;
    };
    // What is in sight first, its heights and then its first pictures; then the rest's heights.
    if (lay(true) || draw("first", true) || lay(false)) return;
    // Every wanted page's first picture before any sharper one.
    if (draw("first", false) || draw("sharper", false)) return;
    // Sharper pictures wait for the view to rest, a live page's for its drawing to: asked again then.
    if ((sharper && !rested()) || resting < Infinity) {
      clearTimeout(restTimer);
      restTimer = setTimeout(pump, Math.min(sharper && !rested() ? REST_MS : Infinity, resting));
    }
  };
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  // Heights the workers measured, said to the session once a frame: one layout for them all.
  const heightsToSay = new Map<string, number>();
  let heightsFrame = 0;
  const sayHeights = () => {
    heightsFrame = 0;
    const measured = new Map(heightsToSay);
    heightsToSay.clear();
    store.getState().setHeights(measured);
  };
  /**
   * A page's height as a frame measured it. Only one measured with every face and picture in
   * replaces what stands; one measured sooner (`laid`, a picture taken before they came) stands only
   * where nothing does, as a guess, and never outlives the first true one.
   */
  const measured = (screen: string, holds: number, settled: boolean) => {
    if (settled) {
      trueHeights.add(screen);
      const { path, files } = store.getState();
      const text = files.get(screen)?.text;
      const theme = files.get("theme.css")?.text ?? null;
      if (text !== undefined) keepMeasured(path, screen, text, theme, holds);
    } else if (trueHeights.has(screen) || store.getState().heights.has(screen)) return;
    heightsToSay.set(screen, holds);
    heightsFrame ||= requestAnimationFrame(sayHeights);
  };
  let nextFrame = 0;

  return {
    now: (screen) => {
      const entry = kept.get(screen);
      if (entry) entry.used = performance.now();
      return entry?.still;
    },
    isNow: (screen) => {
      const state = store.getState();
      const page = pageOf(state, screen);
      if (!page) return null;
      const entry = kept.get(screen);
      // Not kept yet, and the browser's memory not asked or not answered: not known yet.
      if (!entry && (recalled.get(screen) !== page.key || recalling.has(screen))) return null;
      return pictureIsNow({
        kept: entry === undefined ? undefined : { key: entry.key, drawn: entry.still.drawn },
        key: page.key,
        drawn: state.drawn.get(screen) ?? 0,
        changedAt: changedAt.get(screen)?.at,
        now: performance.now(),
      });
    },
    want: (next) => {
      const state = store.getState();
      const widths = stillWidths(
        next.map((want) => ({ ...want, tall: tallOf(state, want.screen) })),
        budget(),
      );
      wants = next.map((want) => {
        const width = widths.get(want.screen) ?? want.width;
        // The budget may give less than is enough: then what it gives is.
        return {
          screen: want.screen,
          width,
          ...(want.enough === undefined ? {} : { enough: Math.min(want.enough, width) }),
          ...(want.seen === true ? { seen: true as const } : {}),
        };
      });
      const at = performance.now();
      for (const want of next) {
        const entry = kept.get(want.screen);
        if (entry) entry.used = at;
      }
      fit();
      pump();
    },
    subscribe: (listener) => {
      told.add(listener);
      return () => told.delete(listener);
    },
    ground: (screen) => {
      const state = store.getState();
      const text = state.files.get(screen)?.text;
      if (text === undefined) return null;
      // The design's colours over its library's: a design on a system names the system's.
      const theme = `${state.library?.files.get("theme.css")?.text ?? ""}\n${state.files.get("theme.css")?.text ?? ""}`;
      if (colours.theme !== theme) {
        colours.of = pageTheme((colours.theme = theme));
        grounds.clear();
      }
      // Read once a text: the stage asks every page still without a picture at each drawing.
      const known = grounds.get(screen);
      const paper = paperShown(state, screen);
      if (
        known &&
        known.text === text &&
        known.shown === state.screenTheme &&
        known.paper === paper
      )
        return known.ground;
      const tree = state.tree(screen);
      // A thing lying loose stands on no ground of its own (`looseThingOf`): the canvas shows; but
      // for words kept on their paper where they would not be read on it (`paperShown`).
      const loose =
        !paper && tree !== null && looseThingOf(tree, state.files.get("theme.css")?.text ?? null);
      const ground = loose
        ? "transparent"
        : groundOf({ tree, text }, colours.of, state.screenTheme);
      grounds.set(screen, { text, shown: state.screenTheme, paper, ground });
      return ground;
    },
    failed: (screen) => {
      const page = pageOf(store.getState(), screen);
      if (!page) return false;
      const given = failures.get(screen);
      return pictureFailed({
        key: page.key,
        givenUp: given !== undefined && given.times >= FAILS_GIVEN_UP ? given.key : undefined,
        partial: partial.get(screen),
        lacking: lacking.get(screen)?.key,
        kept: kept.get(screen)?.key,
      });
    },
    compose: (next) => {
      inputs = next;
      if (running) own.read(store.getState(), inputs);
      pump();
    },
    start: () => {
      if (running) return;
      running = true;
      started += 1;
      // The tab's other designs, shown no more, stand small: this one takes the budget.
      for (const each of designsInTab()) if (each !== member && !each.running()) each.shrink();
      document.addEventListener("visibilitychange", pump);
      document.addEventListener("visibilitychange", hidden);
      window.addEventListener("pagehide", keepOwed);
      workers = Array.from({ length: drawsItself() ? WORKERS : 1 }, () =>
        makeWorker((screen) => viewportOf(store.getState(), screen), measured),
      );
      idle = new Set(workers.map((_, index) => index));
      moving = watchViewMoving(store, () => {
        for (const worker of workers) worker.park(true);
        moving?.whenStill(() => {
          for (const worker of workers) worker.park(false);
          pump();
        });
      });
      // A page changed, a live frame drew again or came: what is wanted may need more.
      unsubscribe = store.subscribe((now, before) => {
        if (now.files !== before.files) sweep(now);
        if (now.assets !== before.assets || now.library !== before.library) own.read(now, inputs);
        if (
          now.files !== before.files ||
          now.drawn !== before.drawn ||
          now.painted !== before.painted ||
          now.hands !== before.hands ||
          now.drag !== before.drag ||
          now.gliding !== before.gliding ||
          now.live !== before.live
        )
          pump();
      });
      sweep(store.getState());
      own.read(store.getState(), inputs);
      pump();
    },
    standIn: (copy, of) => {
      const entry = kept.get(of);
      if (!entry || kept.has(copy)) return;
      void createImageBitmap(entry.still.bitmap).then(
        (bitmap) => {
          if (kept.has(copy) || !store.getState().files.has(copy)) return bitmap.close();
          // Of no page of its own: its own picture is made at once.
          kept.set(copy, {
            still: { ...entry.still, screen: copy, bitmap },
            key: "",
            used: performance.now(),
            settled: false,
            holds: undefined,
          });
          tell(copy);
          pump();
        },
        () => undefined,
      );
    },
    stop: () => {
      running = false;
      document.removeEventListener("visibilitychange", pump);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", keepOwed);
      // The design let go: what it owes the browser's memory is kept now.
      keepOwed();
      pumpQueued = false;
      clearTimeout(restTimer);
      cancelAnimationFrame(nextFrame);
      cancelAnimationFrame(heightsFrame);
      heightsFrame = 0;
      heightsToSay.clear();
      unsubscribe();
      moving?.stop();
      moving = null;
      for (const worker of workers) worker.dispose();
      workers = [];
      idle.clear();
      making.clear();
      liveMissed.clear();
    },
  };
}

/** Each design session's pictures, as long as the session lives. */
const made = new WeakMap<DesignSessionStore, PageStillsMaker>();

/** The design session's pictures: kept with it, made while a canvas shows it. */
export function stillsOf(store: DesignSessionStore): PageStillsMaker {
  let stills = made.get(store);
  if (!stills) made.set(store, (stills = createPageStills(store)));
  return stills;
}

/** The design's pictures, made while the canvas calling this stands. */
export function usePageStillsMaker(
  store: DesignSessionStore,
  inputs: StillInputs,
): PageStillsMaker {
  const stills = stillsOf(store);
  useEffect(() => {
    stills.start();
    return stills.stop;
  }, [stills]);
  const { inputs: compose, tailwind, built } = inputs;
  useEffect(() => {
    stills.compose({ inputs: compose, tailwind, built });
  }, [stills, compose, tailwind, built]);
  return stills;
}
