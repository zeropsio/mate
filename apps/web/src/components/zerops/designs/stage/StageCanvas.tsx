/**
 * The stage under the live pages: every page that is not live, as the picture it drew of itself
 * (`PageStills`), drawn by the graphics card on one canvas, with every page's edge. It draws each
 * view in the same task the world's transform is written in, so a picture and a live page never
 * part by a pixel.
 */
import { looseThingOf } from "@t3tools/shared/design/loose";
import { use, useEffect, useRef } from "react";

import {
  SCREENS_GLIDE_MS,
  screenBox,
  useDesignSessionStore,
  type DesignSession,
  type DesignSessionState,
  heldPageBox,
} from "../designSession";
import type { PageStills } from "./pageStills";
import { FRAME_SHARPEST, PIECES_DRAWN } from "./closePiece";
import { watchClosePieces, type ClosePieces } from "./closePieces";
import {
  createStageDrawing,
  type StageColour,
  type StageLook,
  type StagePage,
} from "./stageDrawing";
import { HandedFrames } from "../frame/ScreenFrame";
import { BLANK } from "./ground";
import { createStageDrawing2d } from "./stageDrawing2d";
import { showsEmptyBlocks } from "./emptyBlocks";
import { frameShows } from "./pictureNow";
import { standOnStage } from "./stageStands";
import { PageStillsContext } from "./stillsContext";

/** The widest picture of a page asked for, in device pixels. */
const STILL_WIDEST = 4096;
/** A picture is never taller than this, in pixels: a long page far out is drawn smaller. */
const STILL_TALLEST = 8192;
/** How long a page no longer live keeps its frame at most, waiting for its picture. */
const LEAVES_WITHIN_MS = 4000;
/** Device pixels per page pixel below which a page is drawn twice as fine as it stands. */
const FAR_OUT = 0.4;
/** The view holds this long before the pictures it shows are asked for at its size. */
const WANTS_AFTER_MS = 150;

/** A colour the page's styles name, as straight sRGB: drawn once on a pixel and read back. */
function colourOf(css: string, pixel: CanvasRenderingContext2D): StageColour {
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255, a / 255];
}

/** CSS's `ease-out` (cubic-bezier(0, 0, 0.58, 1)), which the frames glide by: progress at `x`. */
function easeOut(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // x(t) = 3(1-t)t²·0.58 + t³ rises with t: halve until it meets x.
  let low = 0;
  let high = 1;
  let t = x;
  for (let i = 0; i < 24; i += 1) {
    t = (low + high) / 2;
    const at = 3 * (1 - t) * t * t * 0.58 + t * t * t;
    if (at < x) low = t;
    else high = t;
  }
  return 3 * (1 - t) * t * t + t * t * t;
}

/** A tidy's glide of the pages: each from where it stood, from `at` (ms), as the frames' does. */
interface Glide {
  readonly from: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
  readonly at: number;
}

