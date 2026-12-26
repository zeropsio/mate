/**
 * A design handed on, on its canvas: the design tool's own canvas, looked at and never written
 * to, packed once with each release as one classic script and its stylesheet (`viewer.js`,
 * `viewer.css`). A folder or a public link carries a copy of the two beside its own data file
 * (`design.js`, `HandedDesign`), so it opens from disk and behind a link's sandbox alike, with no
 * Mate, no account and nothing fetched.
 *
 * A press on a screen, and Play, open the screen's own page in the folder. The view is kept in
 * the address (`#x,y,zoom`: the canvas's point at the window's middle), since a link has no
 * storage; a page opened from here carries it on (`?at=`) and its way back hands it back.
 */
import "./index.css";

import {
  HANDED_GLOBAL,
  type HandedDesign,
  type HandedViews,
} from "@t3tools/shared/design/io/handedOn";
import { desktopOf, deviceOfPage } from "@t3tools/shared/design/format";
import { pagesOfTexts } from "@t3tools/shared/design/tree";
import type { DesignText } from "@t3tools/shared/design/model";
import { createRoot } from "react-dom/client";

import { prefersReducedMotion } from "./lib/reducedMotion";

import { DesignCanvas } from "./components/zerops/designs/canvas/DesignCanvas";
import { HandedFrames } from "./components/zerops/designs/frame/ScreenFrame";
import { pictureStills } from "./components/zerops/designs/stage/pictureStills";
import { PageStillsContext } from "./components/zerops/designs/stage/stillsContext";
import {
  createDesignSession,
  type CanvasView,
  type DesignSessionStore,
} from "./components/zerops/designs/designSession";
import type { DesignSource } from "./components/zerops/designs/source";

const handed = (window as unknown as Record<string, HandedDesign | undefined>)[HANDED_GLOBAL];
/** The view's rules, which the index put on the page and placed its pictures by (`HANDED_VIEW`). */
const views = (window as unknown as { readonly designView?: HandedViews }).designView;
const root = document.getElementById("design");

/** A file of the folder by its address, absolute: a screen's frame has no address of its own. */
const inFolder = (file: string) => new URL(file, document.baseURI).href;

const textsOf = (files: Readonly<Record<string, string>>): ReadonlyMap<string, DesignText> =>
  new Map(Object.entries(files).map(([file, text]) => [file, { file, revision: "handed", text }]));
const assetsOf = (assets: Readonly<Record<string, string>>): DesignSource["assets"] =>
  new Map(
    Object.entries(assets).map(([file, url]) => [file, { revision: "handed", url: inFolder(url) }]),
  );

// Light and dark by the visitor's setting, as the page's own pages are.
const dark = matchMedia("(prefers-color-scheme: dark)");
const tell = () => document.documentElement.classList.toggle("dark", dark.matches);
dark.addEventListener("change", tell);
tell();

