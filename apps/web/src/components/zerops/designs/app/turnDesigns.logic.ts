/**
 * The screens of the Mate's designs a turn drew or looked at, by design: what its reply shows of
 * them, in place of the browser's pictures of the same screens.
 */
import { designLookOf, screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import {
  MANIFEST_FILE,
  desktopOf,
  designFileKind,
  deviceHeight,
  leastHeight,
  placeScreens,
  readManifest,
  versionOfFile,
} from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { screenNameIn } from "../screenName";

/** A screen's name as every surface says it: the design's one rule (`screenName.ts`). */
export function screenTitleOf(files: ReadonlyMap<string, DesignText>, screen: string): string {
  return screenNameIn(files, screen);
}

/** A file of a design the server saw a run's agent change: the design's folder name and the file. */
export interface DrawnFile {
  readonly design: string;
  readonly file: string;
  /** What the run did to it, where the server says: absent from a Mate before it did. */
  readonly how?: "added" | "changed" | "removed";
}

/** A design's folder's own name: `app/design/checkout` is `checkout`. */
const folderName = (path: string): string => path.replace(/\/+$/u, "").split("/").at(-1) ?? path;

/** What a turn touched of a design: its screens in the order it first touched them, and the rest. */
export interface TurnDesign {
  readonly path: string;
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
  /** Its components the turn wrote (`parts/button.html`), as first written. */
  readonly parts: ReadonlyArray<string>;
  /** The turn wrote its theme: every page of it changed its look. */
  readonly theme: boolean;
  /**
   * The files among them the turn brought, those it changed and those it took away, where the
   * server says so.
   */
  readonly added: ReadonlyArray<string>;
  readonly changed: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<string>;
  /** Those of them a call is writing this moment. */
  readonly writing: ReadonlyArray<string>;
}

/** The file of `design` a written path names, or null: a path as a call wrote it, either root. */
function fileIn(written: string, design: string): string | null {
  const folder = `${design.replace(/\/+$/u, "")}/`;
  const at = written.startsWith(folder) ? 0 : written.indexOf(`/${folder}`);
  if (at < 0) return null;
  return written.slice(at === 0 ? folder.length : at + folder.length + 1);
}

/** The screen of `design` a written path names, or null. */
function screenIn(written: string, design: string): string | null {
  const file = fileIn(written, design);
  return file !== null && designFileKind(file) === "screen" ? file : null;
}

/**
 * The designs a turn drew in or looked at, each with its screens: written first, then looked at,
 * each once. A design the Mate's list does not hold names nothing.
 */
export function turnDesigns(input: {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly wrote: ReadonlyArray<string>;
  /** The addresses its browser checks looked at. */
  readonly looked: ReadonlyArray<string>;
  /** The paths a call is writing this moment, among `wrote`. */
  readonly writing?: ReadonlyArray<string>;
  /** What the server saw its agent draw however it wrote it (`OutcomeModel.drew`), after `wrote`. */
  readonly drew?: ReadonlyArray<DrawnFile>;
}): ReadonlyArray<TurnDesign> {
  const found = new Map<
    string,
    {
      screens: string[];
      parts: string[];
      theme: boolean;
      added: string[];
      changed: string[];
      removed: string[];
    }
  >();
  const add = (path: string, file: string, how?: DrawnFile["how"]) => {
    const kind = designFileKind(file);
    if (kind !== "screen" && kind !== "part" && kind !== "theme") return;
    const touched = found.get(path) ?? {
      screens: [],
      parts: [],
      theme: false,
      added: [],
      changed: [],
      removed: [],
    };
    if (how === "added" && !touched.added.includes(file)) touched.added.push(file);
    if (how === "changed" && !touched.changed.includes(file)) touched.changed.push(file);
    if (how === "removed" && !touched.removed.includes(file)) touched.removed.push(file);
    if (kind === "theme") touched.theme = true;
    else {
      const list = kind === "screen" ? touched.screens : touched.parts;
      if (!list.includes(file)) list.push(file);
    }
    found.set(path, touched);
  };
  for (const written of input.wrote) {
    for (const design of input.designs) {
      const file = fileIn(written, design.path);
      if (file !== null) add(design.path, file);
    }
  }
  for (const drawn of input.drew ?? []) {
    for (const design of input.designs)
      if (folderName(design.path) === drawn.design) add(design.path, drawn.file, drawn.how);
  }
  for (const address of input.looked) {
    const look = designLookOf(address);
    if (look?.screen == null) continue;
    if (input.designs.some((design) => design.path === look.design)) add(look.design, look.screen);
  }
  return input.designs.flatMap((design) => {
    const touched = found.get(design.path);
    if (touched === undefined) return [];
    const writing = (input.writing ?? []).flatMap((path) => screenIn(path, design.path) ?? []);
    return [{ path: design.path, name: design.name, ...touched, writing }];
  });
}

/**
 * A page's shape as a sheet shows it, wherever one stands (a reply, a message's aim, a review): its
 * own width, and its height down to its device's fold (1440 → 900, 390 → 844), where a longer page
 * is cut.
 */
export function sheetShapeOf(
  text: string,
  file: string,
): { readonly width: number; readonly height: number; readonly cut: boolean } {
  const head = readScreen(text).head;
  const whole = leastHeight(head, file);
  const fold = deviceHeight(head.width);
  // A page that names no height is as long as what it holds: past its fold more may follow.
  return {
    width: head.width,
    height: Math.min(whole, fold),
    cut: head.height === null || whole > fold * 1.05,
  };
}

/** Whether a screen has anything drawn in it yet: its body holds an element or a word. */
export const hasDrawing = (text: string): boolean => {
  const body = /<body[^>]*>([\s\S]*?)(?:<\/body>|$)/iu.exec(text)?.[1];
  return body !== undefined && body.trim().length > 0;
};

/** A page of a design as a reply stands it: its file and its own size. */
export interface DesignSheet {
  readonly file: string;
  readonly width: number;
  /** Its sheet's height: the page's own, down to its device's fold (`sheetShapeOf`). */
  readonly height: number;
  /** The page is longer than its sheet shows. */
  readonly cut: boolean;
  /** The turn brought this page, or changed one that stood (`DrawnFile.how`); null: not said. */
  readonly how: "added" | "changed" | null;
  /**
   * Its name as the canvas says it: its own, or for a desktop page's phone or tablet page that
   * page's name, which it stands beside under its device's sign (`pair`).
   */
  readonly title: string;
  readonly pair: "phone" | "tablet" | null;
}

/** What a reply shows of one design. */
export interface DesignSheets {
  /** The pages, as they lie on the canvas: line by line, left to right. */
  readonly sheets: ReadonlyArray<DesignSheet>;
  /** The components the turn wrote that the design still holds. */
  readonly parts: ReadonlyArray<string>;
  /** What the turn wrote that the design no longer holds, by file. */
  readonly gone: ReadonlyArray<string>;
}

const NO_SHEETS: DesignSheets = { sheets: [], parts: [], gone: [] };

/**
 * The pages of a design a turn's reply shows, from the design's files as they stand: the screens it
 * touched, or every screen where it wrote the theme and no screen (a colour changed on all), in the
 * canvas's own order (`placeScreens`), a phone's page after its desktop one and a version after its
 * page. Empty while the files are read.
 */
export function sheetsOf(design: TurnDesign, files: ReadonlyMap<string, DesignText>): DesignSheets {
  if (files.size === 0) return NO_SHEETS;
  // The canvas's own list: by file name, which `placeScreens` then lays.
  const all = [...files.keys()]
    .filter((file) => designFileKind(file) === "screen")
    .toSorted((a, b) => a.localeCompare(b));
  const heads = new Map(all.map((file) => [file, readScreen(files.get(file)!.text).head] as const));
  const places = placeScreens({
    screens: all.map((file) => ({ file, head: heads.get(file)! })),
    manifest: readManifest(files.get(MANIFEST_FILE)?.text ?? null),
    held: new Map(),
  });
  // A page the turn took away is gone for this reply, though a later turn made one of its name.
  const stands = (file: string) => files.has(file) && !design.removed.includes(file);
  const touched = design.screens.length === 0 && design.theme ? all : design.screens.filter(stands);
  const present = new Set(all);
  // A page that stands with another is read with it: its place is the other's.
  const leadOf = (file: string): string => {
    const desktop = desktopOf(file, present) ?? file;
    return versionOfFile(desktop)?.base ?? desktop;
  };
  const at = (file: string) => places.get(file) ?? { x: 0, y: 0 };
  const rank = (file: string): readonly [number, number, number, number] => {
    const lead = present.has(leadOf(file)) ? leadOf(file) : file;
    const desktop = desktopOf(file, present) ?? file;
    return [at(lead).y, at(lead).x, versionOfFile(desktop)?.n ?? 1, desktop === file ? 0 : 1];
  };
  const ordered = touched.toSorted((a, b) => {
    const [left, right] = [rank(a), rank(b)];
    for (let index = 0; index < left.length; index++)
      if (left[index] !== right[index]) return left[index]! - right[index]!;
    return a.localeCompare(b);
  });
  return {
    sheets: ordered.map((file) => {
      const desktop = desktopOf(file, present);
      return {
        file,
        ...sheetShapeOf(files.get(file)!.text, file),
        how: design.added.includes(file)
          ? "added"
          : design.changed.includes(file)
            ? "changed"
            : null,
        title: screenNameIn(files, desktop ?? file),
        pair: desktop === null ? null : /-tablet\.html?$/iu.test(file) ? "tablet" : "phone",
      };
    }),
    parts: design.parts.filter(stands),
    gone: [...design.screens, ...design.parts].filter((file) => !stands(file)),
  };
}

/** A step of a turn's work as the working card holds it: its state, and the files its calls write. */
interface WritingStep {
  readonly state: string;
  readonly entries: ReadonlyArray<{ readonly changedFiles?: ReadonlyArray<string> }>;
}

/**
 * What a turn at work has written so far, each path once in the order it was first written, and
 * the paths its running calls write this moment: the working card's one row of screens.
 */
export function writtenSoFar(steps: ReadonlyArray<WritingStep>): {
  readonly wrote: ReadonlyArray<string>;
  readonly writing: ReadonlyArray<string>;
} {
  const wrote: string[] = [];
  const writing: string[] = [];
  for (const step of steps) {
    for (const entry of step.entries) {
      for (const path of entry.changedFiles ?? []) {
        if (!wrote.includes(path)) wrote.push(path);
        if (step.state === "running" && !writing.includes(path)) writing.push(path);
      }
    }
  }
  return { wrote, writing };
}

/** Whether a page a check took is one of the Mate's own designs: its picture is the design row's. */
export const isDesignPage = (page: string): boolean =>
  /\/api\/mate\/design\/(?:screen|sheet)(?:[?#]|$)/u.test(page);

/** A path a call wrote that a reply shows of some design: a screen, a component or its theme. */
const DESIGN_SHOWN_PATH = /(?:^|\/)design\/[^/]+\/(?:(?:parts\/)?[^/]+\.html?|theme\.css)$/u;

const showsOf = (file: string): boolean => {
  const kind = designFileKind(file);
  return kind === "screen" || kind === "part" || kind === "theme";
};

/**
 * Whether a turn touched a design at all, before the Mate's designs are read: its reply keeps room
 * for their row from its first paint.
 */
export const touchesDesigns = (
  wrote: ReadonlyArray<string>,
  looked: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): boolean =>
  wrote.some((path) => DESIGN_SHOWN_PATH.test(path)) ||
  drew.some((drawn) => showsOf(drawn.file)) ||
  looked.some((address) => designLookOf(address) !== null);

/** A file of one of the Mate's designs, as a person names it. */
export interface DesignFileNamed {
  readonly design: string;
  readonly designName: string;
  /** The file in the design (`home.html`, `parts/button.html`); null for the design's folder. */
  readonly file: string | null;
  /** "Home", "button", or the design's own name for its folder. */
  readonly name: string;
}

/**
 * The design file a path names, as a call wrote it or a list holds it (either root): a screen by
 * its name, a component by its own, the folder by the design's. Null for any other file.
 */
export function designFileNamed(
  designs: ReadonlyArray<{ readonly path: string; readonly name: string }>,
  path: string,
): DesignFileNamed | null {
  const written = path.replace(/\/+$/u, "");
  for (const design of designs) {
    const folder = design.path.replace(/\/+$/u, "");
    if (written === folder || written.endsWith(`/${folder}`)) {
      return { design: design.path, designName: design.name, file: null, name: design.name };
    }
    const at = written.startsWith(`${folder}/`) ? 0 : written.indexOf(`/${folder}/`);
    if (at < 0) continue;
    const file = written.slice(at === 0 ? folder.length + 1 : at + folder.length + 2);
    const kind = designFileKind(file);
    if (kind === "screen") {
      return { design: design.path, designName: design.name, file, name: screenWords(file) };
    }
    if (kind === "part") {
      const part = file.replace(/^parts\//u, "").replace(/\.html?$/u, "");
      return { design: design.path, designName: design.name, file, name: part };
    }
  }
  return null;
}

/** A page's device after its name: "Birthday Poster · Phone", "Pay, phone". */
const DEVICE_AFTER = /(?:\s*[·,|–—-]\s*|\s+)(phone|mobile|tablet|desktop)$/u;

/**
 * Whether the words before a file's name in a sentence end on it already ("Home · Parcel First"
 * before `home.v2.html`), whatever case, the punctuation that leads into the file, and the device
 * the words say after a name that has none.
 */
export function endsOnName(words: string, name: string): boolean {
  const plain = (text: string) => text.trim().toLowerCase().replace(DEVICE_AFTER, " $1");
  const said = plain(words.replace(/[\s:(,—–-]+$/u, ""));
  const called = plain(name);
  if (called.length === 0) return false;
  return said.endsWith(called) || said.replace(DEVICE_AFTER, "").endsWith(called);
}

/**
 * The designs, by folder name, a turn drew in: those its calls' paths write into
 * (`…/design/<name>/<screen>.html`) and those the server saw its agent change (`drew`).
 */
export function designsDrawnIn(
  wrote: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): ReadonlyArray<string> {
  const names = new Set<string>();
  for (const path of wrote) {
    const name = /(?:^|\/)design\/([^/]+)\/[^/]+\.html?$/u.exec(path)?.[1];
    if (name !== undefined) names.add(name);
  }
  for (const drawn of drew) if (designFileKind(drawn.file) === "screen") names.add(drawn.design);
  return [...names];
}

/** A design's folder name as `designsDrawnIn` names it: `app/design/checkout` is `checkout`. */
export const designFolderOf = (path: string): string => folderName(path);

/** A desktop page as a sheet: what a row is laid by while its design is not read yet. */
const DESKTOP_SHEET: DesignSheet = {
  file: "",
  width: 1440,
  height: 900,
  cut: false,
  how: null,
  title: "",
  pair: null,
};
/** A name's width in the caption's face, near enough to give it room: per letter, and its sign's. */
const NAME_LETTER_PX = 6.5;
const NAME_SIGN_PX = 16;
/** Between two sheets of a line, and between two lines under their names, in px. */
export const SHEET_GAP = 10;
export const SHEET_LINE_GAP = 14;
/** The room a sheet's name takes under it: the gap and its line. */
export const NAME_ROOM = 26;
/** The least room a sheet has for its name, however narrow its page: every sheet says what it is. */
const NAME_LEAST = 64;
/** Below this room the sheets are an index beside the canvas; from it they are the picture. */
const NARROW_ROOM = 480;
/** The most a line holds, the most lines, and the tallest a sheet stands (and one alone), by room. */
const LAID = {
  wide: { across: 4, lines: 2, tallest: 320, alone: 422 },
  narrow: { across: 3, lines: 2, tallest: 132, alone: 200 },
} as const;

/** A sheet laid in a line: its size, and the room it has with its name. */
export interface LaidSheet {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  /** Its page is longer than its sheet shows. */
  readonly cut: boolean;
  /** Its own room in the line: its width, or its name's where it is narrower and there is room. */
  room: number;
  readonly how: DesignSheet["how"];
  readonly title: string;
  readonly pair: DesignSheet["pair"];
}

/** The sheets of a reply laid in `room` px. */
export interface SheetLines {
  readonly lines: ReadonlyArray<{
    /** The line's floor: as high as its tallest sheet. */
    readonly height: number;
    readonly sheets: ReadonlyArray<LaidSheet>;
  }>;
  /** How many pages the last sheet shown stands for besides itself. */
  readonly more: number;
  /** Everything's height, names and gaps with it. */
  readonly height: number;
}

/**
 * A reply's sheets laid as photographs are: every sheet at one scale, whole to its fold, the
 * lines filling the column's width edge to edge. One page stands large, two share the width, three
 * or four stand in a line; more make a second line, and past two lines the last sheet stands for
 * the rest. No sheet is taller than the room allows (a lone page never fills the screen), and a
 * line of fewer sheets than the one over it keeps that one's scale. `sheets` given as a count are
 * that many desktop pages: the room a reply holds before its design is read.
 */
export function laySheets(sheets: ReadonlyArray<DesignSheet> | number, room: number): SheetLines {
  const all =
    typeof sheets === "number" ? Array.from({ length: sheets }, () => DESKTOP_SHEET) : sheets;
  const laid = room < NARROW_ROOM ? LAID.narrow : LAID.wide;
  const shown = all.slice(0, laid.across * laid.lines);
  if (shown.length === 0 || room <= 0) return { lines: [], more: 0, height: 0 };
  const lineCount = shown.length <= laid.across ? 1 : laid.lines;
  const first = Math.ceil(shown.length / lineCount);
  const split = lineCount === 1 ? [shown] : [shown.slice(0, first), shown.slice(first)];
  const roomOf = (sheet: DesignSheet, scale: number) => Math.max(NAME_LEAST, sheet.width * scale);
  const taken = (line: ReadonlyArray<DesignSheet>, scale: number) =>
    line.reduce((sum, sheet) => sum + roomOf(sheet, scale), 0) + SHEET_GAP * (line.length - 1);
  // The largest scale at which the fullest line fits: a sheet held to a name's room stops
  // shrinking, so the scale is found, not solved.
  let scale = laid.tallest / Math.max(...shown.map((sheet) => sheet.height));
  for (const line of split) {
    // Whole pixels, rounded down, in a room a pixel short: a line never runs past its edge.
    for (let step = 0; step < 32 && taken(line, scale) > room - 1; step++) {
      scale *= Math.min(0.99, room / taken(line, scale));
    }
  }
  // One page alone is the answer: it stands whole to its fold, as wide as the column lets it.
  if (all.length === 1) scale = Math.min(laid.alone / all[0]!.height, (room - 1) / all[0]!.width);
  const lines = split.map((line) => {
    const sized = line.map((sheet) => ({
      file: sheet.file,
      width: Math.floor(sheet.width * scale),
      height: Math.floor(sheet.height * scale),
      cut: sheet.cut,
      room: Math.floor(roomOf(sheet, scale)),
      how: sheet.how,
      title: sheet.title,
      pair: sheet.pair,
    }));
    // Where the line does not fill the column, a name wider than its narrow sheet takes of the
    // room left: the sheets stand further apart, and no name is cut that has room beside it.
    let left =
      room - sized.reduce((sum, sheet) => sum + sheet.room, 0) - SHEET_GAP * (sized.length - 1);
    for (const sheet of sized) {
      const named =
        Math.ceil(sheet.title.length * NAME_LETTER_PX) + (sheet.pair === null ? 0 : NAME_SIGN_PX);
      const more = Math.min(Math.max(0, named - sheet.room), Math.max(0, Math.floor(left)));
      sheet.room += more;
      left -= more;
    }
    return { height: Math.max(...sized.map((sheet) => sheet.height)), sheets: sized };
  });
  return {
    lines,
    more: all.length - shown.length,
    height:
      lines.reduce((sum, line) => sum + line.height + NAME_ROOM, 0) +
      SHEET_LINE_GAP * (lines.length - 1),
  };
}

/**
 * How many pages of the Mate's designs a turn drew, each once: what its line says in place of the
 * files it edited. A page the run took away is none.
 */
export function pagesDrawn(
  wrote: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): number {
  const pages = new Set<string>();
  for (const path of wrote) {
    const found = /(?:^|\/)design\/([^/]+)\/([^/]+\.html?)$/u.exec(path);
    if (found !== null) pages.add(`${found[1]!}/${found[2]!}`);
  }
  for (const drawn of drew) {
    if (designFileKind(drawn.file) !== "screen") continue;
    if (drawn.how === "removed") pages.delete(`${drawn.design}/${drawn.file}`);
    else pages.add(`${drawn.design}/${drawn.file}`);
  }
  return pages.size;
}