/** The pages as the stage stands them now: where, how tall, dragged, gliding, pictured, covered. */
function pagesOf(
  state: DesignSession,
  stills: PageStills | null,
  glide: Glide | null,
  now: number,
  groundOf: (screen: string) => StageColour,
  scale: number,
  pieces: ClosePieces | null,
): ReadonlyArray<StagePage> {
  // Far out a page's picture, made smaller with filtering, stands over its live frame: the
  // browser rasters a frame scaled that far with its photos all steps and thin lines in dashes.
  const farOut = state.view.zoom * scale < FAR_OUT;
  const k = glide ? easeOut((now - glide.at) / SCREENS_GLIDE_MS) : 1;
  const pages: StagePage[] = [];
  const theme = state.files.get("theme.css")?.text ?? null;
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (!box) continue;
    const tree = state.tree(screen);
    const from = k < 1 ? glide?.from.get(screen) : undefined;
    const at = from
      ? { ...box, x: from.x + (box.x - from.x) * k, y: from.y + (box.y - from.y) * k }
      : box;
    const moved = heldPageBox(state, screen, at);
    const still = stills?.now(screen);
    const drawn = pieces?.now(screen);
    pages.push({
      screen,
      box: moved,
      ...(drawn
        ? {
            piece: {
              box: {
                x: moved.x + drawn.piece.x,
                y: moved.y + drawn.piece.y,
                width: drawn.piece.width,
                height: drawn.piece.height,
              },
              bitmap: drawn.bitmap,
            },
          }
        : {}),
      still,
      // Its own ground stands under its picture too: a first picture fades in over the page's
      // colour, never over the canvas's.
      ground: groundOf(screen),
      // A thing lying loose is no page: no edge round it (its ground is none: `stills.ground`).
      ...(tree !== null && looseThingOf(tree, theme) !== null ? { bare: true as const } : {}),
      // A frame that shows covers it; one let go of no longer does, gone or not yet. While a zoom
      // holds the frames as a picture, or far out but for the page typed in, those a dragged colour
      // shows on, those a walk draws in now and those showing empty blocks by name, each page's
      // picture of it as it is now stands over them; an old one, or none, never does.
      covered: frameShows({
        framed: state.framed.includes(screen),
        up: state.painted.has(screen),
        whole: state.standing.has(screen),
        picturesShown:
          state.zoomHeld ||
          (farOut &&
            state.editingText?.screen !== screen &&
            !state.previewing.includes(screen) &&
            !state.toned.includes(screen) &&
            !state.walkingIn.has(screen) &&
            !showsEmptyBlocks(state, screen)),
        pictureNow: stills?.isNow(screen) === true,
      }),
    });
  }
  return pages;
}

/**
 * The width of picture each page wants at this view: first those whose frames wait for their
 * picture to go, then nearest the view's middle first.
 */
function wantsOf(state: DesignSessionState, scale: number) {
  const { view, viewport } = state;
  const middle = {
    x: (viewport.width / 2 - view.x) / view.zoom,
    y: (viewport.height / 2 - view.y) / view.zoom,
  };
  const wants = state.screens.flatMap((screen) => {
    const box = screenBox(state, screen);
    if (!box) return [];
    const across = box.width * view.zoom * scale;
    const tallest = (STILL_TALLEST * box.width) / Math.max(1, box.height);
    // A page is asked for at the very pixels it stands at, so its text is as sharp as its live
    // page's; far out twice as fine and halved, as the browser rasters a live page there. The
    // pictures' budget gives that to the pages nearest the view, the farther ones less
    // (`stillWidths`), so a page panned into sight is sharp already.
    const far = view.zoom * scale < FAR_OUT;
    const most = Math.min(STILL_WIDEST, Math.max(1, Math.floor(tallest)));
    const width = Math.min(Math.ceil(across) * (far ? 2 : 1), most);
    const away = Math.hypot(
      box.x + box.width / 2 - middle.x,
      box.y + Math.min(box.height, viewport.height / view.zoom) / 2 - middle.y,
    );
    const seen =
      box.x * view.zoom + view.x < viewport.width &&
      (box.x + box.width) * view.zoom + view.x > 0 &&
      box.y * view.zoom + view.y < viewport.height &&
      (box.y + box.height) * view.zoom + view.y > 0;
    return [
      {
        screen,
        width,
        away,
        // Far out a picture from as many pixels as the page stands on serves (`stillNeed`).
        ...(far ? { enough: Math.min(Math.ceil(across), most) } : {}),
        ...(seen ? { seen: true as const } : {}),
      },
    ];
  });
  const leaving = (screen: string) =>
    state.framed.includes(screen) && !state.live.includes(screen) ? 0 : 1;
  return wants
    .toSorted((a, b) => leaving(a.screen) - leaving(b.screen) || a.away - b.away)
    .map(({ screen, width, enough, seen }) => ({
      screen,
      width,
      ...(enough === undefined ? {} : { enough }),
      ...(seen === undefined ? {} : { seen }),
    }));
}

