/**
 * The screens of the Mate's designs a turn drew or looked at, by design: what its reply shows of
 * them, in place of the browser's pictures of the same screens.
 */
import { designLookOf, screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import {
  MANIFEST_FILE,
  desktopOf,
  deviceOfPage,
  type DesignPages,
  designFileKind,
  deviceHeight,
  leastHeight,
  ownVersionName,
  pagesInOrder,
  placeScreens,
  readManifest,
  versionOfFile,
} from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/naming";
import { looseThingOf } from "@t3tools/shared/design/loose";
import { readScreen } from "@t3tools/shared/design/tree";
import { screenNameIn } from "../screenName";
import { designsAhead, isDrawnFile, type DesignAhead, type DrawnFile } from "./drawnFiles.logic";

/** A screen's name as every surface says it: the design's one rule (`screenName.ts`). */
export function screenTitleOf(files: ReadonlyMap<string, DesignText>, screen: string): string {
  return screenNameIn(files, screen);
}

/** A design's folder's own name: `app/design/checkout` is `checkout`. */
const folderName = (path: string): string => path.replace(/\/+$/u, "").split("/").at(-1) ?? path;

/**
 * A page's name as a reply says it: its own, and for a version of a page the version's own words
 * ("Farmers Market" of "Monthly bakery box · Farmers Market"), which tell the versions apart where
 * the page's name before them would be cut to the same letters under each.
 */
function ownName(files: ReadonlyMap<string, DesignText>, file: string): string {
  const name = screenNameIn(files, file);
  const base = versionOfFile(file)?.base;
  return base === undefined || !files.has(base)
    ? name
    : ownVersionName(name, screenNameIn(files, base));
}

/**
 * What a reply says of the files its turn drew that no longer stand and that no saved state
 * shows: by the names they had where every one is known (`nameOf`: as last saved), else by their
 * count. Never a file's name, and never which of a page's versions was kept: without the state
 * of then that is not known.
 */
export function noLongerThere(input: {
  readonly gone: ReadonlyArray<string>;
  /** What a file was called as last saved; undefined where no save says. */
  readonly nameOf: (file: string) => string | undefined;
}): string | null {
  if (input.gone.length === 0) return null;
  const names = input.gone.map((file) => {
    if (designFileKind(file) === "part")
      return partWords(file.replace(/^parts\//u, "").replace(/\.html?$/u, ""));
    const name = input.nameOf(file);
    const base = versionOfFile(file)?.base;
    const under = base === undefined ? undefined : input.nameOf(base);
    return name === undefined || under === undefined ? name : ownVersionName(name, under);
  });
  if (names.every((name) => name !== undefined)) return `No longer there: ${names.join(", ")}`;
  const versions = input.gone.every((file) => versionOfFile(file) !== null);
  const one = input.gone.length === 1;
  return `${String(input.gone.length)} ${versions ? (one ? "version is" : "versions are") : one ? "page is" : "pages are"} no longer there`;
}

/**
 * Where a component a turn wrote is shown from its reply: its first use on a page the same turn
 * drew, by that use's line, so the press shows it with the words that page gives it (the words a
 * turn writes into a use stand in the page, never in the component's own card). Null where no page
 * of the turn uses it: the component itself.
 */
export function partShownAt(input: {
  readonly part: string;
  readonly screens: ReadonlyArray<string>;
  readonly files: ReadonlyMap<string, DesignText>;
}): { readonly file: string; readonly line: number } | null {
  const name = input.part.replace(/^parts\//u, "").replace(/\.html?$/u, "");
  // A component's tag is its file's name (`x-offer`): letters, digits and dashes alone.
  const tag = `<x-${name}`;
  const uses = (line: string) => {
    const at = line.indexOf(tag);
    return at >= 0 && /[\s/>]/u.test(line.charAt(at + tag.length));
  };
  for (const file of input.screens) {
    const lines = input.files.get(file)?.text.split("\n") ?? [];
    const at = lines.findIndex(uses);
    if (at >= 0) return { file, line: at + 1 };
  }
  return null;
}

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
}

/** The file of `design` a written path names, or null: a path as a call wrote it, either root. */
function fileIn(written: string, design: string): string | null {
  const folder = `${design.replace(/\/+$/u, "")}/`;
  const at = written.startsWith(folder) ? 0 : written.indexOf(`/${folder}`);
  if (at < 0) return null;
  return written.slice(at === 0 ? folder.length : at + folder.length + 1);
}

/**
 * The designs a turn drew in, each with its screens in the order first written; where it drew in
 * none, those it looked at. A design the Mate's list does not hold names nothing.
 */
export function turnDesigns(input: {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly wrote: ReadonlyArray<string>;
  /** The addresses its browser checks looked at. */
  readonly looked: ReadonlyArray<string>;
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
    if (!isDrawnFile(file)) return;
    const kind = designFileKind(file);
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
  // What it only looked at is shown where it drew nothing: beside a page it drew, a page that
  // stands as it stood says nothing of the turn.
  for (const address of found.size > 0 ? [] : input.looked) {
    const look = designLookOf(address);
    if (look?.screen == null) continue;
    if (input.designs.some((design) => design.path === look.design)) add(look.design, look.screen);
  }
  return input.designs.flatMap((design) => {
    const touched = found.get(design.path);
    if (touched === undefined) return [];
    return [{ path: design.path, name: design.name, ...touched }];
  });
}

/**
 * What a reply's design rows stand as: the designs it drew as the Mate's list holds them; while the
 * list is read, the room their pages will take (`designsAhead`). Once the list is read a design it
 * no longer holds has no row and no room, and a list that could not be read holds none.
 */
export function turnDesignRows(input: {
  readonly list:
    | { readonly state: "reading" | "failed" }
    | {
        readonly state: "known";
        readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
      };
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
  readonly drew?: ReadonlyArray<DrawnFile>;
}): { readonly designs: ReadonlyArray<TurnDesign>; readonly ahead: ReadonlyArray<DesignAhead> } {
  const { list, wrote, looked, drew } = input;
  if (list.state === "known")
    return {
      designs: turnDesigns({
        designs: list.designs,
        wrote,
        looked,
        ...(drew === undefined ? {} : { drew }),
      }),
      ahead: [],
    };
  return { designs: [], ahead: list.state === "reading" ? designsAhead(wrote, looked, drew) : [] };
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
  // The canvas's own list, which `placeScreens` lays and `pagesInOrder` reads in the one order.
  const all = [...files.keys()]
    .filter((file) => designFileKind(file) === "screen")
    .toSorted((a, b) => a.localeCompare(b));
  const trees = new Map(all.map((file) => [file, readScreen(files.get(file)!.text)] as const));
  const heads = new Map([...trees].map(([file, tree]) => [file, tree.head] as const));
  const places = placeScreens({
    screens: all.map((file) => ({ file, head: heads.get(file)! })),
    manifest: readManifest(files.get(MANIFEST_FILE)?.text ?? null),
    held: new Map(),
  });
  // A page the turn took away is gone for this reply, though a later turn made one of its name.
  const stands = (file: string) => files.has(file) && !design.removed.includes(file);
  // A shape lying loose on the canvas is no page: the reply shows none of them.
  const theme = files.get("theme.css")?.text ?? null;
  const page = (file: string) => {
    const tree = trees.get(file);
    return tree === undefined || looseThingOf(tree, theme) === null;
  };
  const touched = (
    design.screens.length === 0 && design.theme ? all : design.screens.filter(stands)
  ).filter(page);
  const present = new Set(all);
  const pages: DesignPages = {
    has: (file) => present.has(file),
    keys: () => present,
    self: (file) => {
      const head = heads.get(file);
      return head === undefined ? null : { name: head.title, width: head.width };
    },
  };
  const shown = new Set(touched);
  const ordered = pagesInOrder(all, places).filter((file) => shown.has(file));
  return {
    sheets: ordered.map((file) => {
      const desktop = desktopOf(file, pages);
      return {
        file,
        ...sheetShapeOf(files.get(file)!.text, file),
        how: design.added.includes(file)
          ? "added"
          : design.changed.includes(file)
            ? "changed"
            : null,
        title: ownName(files, desktop ?? file),
        pair: desktop === null ? null : deviceOfPage(file, pages) === "tablet" ? "tablet" : "phone",
      };
    }),
    parts: design.parts.filter(stands),
    gone: [...design.screens, ...design.parts].filter(
      (file) => told(design, file) && !stands(file),
    ),
  };
}

/**
 * Whether the Mate told what its turn's work left of a file (`TurnDesign.added`, `changed`,
 * `removed`): only then is one the design does not hold gone. A file a call names that the Mate
 * has not seen yet, or saw made and gone again within the work (written anew, moved, read in the
 * middle of a write), is no page of the reply, and no page that is gone.
 */
const told = (design: TurnDesign, file: string): boolean =>
  design.added.includes(file) || design.changed.includes(file) || design.removed.includes(file);

/** Whether a page a check took is one of the Mate's own designs: its picture is the design row's. */
export const isDesignPage = (page: string): boolean =>
  /\/api\/mate\/design\/(?:screen|sheet)(?:[?#]|$)/u.test(page);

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
  // A file the server saw drawn is said from its design's folder on (`design/checkout/home.html`).
  const told = /^design\/([^/]+)\/(.+)$/u.exec(path);
  const owner =
    told === null ? undefined : designs.find((each) => folderName(each.path) === told[1]);
  const written = (owner === undefined ? path : `${owner.path}/${told![2]!}`).replace(/\/+$/u, "");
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
 * Where a name starts in the words that end on it, as they were written ("… Home " ends on Home at
 * its H); null where they end on it only in other letters (a device said another way), which a
 * chip cannot take out of the sentence.
 */
export function saidCut(words: string, name: string): number | null {
  const said = words.replace(/[\s:(,—–-]+$/u, "");
  const at = said.toLowerCase().lastIndexOf(name.trim().toLowerCase());
  return at >= 0 && name.trim().length > 0 && at + name.trim().length === said.length ? at : null;
}

/** A design's folder name as `designsDrawnIn` names it: `app/design/checkout` is `checkout`. */
export const designFolderOf = (path: string): string => folderName(path);

/**
 * The pages a reply will show as sheets, by their files' names alone: what its row is laid by
 * while its design is not read yet. A phone's or a tablet's page by its name (`home-phone.html`)
 * stands at its device's size, any other at a desktop's: the size most pages are drawn at.
 */
export function sheetsGuessed(files: ReadonlyArray<string>): ReadonlyArray<DesignSheet> {
  return files.map((file) => {
    const device = /-(phone|mobile|tablet)\.html?$/iu.exec(file)?.[1]?.toLowerCase();
    const width = device === undefined ? 1440 : device === "tablet" ? 768 : 390;
    return {
      file,
      width,
      height: deviceHeight(width),
      cut: false,
      how: null,
      title: "",
      pair: device === undefined ? null : device === "tablet" ? "tablet" : "phone",
    };
  });
}
/** A name's width in the caption's face, near enough to give it room: per letter, and its sign's. */
const NAME_LETTER_PX = 7;
const NAME_SIGN_PX = 16;
/** What stands after a name where the run says how it left the page: New's badge, Changed's word. */
const HOW_PX = { added: 52, changed: 72 } as const;
/** Between two sheets of a line, and between two lines under their names, in px. */
export const SHEET_GAP = 10;
export const SHEET_LINE_GAP = 14;
/** The room a sheet's name takes under it: the gap and its line. */
export const NAME_ROOM = 26;
/** The least room a sheet has for its name, however narrow its page: every sheet says what it is. */
const NAME_LEAST = 64;
/** The most room a narrow sheet is given for its name's sake. */
const NAME_MOST = 150;
/** How wide a sheet's name stands with its device's sign and what the turn did to it, near enough. */
const namedPx = (sheet: Pick<DesignSheet, "title" | "pair" | "how">): number =>
  Math.ceil(sheet.title.length * NAME_LETTER_PX) +
  (sheet.pair === null ? 0 : NAME_SIGN_PX) +
  (sheet.how === null ? 0 : HOW_PX[sheet.how]);
/** Below this room the sheets are an index beside the canvas; from it they are the picture. */
const NARROW_ROOM = 480;
/**
 * The most a line holds, the most lines, the tallest a sheet stands (and one alone), and the least
 * the tallest stands however little the window leaves, by room.
 */
const LAID = {
  wide: { across: 4, lines: 2, tallest: 320, alone: 422, least: 120 },
  narrow: { across: 3, lines: 2, tallest: 132, alone: 200, least: 72 },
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
 * line of fewer sheets than the one over it keeps that one's scale.
 */
export function laySheets(
  all: ReadonlyArray<DesignSheet>,
  room: number,
  /** How high everything may stand, names and gaps with it; absent: as high as the room's kind lets it. */
  most?: number,
): SheetLines {
  const laid = room < NARROW_ROOM ? LAID.narrow : LAID.wide;
  const shown = all.slice(0, laid.across * laid.lines);
  if (shown.length === 0 || room <= 0) return { lines: [], more: 0, height: 0 };
  const lineCount = shown.length <= laid.across ? 1 : laid.lines;
  const first = Math.ceil(shown.length / lineCount);
  const split = lineCount === 1 ? [shown] : [shown.slice(0, first), shown.slice(first)];
  // A sheet narrower than its name (a phone's page) has the name's room, up to `NAME_MOST` and
  // never past an even share of the fullest line: names that together outgrew it left no scale at
  // which the line fits, and the pages over them shrank to specks.
  const share = (room - 1 - SHEET_GAP * (first - 1)) / first;
  const roomOf = (sheet: DesignSheet, scale: number) =>
    Math.max(Math.min(share, Math.max(NAME_LEAST, namedPx(sheet)), NAME_MOST), sheet.width * scale);
  const taken = (line: ReadonlyArray<DesignSheet>, scale: number) =>
    line.reduce((sum, sheet) => sum + roomOf(sheet, scale), 0) + SHEET_GAP * (line.length - 1);
  // The largest scale at which the fullest line fits: a sheet held to a name's room stops
  // shrinking, so the scale is found, not solved.
  // Of the height it may take, each line has its share, less its name's.
  const lineMost =
    most === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(laid.least, (most - SHEET_LINE_GAP * (lineCount - 1)) / lineCount - NAME_ROOM);
  let scale = Math.min(laid.tallest, lineMost) / Math.max(...shown.map((sheet) => sheet.height));
  for (const line of split) {
    // Whole pixels, rounded down, in a room a pixel short: a line never runs past its edge.
    for (let step = 0; step < 32 && taken(line, scale) > room - 1; step++) {
      scale *= Math.min(0.99, room / taken(line, scale));
    }
  }
  // One page alone is the answer: it stands whole to its fold, as wide as the column lets it.
  if (all.length === 1)
    scale = Math.min(Math.min(laid.alone, lineMost) / all[0]!.height, (room - 1) / all[0]!.width);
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
      const named = namedPx(sheet);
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