if (handed && views && root) {
  const source: DesignSource = {
    path: handed.name,
    state: "live",
    files: textsOf(handed.files),
    assets: assetsOf(handed.assets),
    library: handed.library && {
      name: handed.library.name,
      path: handed.library.name,
      state: "live",
      files: textsOf(handed.library.files),
      assets: assetsOf(handed.library.assets),
    },
    mayEdit: false,
    order: null,
    hands: [],
    // Nothing is written from here: it is looked at.
    write: () =>
      Promise.resolve({ kind: "failed", message: "This design is handed on to look at." }),
    putAsset: () => Promise.reject(new Error("This design is handed on to look at.")),
  };
  const at = () => decodeURIComponent(location.hash.slice(1));
  /** A desktop page's phone page, for a phone's window: `home.html`'s `home-phone.html`. */
  const pages = pagesOfTexts(Object.entries(handed.files).map(([file, text]) => ({ file, text })));
  const phoneOf = (screen: string) =>
    Object.keys(handed.pages).find(
      (file) => deviceOfPage(file, pages) === "phone" && desktopOf(file, pages) === screen,
    ) ?? null;
  const open = (asked: string) => {
    // Play with nothing chosen, on a phone's window, plays the page drawn for a phone.
    const narrow = innerWidth < 600 && session.getState().selection.kind === "none";
    const screen = (narrow ? phoneOf(asked) : null) ?? asked;
    const page = handed.pages[screen];
    if (page === undefined) return;
    const view = location.hash.slice(1);
    location.href = view === "" ? page : `${page}?at=${view}`;
  };
  const screens = Object.keys(handed.pages);
  const same = (a: CanvasView, b: CanvasView) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;
  /**
   * The view is the address's, where it holds one (back from a page); else the one the design
   * opens on. Until the visitor's own hand moves it, it is aimed again as the window and the
   * screens settle, whatever the canvas does of itself; from then on the address holds it.
   */
  const keepView = (store: DesignSessionStore) => {
    let touched = false;
    let aiming = false;
    let aimed: CanvasView | null = null;
    let writing: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      touched = true;
    };
    for (const kind of ["pointerdown", "wheel", "keydown", "touchstart"] as const)
      addEventListener(kind, touch, { capture: true, passive: true });
    const aim = () => {
      const state = store.getState();
      if (state.viewport.width === 0 || state.places.size === 0) return;
      const to =
        views.heard(at(), state.viewport) ??
        views.opening(
          screens.flatMap((file) => {
            const place = state.places.get(file);
            return place ? [{ ...place, height: state.heights.get(file) ?? place.height }] : [];
          }),
          state.viewport,
        );
      if (to === null || (aimed !== null && same(state.view, to))) return;
      aiming = true;
      state.setView(to);
      aimed = store.getState().view;
      aiming = false;
    };
    store.subscribe((state, before) => {
      if (aiming) return;
      if (!touched) {
        aim();
        return;
      }
      if (state.view === before.view) return;
      // A visitor's swipe never leaves the window without a page: some of the nearest stays in.
      const held = heldView(state);
      if (held !== null) {
        aiming = true;
        state.setView(held);
        aiming = false;
      }
      clearTimeout(writing);
      writing = setTimeout(() => {
        const now = store.getState();
        try {
          history.replaceState(null, "", `#${views.said(now.view, now.viewport)}`);
        } catch {
          // An address that cannot be written holds no view: the design opens whole next time.
        }
      }, 180);
    });
    aim();
  };
  // How much of the nearest page stays in the window, at least, however far a swipe goes: on a
  // phone half the window each way (a smaller page whole), else a hand's width.
  const KEPT = 96;
  const phone = window.matchMedia("(pointer: coarse), (max-width: 640px)");
  /** The view moved back just enough that a page stands in the window; null where one does. */
  const heldView = (state: ReturnType<DesignSessionStore["getState"]>): CanvasView | null => {
    const { view, viewport } = state;
    if (viewport.width === 0) return null;
    const boxes = screens.flatMap((file) => {
      const place = state.places.get(file);
      if (!place) return [];
      const height = state.heights.get(file) ?? place.height;
      return [
        {
          left: view.x + place.x * view.zoom,
          top: view.y + place.y * view.zoom,
          right: view.x + (place.x + place.width) * view.zoom,
          bottom: view.y + (place.y + height) * view.zoom,
        },
      ];
    });
    if (boxes.length === 0) return null;
    const moves = boxes.map((box) => {
      const across = phone.matches
        ? Math.min(viewport.width / 2, box.right - box.left)
        : Math.min(KEPT, viewport.width / 3);
      const down = phone.matches
        ? Math.min(viewport.height / 2, box.bottom - box.top)
        : Math.min(KEPT, viewport.height / 3);
      return {
        x:
          box.right < across
            ? across - box.right
            : box.left > viewport.width - across
              ? viewport.width - across - box.left
              : 0,
        y:
          box.bottom < down
            ? down - box.bottom
            : box.top > viewport.height - down
              ? viewport.height - down - box.top
              : 0,
      };
    });
    const least = moves.toSorted((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0]!;
    if (least.x === 0 && least.y === 0) return null;
    return { ...view, x: view.x + least.x, y: view.y + least.y };
  };
  // What index.html shows until the canvas stands: the design's name and its screens' pictures.
  // It goes once the canvas has faded in under it: never a frame of the bare ground between, nor
  // of the two half seen.
  const stands = () => {
    const opening = document.getElementById("design-opening");
    const canvas = document.querySelector('[role="application"]');
    if (!opening) return;
    if (!canvas || prefersReducedMotion()) return opening.remove();
    const faded = (event: TransitionEvent) => {
      if (event.propertyName !== "opacity" || !canvas.contains(event.target as Node)) return;
      document.removeEventListener("transitionend", faded);
      document.removeEventListener("transitioncancel", faded);
      opening.remove();
    };
    document.addEventListener("transitionend", faded);
    document.addEventListener("transitioncancel", faded);
  };
  // The session is made here and handed to the canvas, so its view is this one's to aim: a canvas
  // with a session of its own aims its opening itself.
  const session = createDesignSession(source, {
    heights: new Map(Object.entries(handed.heights)),
  });
  keepView(session);
  // Every page stands as the picture the folder holds of it, on the colour the index stands it
  // on; nothing is made here.
  const grounds = new Map<string, string>();
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#design-opening a[href]")) {
    if (link.style.background !== "") {
      grounds.set(decodeURI(link.getAttribute("href")!), link.style.background);
    }
  }
  const stills = pictureStills(
    new Map(Object.entries(handed.pictures).map(([screen, file]) => [screen, inFolder(file)])),
    (screen) => session.getState().places.get(screen)?.width,
    grounds,
  );
  createRoot(root).render(
    <HandedFrames value={{ rules: new Map(Object.entries(handed.rules)) }}>
      <PageStillsContext value={stills}>
        <DesignCanvas
          onOpen={open}
          onStands={stands}
          session={session}
          source={source}
          tailwind={{ url: inFolder(handed.tailwind) }}
        />
      </PageStillsContext>
    </HandedFrames>,
  );
}
