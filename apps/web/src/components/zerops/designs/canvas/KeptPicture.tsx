/**
 * What this person last saw of the design, standing from the canvas's first frame while its Mate is
 * read (`designMemory`): one picture of the view as it stood, moved with the view as the person
 * moves it, and faded away once the live canvas has drawn what stands in its view. Nothing on it
 * takes a press; the canvas under it takes the view's moves.
 *
 * And the keeping of it: once the canvas stands and its view has rested, while the browser is idle,
 * the pages in view are drawn into one picture from their own pictures (`PageStills`), never from
 * their text, and kept for the next opening.
 */
import { MOTION } from "@t3tools/shared/brand";
import { use, useEffect, useState } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { accountMemory } from "~/zerops/accountMemory";
import {
  forgetDesign,
  keepDesign,
  recallDesign,
  type DesignMemory,
} from "~/zerops/designs/designMemory";

import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionState,
} from "../designSession";
import type { PageStills } from "../stage/pageStills";
import { PageStillsContext } from "../stage/stillsContext";

/** How long the view rests before what it shows is kept. */
const KEEP_AFTER_MS = 1000;
/** The sharpest a kept picture is drawn: twice the page's pixels, as a sharp screen shows them. */
const KEPT_SCALE = 2;

/** The kept pictures standing over a canvas, by design, until a canvas has come in under them. */
const standing = accountMemory<string, { readonly url: string; readonly memory: DesignMemory }>(4);

/** Whether the kept picture stands: being looked for, standing, or none (the canvas waits as it does). */
export type KeptState = "asking" | "stands" | "none";

/**
 * The picture last kept, over the canvas until it stands; `onKept` says whether it stands, so the
 * canvas waits under it without a spinner of its own, and shows none while it is looked for.
 */