export function StageCanvas() {
  const store = useDesignSessionStore();
  const stills = use(PageStillsContext);
  const handed = use(HandedFrames) !== null;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const probe = probeRef.current;
    if (!canvas || !probe) return;
    // A design handed on draws its folder's pictures, which are another origin's to the page (from
    // disk, at a link with no origin): the graphics card may not take them in, a 2D canvas may.
    const drawing = handed
      ? createStageDrawing2d(canvas)
      : createStageDrawing(canvas, () => draw());
    if (!drawing) return;
    const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    let look: StageLook = { edge: [0, 0, 0, 0] };
    const readLook = () => {
      const styles = getComputedStyle(probe);
      look = {
        edge: colourOf(styles.color, pixel),
      };
    };
    readLook();
    let scale = window.devicePixelRatio || 1;
    // Close up, a frame of another process is drawn stretched: the page draws the piece in sight
    // (where it can draw itself; a design handed on has its frames in its own process).
    const pieces =
      PIECES_DRAWN && !handed
        ? watchClosePieces(
            store,
            FRAME_SHARPEST,
            () => scale,
            () => later(),
          )
        : null;

    let queued = false;
    let frame = 0;
    let glide: Glide | null = null;
    let viewMoved = -Infinity;
    let restTimer: ReturnType<typeof setTimeout> | undefined;
    // Each page's own ground as its words say it, until its picture comes (the store keeps it per
    // page and text); each colour read once.
    const colours = new Map<string, StageColour>();
    const groundOf = (screen: string): StageColour => {
      // Not said: white, as a browser paints a document that says nothing of its ground.
      const css = stills?.ground(screen) ?? BLANK;
      let colour = colours.get(css);
      if (!colour) colours.set(css, (colour = colourOf(css, pixel)));
      return colour;
    };
    const draw = () => {
      queued = false;
      const state = store.getState();
      const now = performance.now();
      if (glide && now - glide.at >= SCREENS_GLIDE_MS) glide = null;
      const moving = now - viewMoved < WANTS_AFTER_MS;
      const pages = pagesOf(state, stills, glide, now, groundOf, scale, pieces);
      const { behind, resting } = drawing.draw(state.view, pages, look, state.shown, moving);
      // What stands now, said once the stage drew it: what lies on a page comes with the page.
      standOnStage(
        store,
        new Set(
          pages.flatMap((page) =>
            page.covered || drawing.holds(page.screen) ? [page.screen] : [],
          ),
        ),
      );
      // While the view moves its own steps draw; a frame of its own only for what no step draws.
      if ((behind || glide) && frame === 0 && !moving) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          draw();
        });
      }
      if ((resting || behind) && moving) {
        clearTimeout(restTimer);
        restTimer = setTimeout(draw, WANTS_AFTER_MS - (now - viewMoved) + 1);
      }
    };
    const later = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(draw);
    };

    const sized = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const device = entry.devicePixelContentBoxSize?.[0];
      const css = entry.contentRect.width;
      // The canvas's own pixels per CSS px: where the browser's ratio says otherwise (Firefox
      // headless at an emulated density), every page would be drawn that much too large.
      scale = device && css > 0 ? device.inlineSize / css : window.devicePixelRatio || 1;
      const width = device?.inlineSize ?? Math.round(css * scale);
      const height = device?.blockSize ?? Math.round(entry.contentRect.height * scale);
      drawing.resize(width, height, scale);
      draw();
    });
    // Its device pixels, so a change of screen density (another display, the browser's zoom) is
    // heard too; where the browser cannot say them, its CSS size.
    try {
      sized.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      sized.observe(canvas);
    }
    // A density the observer is not told of (an emulated one, some browsers): the media query is.
    let density: MediaQueryList | null = null;
    const densityChanged = () => {
      density?.removeEventListener("change", densityChanged);
      scale = window.devicePixelRatio || 1;
      density = window.matchMedia(`(resolution: ${String(scale)}dppx)`);
      density.addEventListener("change", densityChanged);
      const { width, height } = canvas.getBoundingClientRect();
      drawing.resize(Math.round(width * scale), Math.round(height * scale), scale);
      draw();
    };
    density = window.matchMedia(`(resolution: ${String(scale)}dppx)`);
    density.addEventListener("change", densityChanged);

    // The theme on the page's root decides the edge and the ground.
    const themed = new MutationObserver(() => {
      readLook();
      colours.clear();
      later();
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    let wantTimer: ReturnType<typeof setTimeout> | undefined;
    const want = () => {
      if (stills) stills.want(wantsOf(store.getState(), scale));
    };
    want();
    // A page no longer live keeps its frame until its picture shows what the frame shows.
    const leaving = new Map<string, ReturnType<typeof setTimeout>>();
    const letGo = (screen: string) => {
      clearTimeout(leaving.get(screen));
      leaving.delete(screen);
      store.getState().letFrameGo(screen);
    };
    const leave = (state: DesignSessionState) => {
      for (const screen of state.framed) {
        if (state.live.includes(screen)) {
          if (leaving.has(screen)) {
            clearTimeout(leaving.get(screen));
            leaving.delete(screen);
          }
          continue;
        }
        if (!stills || stills.isNow(screen) === true) letGo(screen);
        else if (!leaving.has(screen))
          leaving.set(
            screen,
            setTimeout(() => letGo(screen), LEAVES_WITHIN_MS),
          );
      }
    };
    const stopStore = store.subscribe((state, before) => {
      // A tidy glides the pages from where they stand now, as their frames' transition does.
      if (state.gliding && state.places !== before.places) {
        const now = performance.now();
        const shown = pagesOf(before, null, glide, now, groundOf, scale, null);
        glide = { from: new Map(shown.map((page) => [page.screen, page.box])), at: now };
      }
      // The theme shown on the pages gives them other grounds.
      if (state.screenTheme !== before.screenTheme || state.screenAxes !== before.screenAxes)
        later();
      if (state.view !== before.view) {
        viewMoved = performance.now();
        // The world's transform is written in this same task: the pictures move with it.
        draw();
      } else if (
        state.screens !== before.screens ||
        state.places !== before.places ||
        state.heights !== before.heights ||
        state.drag !== before.drag ||
        state.pulled !== before.pulled ||
        state.standing !== before.standing ||
        // A page changed or drawn anew, or its frame up: whether its picture stands for it.
        state.files !== before.files ||
        state.drawn !== before.drawn ||
        state.painted !== before.painted ||
        state.walkingIn !== before.walkingIn ||
        // A page's empty blocks are drawn by name in its frame while an agent is at work.
        state.working !== before.working ||
        state.framed !== before.framed ||
        state.previewing !== before.previewing ||
        state.toned !== before.toned ||
        state.zoomHeld !== before.zoomHeld
      ) {
        later();
      }
      if (state.framed !== before.framed || state.live !== before.live) {
        leave(state);
        want();
      }
      if (
        state.view !== before.view ||
        state.viewport !== before.viewport ||
        state.screens !== before.screens ||
        state.places !== before.places ||
        state.heights !== before.heights
      ) {
        clearTimeout(wantTimer);
        wantTimer = setTimeout(want, WANTS_AFTER_MS);
      }
    });
    const stopStills = stills?.subscribe((screen) => {
      if (leaving.has(screen)) leave(store.getState());
      later();
    });
    return () => {
      pieces?.stop();
      stopStore();
      stopStills?.();
      sized.disconnect();
      density?.removeEventListener("change", densityChanged);
      themed.disconnect();
      clearTimeout(wantTimer);
      for (const timer of leaving.values()) clearTimeout(timer);
      cancelAnimationFrame(frame);
      clearTimeout(restTimer);
      drawing.dispose();
    };
  }, [handed, stills, store]);

  return (
    <>
      <canvas
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full"
        ref={canvasRef}
      />
      {/* The pages' edge as the app's own styles name it; a page's ground is its own. */}
      <span aria-hidden className="hidden text-foreground/10" ref={probeRef} />
    </>
  );
}
