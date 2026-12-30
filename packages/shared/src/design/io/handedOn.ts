/**
 * A design as it is handed on with its canvas: the one data file (`design.js`) beside the packed
 * viewer in the folder `siteFiles` makes. It is written anew from an allow-list, never copied:
 * the screens handed on, the parts they use, the theme, the design's code by name, where each
 * screen stands and what it is called. No notes, replies, people, conversation or history go
 * with it. It is a script, not a file to fetch: a folder opened from disk fetches nothing.
 */
import { withoutGrids } from "../grids.ts";
import { designFileKind, THEME_FILE } from "../format.ts";
import { partFileOf } from "../parts.ts";
import { codeKindOf } from "../shaders/code.ts";

/** The name `design.js` puts the design under, for the viewer to read. */
export const HANDED_GLOBAL = "designHandedOn";

/** The data file and the viewer's two files, as the web client packs them and a folder holds them. */
export const HANDED_FILE = "design.js";
export const VIEWER_SCRIPT = "viewer.js";
export const VIEWER_STYLE = "viewer.css";
/** Where the web client serves the viewer's two files, under its own address. */
export const VIEWER_SERVED = "design-viewer/";

export interface HandedDesign {
  readonly name: string;
  /** The files the canvas draws from, by their names in the design; `design.json` written anew. */
  readonly files: Readonly<Record<string, string>>;
  /** Its pictures and fonts by their names in the design, each at its address in the folder. */
  readonly assets: Readonly<Record<string, string>>;
  /** The design it uses as its library: the parts and theme of it, and their pictures and fonts. */
  readonly library: {
    readonly name: string;
    readonly files: Readonly<Record<string, string>>;
    readonly assets: Readonly<Record<string, string>>;
  } | null;
  /**
   * Each screen's rules as Tailwind built them when it was handed on: its frame on the canvas
   * shows them as they are. A screen without them builds its own there.
   */
  readonly rules: Readonly<Record<string, string>>;
  /**
   * Each screen's picture in the folder: what stands for it until the canvas has come, and on a
   * phone for every screen but the few whose pages are alive.
   */
  readonly pictures: Readonly<Record<string, string>>;
  /** How tall each screen stands, so the canvas opens as it will stay. */
  readonly heights: Readonly<Record<string, number>>;
  /** Each screen's page in the folder: what a press on it opens. */
  readonly pages: Readonly<Record<string, string>>;
  /** Tailwind's browser build in the folder. */
  readonly tailwind: string;
}

const PART_USE = /<x-([a-z0-9-]+)/giu;

/**
 * Of a design's files, the ones that go with it: the screens handed on, every part they use (a
 * part's own parts too), its theme and its code by name. Anything else stays: `design.json` with
 * its notes and people, a screen not handed on, a part nobody uses, a file of no kind.
 */
export function handedFiles(
  files: ReadonlyMap<string, string>,
  screens: ReadonlyArray<string>,
): Readonly<Record<string, string>> {
  const taken = new Map<string, string>();
  const take = (file: string) => {
    const text = files.get(file);
    if (text === undefined || taken.has(file)) return;
    taken.set(file, withoutGrids(text));
    for (const use of text.matchAll(PART_USE)) take(partFileOf(use[1]!.toLowerCase()));
  };
  for (const screen of screens) take(screen);
  for (const [file, text] of files) {
    if (file === THEME_FILE || codeKindOf(file) !== null) taken.set(file, text);
  }
  return Object.fromEntries(taken);
}

/** A library's files that go with a design using it: its parts, its theme and its code. */
export function handedLibraryFiles(
  files: ReadonlyMap<string, string>,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    [...files].filter(
      ([file]) =>
        designFileKind(file) === "part" || file === THEME_FILE || codeKindOf(file) !== null,
    ),
  );
}

/** `design.js`: the design under its name, safe inside a page's script. */
export const handedScript = (design: HandedDesign): string =>
  `window.${HANDED_GLOBAL} = ${JSON.stringify(design).replaceAll("<", "\\u003c")};\n`;

/** A view of the canvas: its zoom and where the canvas's origin stands in the window. */
export interface HandedView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}
interface HandedWindow {
  readonly width: number;
  readonly height: number;
}
interface HandedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The word that ends a handed-on design's address to open one of its pages playing, the page
 * named by its file (`?play=home.html`). A query, never the hash: the hash holds the canvas's view
 * (`HANDED_VIEW`), and only a query reaches the server of a link, the one that could hand it on to
 * the frame it shows the folder in. An address without it, or naming a page the folder does not
 * hold, opens the canvas.
 */
export const PLAY_QUERY = "play";

/** A handed-on design's address (a link's, a folder's) that opens `page` playing. */
export const playingAddress = (address: string, page: string): string => {
  const url = new URL(address);
  url.searchParams.set(PLAY_QUERY, page);
  return url.href;
};