export function KeptPicture(props: {
  readonly keeps: string | undefined;
  readonly onKept: (kept: KeptState) => void;
}) {
  const { keeps, onKept } = props;
  const store = useDesignSessionStore();
  // A canvas mounted again over the same design (the conversation taking over from its stand-in)
  // finds the picture standing already, in its first frame.
  const [kept, setKept] = useState(() =>
    keeps === undefined || store.getState().shown ? null : (standing.get(keeps) ?? null),
  );
  useEffect(() => {
    // A canvas that stood before (a tab come back to) shows its own at once.
    if (keeps === undefined || store.getState().shown) {
      onKept("none");
      return;
    }
    if (standing.get(keeps) !== undefined) {
      onKept("stands");
      return;
    }
    let left = false;
    let url: string | null = null;
    void recallDesign(keeps)
      .then(async (memory) => {
        if (left || memory === null || store.getState().shown) return false;
        url = URL.createObjectURL(memory.picture);
        // Decoded first: it comes whole in one frame.
        const image = new Image();
        image.src = url;
        await image.decode();
        if (left || store.getState().shown) return false;
        const picture = { url, memory };
        standing.set(keeps, picture);
        url = null;
        setKept(picture);
        return true;
      })
      .catch(() => false)
      .then((stands) => {
        if (!left) onKept(stands ? "stands" : "none");
      });
    return () => {
      left = true;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [keeps, onKept, store]);
  if (kept === null) return null;
  return (
    <KeptOver
      memory={kept.memory}
      onGone={() => {
        if (keeps !== undefined && standing.get(keeps) === kept) standing.delete(keeps);
        URL.revokeObjectURL(kept.url);
        setKept(null);
        onKept("none");
      }}
      url={kept.url}
    />
  );
}

function KeptOver(props: {
  readonly url: string;
  readonly memory: DesignMemory;
  readonly onGone: () => void;
}) {
  const { memory, onGone } = props;
  const view = useDesignSession((s) => s.view);
  const shown = useDesignSession((s) => s.shown);
  const still = prefersReducedMotion();
  useEffect(() => {
    if (shown && still) onGone();
  }, [onGone, shown, still]);
  // Where the kept view's pixels stand in the view as it is now.
  const k = view.zoom / memory.view.zoom;
  return (
    <img
      alt=""
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
      data-kept-picture=""
      draggable={false}
      onTransitionEnd={() => {
        if (shown) onGone();
      }}
      src={props.url}
      style={{
        width: memory.width,
        height: memory.height,
        transform: `translate(${String(view.x - memory.view.x * k)}px, ${String(view.y - memory.view.y * k)}px) scale(${String(k)})`,
        // It goes once the canvas under it has come in whole: never two half pictures at once.
        opacity: shown ? 0 : 1,
        transition: `opacity ${String(MOTION.duration.quick)}ms ${MOTION.easing.out} ${String(MOTION.duration.quick)}ms`,
      }}
    />
  );
}

/**
 * Keeps what the view shows once it rests, the design standing, every page in view pictured; the
 * same view of the same pictures is kept once. A design gone or refused is forgotten.
 */
export function useKeepPicture(keeps: string | undefined, stage: HTMLElement | null) {
  const store = useDesignSessionStore();
  const stills = use(PageStillsContext);
  useEffect(() => {
    if (keeps === undefined || stage === null || stills === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let idle = 0;
    let last = "";
    const keep = () => {
      const state = store.getState();
      const picture = pictureOf(state, stills);
      if (picture === null || picture.said === last) return;
      last = picture.said;
      void drawKept(state, picture.pages, ground(stage)).then((blob) => {
        if (blob === null) return;
        const { view, viewport } = state;
        void keepDesign(keeps, {
          view: { x: view.x, y: view.y, zoom: view.zoom },
          width: viewport.width,
          height: viewport.height,
          picture: blob,
        });
      });
    };
    const rest = () => {
      clearTimeout(timer);
      cancelIdle(idle);
      const state = store.getState();
      if (!state.shown) return;
      timer = setTimeout(() => {
        idle = whenIdle(keep);
      }, KEEP_AFTER_MS);
    };
    const unsubscribe = store.subscribe((now, before) => {
      if (now.sourceState === "gone" || now.sourceState === "refused") {
        if (before.sourceState !== now.sourceState) void forgetDesign(keeps, now.path);
        return;
      }
      if (
        now.shown !== before.shown ||
        now.view !== before.view ||
        now.viewport !== before.viewport ||
        now.places !== before.places
      )
        rest();
    });
    const unheard = stills.subscribe(rest);
    rest();
    return () => {
      unsubscribe();
      unheard();
      clearTimeout(timer);
      cancelIdle(idle);
    };
  }, [keeps, stage, stills, store]);
}

type IdleWindow = Window & {
  requestIdleCallback?: (run: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

const whenIdle = (run: () => void): number => {
  const own = window as IdleWindow;
  return own.requestIdleCallback === undefined
    ? window.setTimeout(run, 0)
    : own.requestIdleCallback(run, { timeout: 2000 });
};

const cancelIdle = (id: number) => {
  const own = window as IdleWindow;
  if (own.cancelIdleCallback === undefined) window.clearTimeout(id);
  else own.cancelIdleCallback(id);
};

interface InView {
  readonly box: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly bitmap: ImageBitmap;
  readonly page: { readonly width: number; readonly height: number };
}

/** The pages in view with their pictures, and what they say together; null while one has none. */
function pictureOf(
  state: DesignSessionState,
  stills: PageStills,
): { readonly pages: ReadonlyArray<InView>; readonly said: string } | null {
  const { view, viewport } = state;
  if (viewport.width === 0 || viewport.height === 0) return null;
  const pages: InView[] = [];
  const said: string[] = [`${String(view.x)},${String(view.y)},${String(view.zoom)}`];
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (box === null) continue;
    const left = view.x + box.x * view.zoom;
    const top = view.y + box.y * view.zoom;
    if (
      left > viewport.width ||
      top > viewport.height ||
      left + box.width * view.zoom < 0 ||
      top + box.height * view.zoom < 0
    )
      continue;
    const still = stills.now(screen);
    if (still === undefined) return null;
    pages.push({ box, bitmap: still.bitmap, page: still.page });
    said.push(`${screen}:${String(still.drawn)}:${String(still.width)}:${String(box.height)}`);
  }
  return pages.length === 0 ? null : { pages, said: said.join("|") };
}

/** The canvas's own ground, as its stage paints it. */
function ground(stage: HTMLElement): string {
  return getComputedStyle(stage).backgroundColor;
}

async function drawKept(
  state: DesignSessionState,
  pages: ReadonlyArray<InView>,
  colour: string,
): Promise<Blob | null> {
  try {
    const { view, viewport } = state;
    const scale = Math.min(KEPT_SCALE, window.devicePixelRatio || 1);
    const canvas = new OffscreenCanvas(
      Math.round(viewport.width * scale),
      Math.round(viewport.height * scale),
    );
    const draw = canvas.getContext("2d");
    if (draw === null) return null;
    draw.fillStyle = colour;
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.imageSmoothingQuality = "high";
    for (const { box, bitmap, page } of pages) {
      const x = (view.x + box.x * view.zoom) * scale;
      const y = (view.y + box.y * view.zoom) * scale;
      const width = box.width * view.zoom * scale;
      // The picture holds the page as tall as it holds; the box may cut it at its named height.
      const shows = Math.min(1, box.height / Math.max(1, page.height));
      draw.drawImage(
        bitmap,
        0,
        0,
        bitmap.width,
        bitmap.height * shows,
        x,
        y,
        width,
        box.height * view.zoom * scale,
      );
    }
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  } catch {
    return null;
  }
}