/** The view's rules, as `HANDED_VIEW` puts them on the page under `designView`. */
export interface HandedViews {
  readonly opening: (screens: ReadonlyArray<HandedBox>, window: HandedWindow) => HandedView | null;
  readonly heard: (words: string, window: HandedWindow) => HandedView | null;
  readonly said: (view: HandedView, window: HandedWindow) => string;
}

/**
 * Where a handed-on design's canvas stands, as one script that the index runs before anything
 * else has come and the viewer then asks too: the pictures the index stands in its first view and
 * the canvas that comes in over them are placed by the same rule, so nothing moves between them.
 *
 * `opening`: the view a design opens on, its screens in their order: all of it in the middle of
 * the window's room (calm margins, its top clear of the corner and of a screen's name), never
 * above its own size, where its screens can then still be read (an eighth of their size, a narrow
 * one 96 px wide). A design too long or too wide for that (a very long page, many lines of
 * screens, any row in a phone's window) opens on its beginning instead, at the top under the
 * corner, as large as fills the room the other way; where it then runs past the window's sides,
 * its first screen fills the width but for the edge of the next, so one sees there is more. A
 * phone's window keeps 16 px at its sides.
 *
 * `said`, `heard`: a view as the address holds it (a link has no storage): the canvas's point at
 * the window's middle, then the zoom (`3600,1200,0.25`).
 */
export const HANDED_VIEW = `window.designView = (() => {
  const opening = (screens, window) => {
    if (!screens[0]) return null;
    // On a phone's window a page drawn for a phone stands first, as wide as the window, its top
    // under the corner, the others beside it.
    const phone = window.width < 600 ? screens.find((box) => box.width <= 480) : undefined;
    if (phone) {
      const zoom = Math.min(1, (window.width - 32) / phone.width);
      return { zoom, x: 16 - phone.x * zoom, y: 88 - phone.y * zoom };
    }
    const first = screens[0];
    const x = Math.min(...screens.map((box) => box.x));
    const y = Math.min(...screens.map((box) => box.y));
    const box = {
      x,
      y,
      width: Math.max(...screens.map((each) => each.x + each.width)) - x,
      height: Math.max(...screens.map((each) => each.y + each.height)) - y,
    };
    const pad = Math.min(96, Math.max(24, Math.min(window.width, window.height) * 0.08));
    const top = Math.max(pad, 88);
    const room = { width: window.width - pad * 2, height: window.height - top - pad };
    const all = Math.min(room.width / box.width, room.height / box.height, 1);
    const read = Math.max(0.12, 96 / first.width);
    if (all >= read)
      return {
        zoom: all,
        x: window.width / 2 - (box.x + box.width / 2) * all,
        y: top + room.height / 2 - (box.y + box.height / 2) * all,
      };
    const side = window.width < 600 ? 16 : pad;
    const wide = window.width - side * 2;
    let zoom = Math.min(1, Math.max(read, wide / box.width, room.height / box.height));
    const across = (at) => box.width * at > wide + 0.5;
    // The first screen, the space after it and the next one's edge, which is the window's own side.
    if (across(zoom)) zoom = Math.min(zoom, Math.max(read, wide / (first.width + 120)));
    return {
      zoom,
      x: across(zoom) ? side - first.x * zoom : window.width / 2 - (box.x + box.width / 2) * zoom,
      y: top - first.y * zoom,
    };
  };
  const said = (view, window) =>
    [
      Math.round((window.width / 2 - view.x) / view.zoom),
      Math.round((window.height / 2 - view.y) / view.zoom),
      Number(view.zoom.toPrecision(4)),
    ].join(",");
  const heard = (words, window) => {
    const held = /^(-?\\d+),(-?\\d+),(\\d*\\.?\\d+)$/.exec(words);
    if (!held || !(Number(held[3]) > 0)) return null;
    const zoom = Number(held[3]);
    return {
      zoom,
      x: window.width / 2 - Number(held[1]) * zoom,
      y: window.height / 2 - Number(held[2]) * zoom,
    };
  };
  return { opening, said, heard };
})();`;

const SHEETS = /<style(?![^>]*text\/tailwindcss)[^>]*>([\s\S]*?)<\/style>/giu;

/**
 * The rules Tailwind built for a page, out of the page as its frame stands (a still of it): the
 * one sheet that carries Tailwind's name. Null where the page holds none.
 */
export const builtRulesOf = (page: string): string | null => {
  for (const sheet of page.matchAll(SHEETS)) {
    if (/tailwindcss v\d/u.test(sheet[1]!)) return sheet[1]!;
  }
  return null;
};

/**
 * What the same page's styles import (its theme's font sheets, mostly from another site): the
 * sheets that begin with an import, as they stand. They go on with the built rules, brought
 * inside first, so a handed-on canvas shows a page in its own letters.
 */
export const importedRulesOf = (page: string): string =>
  [...page.matchAll(SHEETS)]
    .map((sheet) => sheet[1]!.trim())
    .filter((sheet) => sheet.startsWith("@import"))
    .join("\n");
