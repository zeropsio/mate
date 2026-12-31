/** Which file of a design means what, and where its screens stand. */
import type {
  Box,
  DesignLink,
  DesignManifest,
  DesignNote,
  DesignPage,
  LiveScreen,
  PageGuides,
  Point,
  RowSpot,
  ScreenHead,
} from "./model.ts";

/** The folder every working copy keeps its designs in: `<copy>/design/<name>`. */
export const DESIGNS_FOLDER = "design";

/** The folder holding the project's designs: a name no service (no dash) and no lease (no number) has. */
export const PROJECT_HOME = "app-designs";
/** Where the project's design `name` stands on every Mate of the project: `app-designs/design/<name>`. */
export const projectDesignPath = (name: string): string =>
  `${PROJECT_HOME}/${DESIGNS_FOLDER}/${name}`;

/**
 * Beside the project's designs, each conversation's own copies of those it names or opens:
 * `<copies>/<conversation>/design/<name>`. Its agent draws there; nobody else writes there.
 */
export const COPIES_FOLDER = ".drawing";

/** A conversation's folder among the copies: its id, safe as one name of a path. */
export const copyFolderName = (conversation: string) =>
  encodeURIComponent(conversation).replaceAll(".", "%2E");

/**
 * Where every agent of a Mate draws the project's designs, from the Mate's root, and the guide it
 * reads first: a file beside them, since a crewmate's commands run where the server's address is not.
 */
export const projectDesignsIn = (root: string) => ({
  designs: `${root}/${PROJECT_HOME}/${DESIGNS_FOLDER}`,
  guide: `${root}/${PROJECT_HOME}/guide.md`,
});

const DESIGN_PATH = new RegExp(
  `(?:^|/)${PROJECT_HOME}/(?:\\${COPIES_FOLDER}/([^/]+)/)?${DESIGNS_FOLDER}/([^/]+)(?:/(.*))?$`,
  "u",
);

/**
 * The project's design a path is in, and the file of it (`""`: the design's folder), whether in the
 * design's own folder or in a conversation's copy of it (`conversation`), and `home`, the path's
 * part up to the project's designs' home (`…/app-designs/`), where their folder stands: every reader
 * that turns a path into a design reads it here, so a copy is never a design of its own.
 */
export const designPathOf = (
  path: string,
):
  | {
      readonly name: string;
      readonly file: string;
      readonly conversation?: string;
      readonly home: string;
    }
  | undefined => {
  const found = DESIGN_PATH.exec(path);
  if (found === null) return undefined;
  const [, folder, name, file] = found;
  let conversation: string | undefined;
  try {
    conversation = folder === undefined ? undefined : decodeURIComponent(folder);
  } catch {
    return undefined;
  }
  const head = found.index + (path[found.index] === "/" ? 1 : 0);
  return {
    name: name!,
    file: file ?? "",
    ...(conversation === undefined ? {} : { conversation }),
    home: `${path.slice(0, head)}${PROJECT_HOME}/`,
  };
};

/**
 * The project's design however a person or an agent writes it: any path to its folder
 * (`designPathOf`: from the Mate's root, absolute, or a conversation's copy of it), `design/<name>`,
 * or its name alone. Null for a path into a design (one of its files) or one that names none.
 */
export const designNamed = (written: string): string | null => {
  const trimmed = written.trim().replace(/\/+$/u, "");
  const found = designPathOf(trimmed);
  if (found !== undefined) return found.file === "" ? found.name : null;
  return /^(?:\.\/)?(?:design\/)?([^/]+)$/u.exec(trimmed)?.[1] ?? null;
};

/**
 * A file of a design however it is written: by its path in the design (`assets/egret.jpg`), by any
 * path to it (`designPathOf`, `design/<name>/…`), or a picture by its name alone, which is in
 * `assets/`.
 */
export const designAssetNamed = (written: string): string => {
  const trimmed = written.trim();
  const file = designPathOf(trimmed)?.file || trimmed.replace(/^(?:\.\/)+/u, "");
  const inAssets = /(?:^|\/)(assets\/.+)$/u.exec(file)?.[1];
  return inAssets ?? (file.includes("/") ? file : `assets/${file}`);
};

export const MANIFEST_FILE = "design.json";
export const THEME_FILE = "theme.css";
export const PARTS_FOLDER = "parts/";
export const ASSETS_FOLDER = "assets/";

/**
 * The photo a file of the design belongs to: the folder the photo editor keeps it in
 * (`assets/egret.photo/…`), by its name (`egret`); null for any other file.
 */
export const photoOfFile = (file: string): string | null =>
  /^assets\/(?:.+\/)?([^/]+)\.photo\/[^/]+$/u.exec(file)?.[1] ?? null;
/** The space the canvas leaves between screens it places itself. */
export const SCREEN_GAP = 120;
/** The height a screen is placed with while it is as tall as its content and not yet measured. */
export const UNMEASURED_SCREEN_HEIGHT = 900;

export type DesignFileKind = "manifest" | "theme" | "part" | "screen" | "asset" | "other";

const isHtml = (file: string) => /\.html?$/i.test(file);

export const designFileKind = (file: string): DesignFileKind => {
  if (file === MANIFEST_FILE) return "manifest";
  if (file === THEME_FILE) return "theme";
  if (file.startsWith(ASSETS_FOLDER)) return file.length > ASSETS_FOLDER.length ? "asset" : "other";
  if (file.startsWith(PARTS_FOLDER)) {
    const rest = file.slice(PARTS_FOLDER.length);
    return isHtml(rest) && !rest.includes("/") ? "part" : "other";
  }
  return isHtml(file) && !file.includes("/") ? "screen" : "other";
};

export const EMPTY_MANIFEST: DesignManifest = {
  name: null,
  places: {},
  rows: {},
  guides: {},
  pages: [],
  slides: [],
  live: [],
  notes: [],
  appTheme: null,
  appThemeAt: {},
  library: null,
  isLibrary: false,
  isStyle: false,
  links: {},
};

/** A folder name a design may call its library by: one folder beside it, no way up or down. */
const isFolderName = (name: string) => /^[^/\\]+$/u.test(name) && name !== "." && name !== "..";

/** The folder of the design named `name` beside the one at `path`: `design/brand` beside `design/shop`. */
export const neighbourPath = (path: string, name: string): string => {
  const folder = path.replace(/\/+$/u, "");
  const cut = folder.lastIndexOf("/");
  return cut < 0 ? name : `${folder.slice(0, cut)}/${name}`;
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === "string";

const readJson = (text: string | null): Json | null => {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
};

const readPoint = (value: unknown): Point | null =>
  isObject(value) && isNumber(value.x) && isNumber(value.y) ? { x: value.x, y: value.y } : null;

const readLive = (value: unknown): LiveScreen | null => {
  if (!isObject(value) || !isText(value.id)) return null;
  const url = isText(value.url) && /^https?:\/\//u.test(value.url) ? value.url : null;
  if (url === null && (!isText(value.service) || !isText(value.path))) return null;
  const own = readPoint(value);
  const at = own ?? { x: 0, y: 0 };
  return {
    placed: own !== null,
    id: value.id,
    service: url === null && isText(value.service) ? value.service : "",
    path: url === null && isText(value.path) ? value.path : "",
    url,
    picture:
      isObject(value.picture) &&
      isText(value.picture.file) &&
      value.picture.file.startsWith(ASSETS_FOLDER) &&
      isText(value.picture.url) &&
      isText(value.picture.at)
        ? { file: value.picture.file, url: value.picture.url, at: value.picture.at }
        : null,
    title: isText(value.title) ? value.title : null,
    screen: isText(value.screen) ? value.screen : null,
    x: at.x,
    y: at.y,
    width: isNumber(value.width) && value.width > 0 ? value.width : 1440,
    height: isNumber(value.height) && value.height > 0 ? value.height : UNMEASURED_SCREEN_HEIGHT,
  };
};

/** A short name for exactly this text (FNV-1a, 32 bits): what a link's `at` records of each side. */
export const textHash = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

const readLink = (value: unknown): DesignLink | null => {
  if (!isObject(value) || !isText(value.app) || value.app.trim() === "") return null;
  const at = value.at;
  return {
    app: value.app.trim(),
    at: isObject(at) && isText(at.part) && isText(at.app) ? { part: at.part, app: at.app } : null,
  };
};

const readWriter = (value: unknown): DesignNote["who"] =>
  isObject(value) && (value.kind === "person" || value.kind === "mate") && isText(value.id)
    ? { kind: value.kind, id: value.id }
    : undefined;
const readAnchor = (value: unknown): DesignNote["anchor"] => {
  if (!isObject(value) || !isText(value.tag) || typeof value.label !== "string") return undefined;
  const nth =
    typeof value.nth === "number" && Number.isInteger(value.nth) && value.nth >= 0 ? value.nth : 0;
  const dx = typeof value.dx === "number" && Number.isFinite(value.dx) ? value.dx : 0;
  const dy = typeof value.dy === "number" && Number.isFinite(value.dy) ? value.dy : 0;
  return { tag: value.tag, label: value.label, nth, dx, dy };
};

/** Whole lines only: a run that is no list of `x, y` pairs is left out, the others stay. */
const readLines = (value: unknown): DesignNote["lines"] => {
  const lines = (Array.isArray(value) ? value : []).filter(
    (line): line is ReadonlyArray<number> =>
      Array.isArray(line) &&
      line.length >= 4 &&
      line.length % 2 === 0 &&
      line.every((each) => typeof each === "number" && Number.isFinite(each)),
  );
  return lines.length === 0 ? undefined : lines;
};

/** A note as the file holds it: its lines stand beside the notes, in `drawings`. */
const noteInFile = (note: DesignNote) => {
  const { lines: _lines, ...rest } = note;
  return rest;
};

const readNote = (value: unknown): DesignNote | null => {
  if (!isObject(value) || !isText(value.id) || !isText(value.text)) return null;
  const at = readPoint(value) ?? { x: 0, y: 0 };
  const replies = Array.isArray(value.replies) ? value.replies : [];
  return {
    id: value.id,
    text: value.text,
    by: isText(value.by) ? value.by : "",
    ...(readWriter(value.who) === undefined ? {} : { who: readWriter(value.who) }),
    ...(readAnchor(value.anchor) === undefined ? {} : { anchor: readAnchor(value.anchor) }),
    at: isText(value.at) ? value.at : "",
    screen: isText(value.screen) ? value.screen : null,
    done: value.done === true,
    color: isText(value.color) && value.color.trim() !== "" ? value.color : null,
    picture:
      isText(value.picture) && value.picture.startsWith(ASSETS_FOLDER) ? value.picture : null,
    ...(isText(value.copy) && designFileKind(value.copy) === "screen" ? { copy: value.copy } : {}),
    x: at.x,
    y: at.y,
    replies: replies.flatMap((reply) =>
      isObject(reply) && isText(reply.text)
        ? [
            {
              ...(isText(reply.id) ? { id: reply.id } : {}),
              by: isText(reply.by) ? reply.by : "",
              ...(readWriter(reply.who) === undefined ? {} : { who: readWriter(reply.who) }),
              at: isText(reply.at) ? reply.at : "",
              text: reply.text,
            },
          ]
        : [],
    ),
  };
};

/** What a design whose file says no name is called: its folder's name in words, `night-market` as Night market. */
export const folderInWords = (folder: string): string => {
  const words = folder.replace(/[-_]+/g, " ").trim();
  return words === "" ? folder : words[0]!.toUpperCase() + words.slice(1);
};

/** Reads what is there and leaves the rest at its default: a hand-written file never fails whole. */
export const readManifest = (text: string | null): DesignManifest => {
  const json = readJson(text);
  if (!json) return EMPTY_MANIFEST;
  const places: Record<string, Point> = {};
  if (isObject(json.places)) {
    for (const [file, value] of Object.entries(json.places)) {
      const point = readPoint(value);
      if (point) places[file] = point;
    }
  }
  const rows: Record<string, RowSpot> = {};
  if (isObject(json.rows)) {
    for (const [file, value] of Object.entries(json.rows)) {
      if (
        isObject(value) &&
        typeof value.at === "number" &&
        Number.isFinite(value.at) &&
        typeof value.n === "number" &&
        Number.isFinite(value.n)
      ) {
        rows[file] =
          typeof value.wrap === "number" && Number.isFinite(value.wrap) && value.wrap > 0
            ? { at: value.at, n: value.n, wrap: value.wrap }
            : { at: value.at, n: value.n };
      }
    }
  }
  const guides: Record<string, PageGuides> = {};
  if (isObject(json.guides)) {
    const lines = (value: unknown) =>
      Array.isArray(value) ? value.filter(isNumber) : ([] as ReadonlyArray<number>);
    for (const [file, value] of Object.entries(json.guides)) {
      if (!isObject(value)) continue;
      const page = { x: lines(value.x), y: lines(value.y) };
      if (page.x.length + page.y.length > 0) guides[file] = page;
    }
  }
  return {
    name: isText(json.name) && json.name.trim() !== "" ? json.name : null,
    places,
    rows,
    guides,
    pages: Array.isArray(json.pages)
      ? json.pages.flatMap((page) =>
          isObject(page) && isText(page.name) && page.name.trim() !== ""
            ? [
                {
                  name: page.name.trim(),
                  screens: Array.isArray(page.screens) ? page.screens.filter(isText) : [],
                },
              ]
            : [],
        )
      : [],
    slides: Array.isArray(json.slides) ? json.slides.filter(isText) : [],
    live: Array.isArray(json.live) ? json.live.flatMap((value) => readLive(value) ?? []) : [],
    notes: (Array.isArray(json.notes) ? json.notes : []).flatMap((value) => {
      const note = readNote(value);
      if (note === null) return [];
      const lines = isObject(json.drawings) ? readLines(json.drawings[note.id]) : undefined;
      return [lines === undefined ? note : { ...note, lines }];
    }),
    appTheme: isText(json.appTheme) && json.appTheme.trim() !== "" ? json.appTheme : null,
    appThemeAt: isObject(json.appThemeAt)
      ? Object.fromEntries(
          Object.entries(json.appThemeAt).filter((entry): entry is [string, string] =>
            isText(entry[1]),
          ),
        )
      : {},
    library: isText(json.library) && isFolderName(json.library.trim()) ? json.library.trim() : null,
    isLibrary: json.isLibrary === true,
    isStyle: json.isStyle === true,
    links: isObject(json.links)
      ? Object.fromEntries(
          Object.entries(json.links).flatMap(([file, value]) => {
            const link = designFileKind(file) === "part" ? readLink(value) : null;
            return link === null ? [] : [[file, link]];
          }),
        )
      : {},
  };
};

/** A free name for a page beside `file`: `home-2.html`, numbered past every name in `taken`. */
export const freeName = (file: string, taken: ReadonlySet<string>): string => {
  const at = file.lastIndexOf(".");
  const [stem, end] = at === -1 ? [file, ""] : [file.slice(0, at), file.slice(at)];
  const [, word = stem, n = "1"] = /^(.*)-(\d+)$/u.exec(stem) ?? [];
  for (let next = Number(n) + 1; ; next++) {
    const name = `${word}-${String(next)}${end}`;
    if (!taken.has(name)) return name;
  }
};

/**
 * `manifest` with the screen `added` standing right after `file`: next to it in its row, or at its
 * right where it stands at a place of its own (`width` its width), on the same page of the design.
 */
export const besideIn = (
  manifest: DesignManifest,
  file: string,
  added: string,
  width: number,
): DesignManifest => {
  const spot = manifest.rows[file];
  const place = manifest.places[file];
  const after = Object.values(manifest.rows).flatMap((one) =>
    spot !== undefined && one.at === spot.at && one.n > spot.n ? [one.n] : [],
  );
  return {
    ...manifest,
    rows:
      spot === undefined
        ? manifest.rows
        : {
            ...manifest.rows,
            [added]: {
              ...spot,
              n: (spot.n + (after.length > 0 ? Math.min(...after) : spot.n + 2)) / 2,
            },
          },
    places:
      spot === undefined && place !== undefined
        ? { ...manifest.places, [added]: { x: place.x + width + SCREEN_GAP, y: place.y } }
        : manifest.places,
    pages: manifest.pages.map((page) =>
      page.screens.includes(file)
        ? { ...page, screens: page.screens.flatMap((one) => (one === file ? [one, added] : [one])) }
        : page,
    ),
  };
};

/** Keys the reader does not know are kept as they stand in `before`. */
export const writeManifest = (before: string | null, next: DesignManifest): string => {
  const kept = readJson(before) ?? {};
  const known: Json = {
    name: next.name ?? undefined,
    places: Object.keys(next.places).length > 0 ? next.places : undefined,
    rows: Object.keys(next.rows).length > 0 ? next.rows : undefined,
    guides: Object.values(next.guides).some((page) => page.x.length + page.y.length > 0)
      ? Object.fromEntries(
          Object.entries(next.guides).flatMap(([file, { x, y }]) =>
            x.length + y.length > 0 ? [[file, { x, y }]] : [],
          ),
        )
      : undefined,
    pages:
      next.pages.length > 0
        ? next.pages.map((page) => ({ name: page.name, screens: [...page.screens] }))
        : undefined,
    slides: next.slides.length > 0 ? next.slides : undefined,
    live:
      next.live.length > 0
        ? next.live.map(({ screen, placed, x, y, url, service, path, picture, ...page }) => ({
            ...(url === null ? { service, path } : { url }),
            ...(picture === null ? {} : { picture }),
            ...page,
            ...(placed ? { x, y } : {}),
            ...(screen === null ? {} : { screen }),
          }))
        : undefined,
    notes: next.notes.length > 0 ? next.notes.map(noteInFile) : undefined,
    // Beside the notes, by their id, never in them: a Mate from before the Marker writes notes with
    // the fields it knows and keeps every other key of the file whole.
    drawings: next.notes.some((note) => note.lines !== undefined)
      ? Object.fromEntries(
          next.notes.flatMap(({ id, lines }) => (lines === undefined ? [] : [[id, lines]])),
        )
      : undefined,
    appTheme: next.appTheme ?? undefined,
    appThemeAt: Object.keys(next.appThemeAt).length > 0 ? next.appThemeAt : undefined,
    library: next.library ?? undefined,
    isLibrary: next.isLibrary ? true : undefined,
    isStyle: next.isStyle ? true : undefined,
    links:
      Object.keys(next.links).length > 0
        ? Object.fromEntries(
            Object.entries(next.links).map(([file, { app, at }]) => [
              file,
              at === null ? { app } : { app, at },
            ]),
          )
        : undefined,
  };
  const out: Json = {};
  // The file's own order first, then what it did not have yet.
  for (const [key, value] of Object.entries(kept)) {
    if (key in known) {
      if (known[key] !== undefined) out[key] = known[key];
    } else {
      out[key] = value;
    }
  }
  for (const [key, value] of Object.entries(known)) {
    if (!(key in out) && value !== undefined) out[key] = value;
  }
  return `${JSON.stringify(out, null, 2)}\n`;
};

/** What of the file is people's talk about the design, never the design: its notes and their lines. */
const TALK = ["notes", "drawings"] as const;

/**
 * An earlier `design.json` as it comes back: with the notes of `now`, which are talk about the
 * design and nobody's to undo. The very same text where the notes are the same; null for no file.
 */
export const withNotesOf = (then: string | null, now: string | null): string | null => {
  const [past, present] = [readJson(then) ?? {}, readJson(now) ?? {}];
  if (TALK.every((key) => JSON.stringify(past[key]) === JSON.stringify(present[key]))) return then;
  const next = { ...past };
  for (const key of TALK) {
    if (present[key] === undefined) delete next[key];
    else next[key] = present[key];
  }
  return `${JSON.stringify(next, null, 2)}\n`;
};

/**
 * A screen's version (`home.v2.html` is the second of `home.html`): its screen and its number;
 * null for a screen of its own.
 */
export const versionOfFile = (
  file: string,
): { readonly base: string; readonly n: number } | null => {
  const match = /^(.+)\.v(\d+)\.(html?)$/iu.exec(file);
  if (!match) return null;
  const n = Number(match[2]);
  return n >= 2 ? { base: `${match[1]!}.${match[3]!}`, n } : null;
};

/** A version's own name: its title without its screen's ("Breakfast · Weekend chalkboard"). */
export const ownVersionName = (name: string, base: string) =>
  name.startsWith(`${base} · `) ? name.slice(base.length + 3) : name;

/** A screen and its versions, the screen first, then by number. */
export interface VersionSet {
  readonly base: string;
  readonly members: ReadonlyArray<string>;
}

/** Every screen that has versions, in the screens' order; a version without its screen is none. */
export const versionSets = (screens: ReadonlyArray<string>): ReadonlyArray<VersionSet> => {
  const present = new Set(screens);
  const byBase = new Map<string, Array<{ file: string; n: number }>>();
  for (const file of screens) {
    const version = versionOfFile(file);
    if (!version || !present.has(version.base)) continue;
    const list = byBase.get(version.base) ?? [];
    list.push({ file, n: version.n });
    byBase.set(version.base, list);
  }
  return screens.flatMap((base) => {
    const versions = byBase.get(base);
    if (!versions) return [];
    return [
      { base, members: [base, ...versions.toSorted((a, b) => a.n - b.n).map((v) => v.file)] },
    ];
  });
};

/**
 * The versions design.json gives no place: their place is no fact of its own but follows their
 * screen (`placeScreens`), so nobody writes it.
 */
export const versionRows = (
  screens: ReadonlyArray<string>,
  manifest: DesignManifest,
): ReadonlySet<string> => {
  const rows = new Set(
    versionSets(screens).flatMap((set) =>
      set.members.slice(1).filter((file) => manifest.places[file] === undefined),
    ),
  );
  // A version's phone and tablet pages stand beside it in its row, so they follow it too.
  const all = new Set(screens);
  for (const file of screens) {
    const desktop = desktopOf(file, all);
    if (desktop !== null && rows.has(desktop) && manifest.places[file] === undefined)
      rows.add(file);
  }
  return rows;
};

/** A row of versions with each one's phone and tablet pages right after it. */
const withVersionCompanions = (
  row: ReadonlyArray<string>,
  screens: ReadonlyArray<string>,
  rows: ReadonlySet<string>,
): ReadonlyArray<string> => {
  const all = new Set(screens);
  return row.flatMap((version) => [
    version,
    ...screens.filter((file) => rows.has(file) && desktopOf(file, all) === version),
  ]);
};

/**
 * Between one line of screens and the next, and over a row of versions: room for the screens'
 * names, which keep their size at any zoom, down to about a tenth.
 */
export const LINE_GAP = SCREEN_GAP * 2;

/**
 * The screens on a page: those it names, and on the first page every screen no page names. With
 * no pages, every screen.
 */
export const screensOnPage = (
  screens: ReadonlyArray<string>,
  pages: ReadonlyArray<DesignPage>,
  page: string | null,
): ReadonlyArray<string> => {
  if (pages.length === 0) return screens;
  const shown = pages.find((each) => each.name === page) ?? pages[0]!;
  const named = new Set(pages.flatMap((each) => each.screens));
  const own = new Set(shown.screens);
  const first = shown === pages[0];
  return screens.filter((screen) => {
    // A version stands with its screen.
    const base = versionOfFile(screen)?.base ?? screen;
    return own.has(base) || own.has(screen) || (first && !named.has(base) && !named.has(screen));
  });
};

/** A row of screens wraps once it would pass about four desktop widths. */
export const ROW_WRAP = 6400;

/**
 * How long after a row's last arrival a new screen still joins it: a turn writes its screens
 * minutes apart at most. Neither the server nor the canvas sees turns where they place screens;
 * this pause stands for one ending.
 */
export const ARRIVAL_ROW_MS = 5 * 60 * 1000;

/**
 * The desktop page a phone or tablet page is drawn beside, the one answer every reader takes (Play,
 * a shared design and its folder, versions, the asks, the canvas): by its file's name
 * (`home-phone.html` of `home.html`), else by its own name, the desktop page's followed by phone,
 * mobile or tablet ("Home, phone"), where it is drawn that wide and that desktop page is there.
 */
export const desktopOf = (file: string, pages: DesignPages): string | null => {
  const named = /^(.+)-(?:phone|mobile|tablet)\.(html?)$/iu.exec(file);
  if (named) {
    const base = `${named[1]}.${named[2]}`;
    if (pages.has(base)) return base;
  }
  const own = pages.self?.(file);
  const said = own ? DEVICE_NAMED.exec(own.name.trim()) : null;
  if (!own || !said || pages.keys === undefined) return null;
  const device = said[2]!.toLowerCase() === "tablet" ? "tablet" : "phone";
  if (deviceOfWidth(own.width) !== device) return null;
  const desktopName = said[1]!.trim().toLowerCase();
  for (const other of pages.keys()) {
    if (other === file || designFileKind(other) !== "screen") continue;
    const theirs = pages.self?.(other);
    if (theirs && deviceOfWidth(theirs.width) === "desktop")
      if (theirs.name.trim().toLowerCase() === desktopName) return other;
  }
  return null;
};

/** What a page says of itself: its own name (its `<title>`) and the width it is drawn for. */
export interface PageSelf {
  readonly name: string;
  readonly width: number;
}

/**
 * A design's pages as `desktopOf` reads them: which there are, every one of them, and what each
 * says of itself. A reader that knows no more than the files' names gets the answer by name alone.
 */
export interface DesignPages {
  readonly has: (file: string) => boolean;
  readonly keys?: () => Iterable<string>;
  readonly self?: (file: string) => PageSelf | null;
}

/** "Home, phone", "Home - Mobile", "Home (tablet)", "Home tablet": the page it is drawn beside. */
const DEVICE_NAMED = /^(.+?)\s*(?:,\s*|[-–—]\s*|\(\s*|\[\s*|\s)(phone|mobile|tablet)\s*[)\]]?$/iu;

/** A width this narrow is a phone's; under a laptop's width, a tablet's. */
const PHONE_BELOW = 600;
const TABLET_BELOW = 1024;

export type PageDevice = "desktop" | "tablet" | "phone";

/** The device a width is drawn for. */
export const deviceOfWidth = (width: number): PageDevice =>
  width < PHONE_BELOW ? "phone" : width < TABLET_BELOW ? "tablet" : "desktop";

/**
 * The device a page is drawn for among the design's pages: a desktop page's own phone or tablet
 * page (`desktopOf`) is that device's, said by its file's name or its width; any other is a desktop
 * page, whatever its width.
 */
export const deviceOfPage = (file: string, pages: DesignPages): PageDevice => {
  if (desktopOf(file, pages) === null) return "desktop";
  if (/-tablet\.html?$/iu.test(file)) return "tablet";
  if (/-(?:phone|mobile)\.html?$/iu.test(file)) return "phone";
  const width = pages.self?.(file)?.width;
  return width !== undefined && deviceOfWidth(width) === "tablet" ? "tablet" : "phone";
};

/** A design's start page, which leads its pages wherever nothing else says their order. */
export const isStartPage = (file: string): boolean => /^(?:home|index)\.html?$/iu.test(file);

/** The screens in the order given, the start page first. */
export const startFirst = (files: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...files.filter(isStartPage),
  ...files.filter((file) => !isStartPage(file)),
];

/** Pages whose tops differ by less than this are read as one line of the canvas. */
const LINE_SLACK = 40;

/**
 * A design's pages in the one order every surface shows them in (the list, the canvas, a reply,
 * Play, an export, a shared page): as the canvas lays them (`layDesign`, which lays new pages in
 * the order they came, the start page first), read line by line from the top, each line from the
 * left; a version after its page, a phone or tablet page after its desktop one. Never by name.
 */
export const pagesInOrder = (
  files: ReadonlyArray<string>,
  places: ReadonlyMap<string, Point>,
): ReadonlyArray<string> => {
  const present = new Set(files);
  // A page that stands with another is read with it: its place is the other's.
  const leadOf = (file: string): string => {
    const desktop = desktopOf(file, present) ?? file;
    const base = versionOfFile(desktop)?.base;
    return base !== undefined && present.has(base) ? base : desktop;
  };
  const at = (file: string) => places.get(file) ?? { x: 0, y: 0 };
  const leadOfFile = new Map(files.map((file) => [file, leadOf(file)]));
  const leads = [...new Set(leadOfFile.values())];
  const byTop = leads.toSorted((a, b) => at(a).y - at(b).y);
  const lines: string[][] = [];
  for (const file of byTop) {
    const line = lines.at(-1);
    if (line && at(file).y - at(line[0]!).y < LINE_SLACK) line.push(file);
    else lines.push([file]);
  }
  const reading = lines.flatMap((line) => line.toSorted((a, b) => at(a).x - at(b).x));
  const rank = (file: string) => {
    const desktop = desktopOf(file, present) ?? file;
    return [versionOfFile(desktop)?.n ?? 1, desktop === file ? 0 : 1] as const;
  };
  const led = new Map<string, string[]>();
  for (const file of files) {
    const lead = leadOfFile.get(file)!;
    const group = led.get(lead);
    if (group) group.push(file);
    else led.set(lead, [file]);
  }
  return reading.flatMap((lead) =>
    (led.get(lead) ?? []).toSorted((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]),
  );
};

/** The screens in the order given, each desktop's phone and tablet screens right after it. */
export const withCompanions = (files: ReadonlyArray<string>): ReadonlyArray<string> => {
  const all = new Set(files);
  const companions = new Map<string, string[]>();
  for (const file of files) {
    const base = desktopOf(file, all);
    if (base !== null) companions.set(base, [...(companions.get(base) ?? []), file]);
  }
  return files.flatMap((file) =>
    desktopOf(file, all) !== null ? [] : [file, ...(companions.get(file) ?? [])],
  );
};

/** Where the next screen of a row goes: the row's left edge, the next place in its line. */
export interface RowCursor {
  readonly left: number;
  readonly x: number;
  readonly y: number;
  /** The tallest screen in the line so far: where a wrapped line starts under it. */
  readonly height: number;
}

/** Screens laid in a row from `cursor`, in the order given, wrapping after `ROW_WRAP`. */
export const layInRow = (
  sizes: ReadonlyArray<{ readonly file: string; readonly width: number; readonly height: number }>,
  cursor: RowCursor,
  wrap: number = ROW_WRAP,
): { readonly places: ReadonlyMap<string, Point>; readonly cursor: RowCursor } => {
  const places = new Map<string, Point>();
  let { x, y, height } = cursor;
  for (const size of sizes) {
    if (x > cursor.left && x + size.width - cursor.left > wrap) {
      y += height + LINE_GAP;
      x = cursor.left;
      height = 0;
    }
    places.set(size.file, { x, y });
    x += size.width + SCREEN_GAP;
    height = Math.max(height, size.height);
  }
  return { places, cursor: { left: cursor.left, x, y, height } };
};

/** A new row under everything that stands, its left edge at theirs. */
export const rowUnder = (standing: ReadonlyArray<Box>): RowCursor =>
  standing.length === 0
    ? { left: 0, x: 0, y: 0, height: 0 }
    : {
        left: Math.min(...standing.map((box) => box.x)),
        x: Math.min(...standing.map((box) => box.x)),
        y: Math.max(...standing.map((box) => box.y + box.height)) + SCREEN_GAP * 2,
        height: 0,
      };

/**
 * `after` as a person's act leaves the design, every other screen standing where it stood: what a
 * person puts down (drawn, dragged, nudged, pasted, duplicated) moves nothing else, and may lie
 * over what stands. A screen the act would move (its row closing up behind one taken out of it, or
 * starting under one put in its way) is given the place it stands at now, out of its row; the rows
 * of what an agent lays still flow. Overlapping is allowed.
 */
export const keepStanding = (
  before: Parameters<typeof layDesign>[0],
  after: Parameters<typeof layDesign>[0],
): DesignManifest => {
  const was = layDesign(before).screens;
  let manifest = after.manifest;
  // A screen given its place lets its row close up behind it: each round holds what that moves.
  for (let round = 0; round < was.size; round += 1) {
    const now = layDesign({ ...after, manifest }).screens;
    const moved = [...was].filter(([file, box]) => {
      const there = now.get(file);
      return (
        manifest.places[file] === undefined &&
        there !== undefined &&
        (there.x !== box.x || there.y !== box.y)
      );
    });
    if (moved.length === 0) break;
    const pins = Object.fromEntries(moved.map(([file, box]) => [file, { x: box.x, y: box.y }]));
    manifest = {
      ...manifest,
      places: { ...manifest.places, ...pins },
      rows: Object.fromEntries(Object.entries(manifest.rows).filter(([file]) => !(file in pins))),
    };
  }
  return manifest;
};

/**
 * Where every screen stands, the canvas's one derivation (`layDesign`), the screens alone.
 */
export const placeScreens = (input: Parameters<typeof layDesign>[0]): ReadonlyMap<string, Box> =>
  layDesign(input).screens;

/**
 * Where every screen and every page of the app stands, the canvas's one derivation. A screen a
 * person put somewhere stands at its place, its versions in a row under it, and moves nothing
 * else. The others stand in rows (`design.json`'s `rows`) that flow from the origin, each row
 * under the row before it as the screens show (`heights`, measured; else the sizes their files
 * name) and under whatever stands at a place of its own in its way, left edges aligned, in their order, each
 * phone screen after its desktop one, wrapping after about four desktop widths. In a row each
 * screen is a block with what belongs to it: its versions in a row under it and the page of the
 * app built from it at its right, so the next screen, line and row stand clear of them all. A
 * screen with neither place nor row yet (its row not written) goes on in the last row. A page of
 * the app with no screen stands at its own place, or with none in a line of its own after the
 * rest. A component's card with no place stands in a line of its own under all of it: opening one
 * moves nothing. A place is design.json's alone: its Mate keeps a person's place against an
 * agent's write made on a copy without it (`fileOps`, by entries).
 */
export const layDesign = (input: {
  readonly screens: ReadonlyArray<{ readonly file: string; readonly head: ScreenHead }>;
  readonly manifest: DesignManifest;
  readonly heights?: ReadonlyMap<string, number>;
}): { readonly screens: ReadonlyMap<string, Box>; readonly live: ReadonlyMap<string, Box> } => {
  const files = input.screens.map((screen) => screen.file);
  const heads = new Map(input.screens.map((screen) => [screen.file, screen.head]));
  const heights = input.heights ?? new Map<string, number>();
  const versions = versionRows(files, input.manifest);
  const sets = new Map(
    versionSets(files).map((set) => [
      set.base,
      withVersionCompanions(
        set.members.slice(1).filter((file) => versions.has(file)),
        files,
        versions,
      ),
    ]),
  );
  const pairedTo = new Map<string, LiveScreen[]>();
  for (const page of input.manifest.live) {
    if (page.screen !== null && heads.has(page.screen)) {
      pairedTo.set(page.screen, [...(pairedTo.get(page.screen) ?? []), page]);
    }
  }
  const sizeOfFile = (file: string) => sizeOf(heads.get(file)!, file);
  const shown = (file: string) => {
    const size = sizeOfFile(file);
    return { width: size.width, height: Math.max(heights.get(file) ?? 0, size.height) };
  };
  const placed = new Map<string, Box>();
  const live = new Map<string, Box>();
  /** Everything laid so far, as tall as it shows. */
  const standing: Box[] = [];
  const stand = (box: Box) => standing.push(box);

  /**
   * A screen and what belongs to it, from its top left: in a line the screen, its phone and
   * tablet screens and the pages of the app built from them; under them the screen's versions.
   */
  const block = (file: string, companions: ReadonlyArray<string>, room = 0) => {
    const along = [file, ...companions].flatMap((each) => [
      { kind: "screen" as const, id: each, ...shown(each) },
      ...(pairedTo.get(each) ?? []).map((page) => ({
        kind: "page" as const,
        id: page.id,
        width: page.width,
        height: page.height,
      })),
    ]);
    const lineWidth = along.reduce((sum, item) => sum + item.width + SCREEN_GAP, -SCREEN_GAP);
    const top = Math.max(...along.map((item) => item.height));
    const row = sets.get(file) ?? [];
    const rowSizes = row.map(shown);
    // The versions wrap under the screen within its own width, or within `room` where they stand
    // clear of everything beside it: their coming never widens its block in its line, so no
    // screen beside it moves.
    const width = Math.max(lineWidth, ...rowSizes.map((size) => size.width));
    const wrapAt = Math.max(width, room);
    const offsets: Array<{ x: number; y: number }> = [];
    let lineX = 0;
    let lineY = 0;
    let lineHeight = 0;
    let reach = 0;
    for (const size of rowSizes) {
      if (lineX > 0 && lineX + size.width > wrapAt) {
        lineY += lineHeight + LINE_GAP;
        lineX = 0;
        lineHeight = 0;
      }
      offsets.push({ x: lineX, y: lineY });
      reach = Math.max(reach, lineX + size.width);
      lineX += size.width + SCREEN_GAP;
      lineHeight = Math.max(lineHeight, size.height);
    }
    const rowHeight = lineY + lineHeight;
    return {
      width,
      height: top + (row.length > 0 ? LINE_GAP + rowHeight : 0),
      /** Where its versions stand, from its top left; null without any. */
      versions:
        row.length === 0 ? null : { x: 0, y: top + LINE_GAP, width: reach, height: rowHeight },
      put: (x: number, y: number) => {
        let at = x;
        for (const item of along) {
          const box = { x: at, y, width: item.width, height: item.height };
          if (item.kind === "screen") placed.set(item.id, { x: at, y, ...sizeOfFile(item.id) });
          else live.set(item.id, box);
          stand(box);
          at += item.width + SCREEN_GAP;
        }
        row.forEach((version, index) => {
          const size = rowSizes[index]!;
          const at = { x: x + offsets[index]!.x, y: y + top + LINE_GAP + offsets[index]!.y };
          placed.set(version, { ...at, ...sizeOfFile(version) });
          stand({ ...at, ...size });
        });
      },
    };
  };

  const rows = new Map<number, Array<{ file: string; n: number }>>();
  const wraps = new Map<number, number>();
  const loose: string[] = [];
  /** Components' cards with no place: a line of their own under everything, moving nothing. */
  const cards: string[] = [];
  const own: string[] = [];
  for (const screen of input.screens) {
    if (versions.has(screen.file)) continue;
    const at = input.manifest.places[screen.file];
    const spot = input.manifest.rows[screen.file];
    if (at) {
      placed.set(screen.file, { ...at, ...sizeOfFile(screen.file) });
      own.push(screen.file);
    } else if (spot) {
      rows.set(spot.at, [...(rows.get(spot.at) ?? []), { file: screen.file, n: spot.n }]);
      if (spot.wrap !== undefined) wraps.set(spot.at, Math.max(wraps.get(spot.at) ?? 0, spot.wrap));
    } else if (designFileKind(screen.file) === "part") cards.push(screen.file);
    else loose.push(screen.file);
  }
  // Screens at their own places: their pages at their right, their versions under them.
  for (const file of own) {
    const box = placed.get(file)!;
    stand({ ...box, ...shown(file) });
    let at = box.x + box.width + SCREEN_GAP;
    for (const page of pairedTo.get(file) ?? []) {
      const pageBox = { x: at, y: box.y, width: page.width, height: page.height };
      live.set(page.id, pageBox);
      stand(pageBox);
      at += page.width + SCREEN_GAP;
    }
  }
  if (versions.size > 0) {
    const before = new Set(placed.keys());
    placeVersionRows(input.screens, placed, versions, heights);
    for (const [file, box] of placed) {
      if (!before.has(file))
        stand({ ...box, height: Math.max(heights.get(file) ?? 0, box.height) });
    }
  }
  const unpaired = input.manifest.live.filter(
    (page) => page.screen === null || !heads.has(page.screen),
  );
  for (const page of unpaired) {
    if (!page.placed) continue;
    const box = { x: page.x, y: page.y, width: page.width, height: page.height };
    live.set(page.id, box);
    stand(box);
  }

  // The rows flow from the origin, each under the one before it. What stands at a place of its
  // own moves no row, unless it lies in the row's way: then the row starts under it.
  const apart = [...standing];
  const flowed: Box[] = [];
  const overlap = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const order = [...rows.keys()].toSorted((a, b) => a - b);
  const last = order.at(-1) ?? Number.POSITIVE_INFINITY;
  if (loose.length > 0) {
    if (!rows.has(last)) order.push(last);
    rows.set(last, [
      ...(rows.get(last) ?? []),
      // The start page without a row (the blank page a design is started on) keeps the front of
      // the row the pages written after it join, never pushed to its end.
      ...startFirst(loose).map((file) => ({
        file,
        n: isStartPage(file) ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      })),
    ]);
  }
  for (const at of order) {
    const members = rows
      .get(at)!
      .toSorted((a, b) => a.n - b.n)
      .map((member) => member.file);
    // A phone screen stands in its desktop screen's block, when both are in the row.
    const inRow = new Set(members);
    const companions = new Map<string, string[]>();
    for (const file of members) {
      const base = desktopOf(file, inRow);
      if (base !== null) companions.set(base, [...(companions.get(base) ?? []), file]);
    }
    const heads = members.filter((file) => desktopOf(file, inRow) === null);
    const blocks = new Map(heads.map((file) => [file, block(file, companions.get(file) ?? [])]));
    const sizesOf = () =>
      [...blocks].map(([file, each]) => ({ file, width: each.width, height: each.height }));
    let cursor = rowUnder(flowed);
    const wrap = wraps.get(at) ?? ROW_WRAP;
    // A screen's versions stand side by side under it, compared at a glance (3.15), as far right
    // as they stand clear of the blocks beside it, of the row's wrap and of what stands at a
    // place of its own: the widest such room, each block where it stands.
    const first = layInRow(sizesOf(), cursor, wrap);
    const boxOf = (file: string) => {
      const each = blocks.get(file)!;
      return { ...first.places.get(file)!, width: each.width, height: each.height };
    };
    for (const file of heads) {
      if ((sets.get(file) ?? []).length === 0) continue;
      const point = first.places.get(file)!;
      const beside = heads.filter(
        (other) => other !== file && first.places.get(other)!.y === point.y,
      );
      const rooms = [
        cursor.left + wrap - point.x,
        ...beside.flatMap((other) => {
          const x = first.places.get(other)!.x;
          return x > point.x ? [x - SCREEN_GAP - point.x] : [];
        }),
      ].toSorted((a, b) => b - a);
      for (const room of rooms) {
        const wide = block(file, companions.get(file) ?? [], room);
        if (wide.versions === null) break;
        const area = { ...wide.versions, x: point.x, y: point.y + wide.versions.y };
        if ([...beside.map(boxOf), ...apart].some((box) => overlap(box, area))) continue;
        blocks.set(file, wide);
        break;
      }
    }
    const sizes = sizesOf();
    let laid = layInRow(sizes, cursor, wrap);
    // Each step down passes at least one thing that stands at its own place.
    for (let left = apart.length; left > 0; left -= 1) {
      const inWay = apart.filter((box) =>
        sizes.some((size) => overlap(box, { ...laid.places.get(size.file)!, ...size })),
      );
      if (inWay.length === 0) break;
      cursor = {
        ...cursor,
        y: Math.max(...inWay.map((box) => box.y + box.height)) + SCREEN_GAP * 2,
      };
      laid = layInRow(sizes, cursor, wrap);
    }
    const before = standing.length;
    for (const [file, point] of laid.places) blocks.get(file)!.put(point.x, point.y);
    flowed.push(...standing.slice(before));
  }
  // The app's pages that stand in the flow and belong to no screen: a line of their own.
  const flowing = unpaired.filter((page) => !page.placed);
  if (flowing.length > 0) {
    const laid = layInRow(
      flowing.map((page) => ({ file: page.id, width: page.width, height: page.height })),
      rowUnder(standing),
    );
    for (const page of flowing) {
      const point = laid.places.get(page.id)!;
      const box = { ...point, width: page.width, height: page.height };
      live.set(page.id, box);
      stand(box);
    }
  }
  if (cards.length > 0) {
    const laid = layInRow(
      cards.map((file) => ({ file, ...shown(file) })),
      rowUnder(standing),
    );
    for (const file of cards) placed.set(file, { ...laid.places.get(file)!, ...sizeOfFile(file) });
  }
  return {
    // The order given, whatever had a place.
    screens: new Map(input.screens.map((screen) => [screen.file, placed.get(screen.file)!])),
    live,
  };
};

/**
 * The rows the screens that arrived with neither place nor row get: one row per turn, going on
 * in `open` (the last row this writer began, and when its last screen came) while screens come
 * less than `ARRIVAL_ROW_MS` apart, else a row of its own begun `now`. A screen that stood with
 * neither before them (`came` says which arrived now; one with no row stands in the last row,
 * `layDesign`) is given that place as a row of its own first, so nothing moves as they come.
 * Answers the rows to write (none when nothing arrived) and the row now open.
 */
export const rowArrivals = (input: {
  readonly files: ReadonlyArray<string>;
  readonly manifest: DesignManifest;
  readonly open: { readonly at: number; readonly n: number; readonly last: number } | null;
  readonly now: number;
  /** The screens this write brings; left out: every screen with neither place nor row. */
  readonly came?: ReadonlySet<string>;
  /** The order of those that came at once; left out: the start page first, then as given. */
  readonly order?: (arrived: ReadonlyArray<string>) => ReadonlyArray<string>;
}): {
  readonly rows: Readonly<Record<string, RowSpot>>;
  readonly open: { readonly at: number; readonly n: number; readonly last: number } | null;
} => {
  const versions = versionRows(input.files, input.manifest);
  const unrowed = input.files.filter(
    (file) =>
      !versions.has(file) &&
      input.manifest.places[file] === undefined &&
      input.manifest.rows[file] === undefined,
  );
  const spots = Object.values(input.manifest.rows);
  const lastAt = spots.length === 0 ? null : Math.max(...spots.map((spot) => spot.at));
  // Those that stood before in the last row keep it; with no row yet they come first in the new one.
  const stood =
    input.came === undefined || lastAt === null
      ? []
      : unrowed.filter((file) => !input.came!.has(file));
  const arrived = unrowed.filter((file) => !stood.includes(file));
  if (arrived.length === 0) return { rows: {}, open: input.open };
  const rows: Record<string, RowSpot> = {};
  const inLast = spots.filter((spot) => spot.at === lastAt).map((spot) => spot.n);
  let front = Math.min(0, ...inLast);
  let back = Math.max(-1, ...inLast);
  // As `layDesign` draws them: the start page at the row's front, the rest at its end.
  for (const file of stood.filter(isStartPage).toReversed())
    rows[file] = { at: lastAt!, n: --front };
  for (const file of stood.filter((file) => !isStartPage(file)))
    rows[file] = { at: lastAt!, n: ++back };
  const goesOn = input.open !== null && input.now - input.open.last < ARRIVAL_ROW_MS;
  const at = goesOn ? input.open!.at : input.now;
  let n = goesOn ? Math.max(input.open!.n, at === lastAt ? back : -1) : -1;
  const all = new Set(input.files);
  let opened = false;
  for (const file of withCompanions((input.order ?? startFirst)(arrived))) {
    // A phone or tablet page drawn after its screen stands beside it, in its screen's row.
    const desktop = desktopOf(file, all);
    const beside = desktop === null ? undefined : (input.manifest.rows[desktop] ?? rows[desktop]);
    if (beside !== undefined) {
      rows[file] = { at: beside.at, n: beside.n };
      continue;
    }
    rows[file] = { at, n: ++n };
    opened = true;
  }
  return { rows, open: opened ? { at, n, last: input.now } : input.open };
};

/** Each row of versions under its screen, clear of what stands above it (`placeScreens`). */
const placeVersionRows = (
  screens: ReadonlyArray<{ readonly file: string; readonly head: ScreenHead }>,
  placed: Map<string, Box>,
  rows: ReadonlySet<string>,
  heights: ReadonlyMap<string, number>,
) => {
  const files = screens.map((screen) => screen.file);
  const heads = new Map(screens.map((screen) => [screen.file, screen.head]));
  const shown = (file: string): Box | null => {
    const place = placed.get(file);
    return place ? { ...place, height: Math.max(heights.get(file) ?? 0, place.height) } : null;
  };
  // What a row must stay clear of: every screen that is no row, then each row placed.
  const standing: Box[] = files.flatMap((file) => (rows.has(file) ? [] : (shown(file) ?? [])));
  const done: Box[] = [];
  for (const set of versionSets(files)) {
    const base = shown(set.base);
    if (!base) continue;
    const row = withVersionCompanions(
      set.members.slice(1).filter((file) => rows.has(file)),
      files,
      rows,
    );
    if (row.length === 0) continue;
    const sizes = row.map((file) => sizeOf(heads.get(file)!, file));
    const span = {
      left: base.x,
      right: base.x + sizes.reduce((sum, size) => sum + size.width + SCREEN_GAP, -SCREEN_GAP),
    };
    const across = (box: Box) => box.x < span.right && box.x + box.width > span.left;
    // Under every screen in the row's span that starts no lower than the screen ends, and under
    // every row already placed there.
    const top = Math.max(
      base.y + base.height,
      ...standing
        .filter((box) => across(box) && box.y <= base.y + base.height)
        .map((box) => box.y + box.height),
      ...done.filter(across).map((box) => box.y + box.height),
    );
    let at = span.left;
    const y = top + SCREEN_GAP;
    row.forEach((file, index) => {
      const size = sizes[index]!;
      const box = { ...size, x: at, y };
      placed.set(file, box);
      done.push({ ...box, height: Math.max(heights.get(file) ?? 0, size.height) });
      at += size.width + SCREEN_GAP;
    });
  }
};

/**
 * The least height a screen without a height of its own shows: its device's (1440 → 900,
 * 768 → 1024, 390 → 844), else a landscape page's for a wide width and a phone's for a narrow
 * one. A half-drawn screen is then a page with room, and does not jump at each write. Whole in
 * itself: a page's frame runs it as its own, for what the page's `vh` is (`frame/runtime.ts`).
 */
export const deviceHeight = (width: number): number => {
  const devices: ReadonlyArray<readonly [width: number, height: number]> = [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [430, 932],
    [390, 844],
    [375, 812],
    [360, 640],
  ];
  const known = devices.find(([each]) => each === width);
  if (known) return known[1];
  if (width >= 1024) return Math.round(width * 0.625);
  if (width >= 600) return Math.round(width * (4 / 3));
  return Math.round(width * 2.16);
};

/** A component's card stands at least this tall: it hugs what it draws, never a page around it. */
const CARD_LEAST_HEIGHT = 200;

/**
 * The least height a file stands at on the canvas: its own height, else its device's for a
 * screen, and for a component's card the least that holds a few variants.
 */
export const leastHeight = (head: ScreenHead, file: string): number =>
  head.height ?? (designFileKind(file) === "part" ? CARD_LEAST_HEIGHT : deviceHeight(head.width));

/** Around a component on its card, each side (the card's `p-10`): the card is that much wider. */
export const COMPONENT_CARD_PAD = 40;

const sizeOf = (head: ScreenHead, file: string) => ({
  width: head.width + (designFileKind(file) === "part" ? COMPONENT_CARD_PAD * 2 : 0),
  height: leastHeight(head, file),
});

/**
 * A design's canvases once a second comes: those it names, else the one there always is, named
 * `Canvas 1` and holding every page that stands (`standing`). Each way a second canvas comes (a
 * person's new canvas, a file's own canvases brought in) asks here.
 */
export const canvasesNamed = (
  pages: ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }>,
  standing: ReadonlyArray<string>,
): ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }> =>
  pages.length > 0 ? pages : [{ name: "Canvas 1", screens: standing }];

/**
 * A canvas's name no canvas of the design has: `Canvas 2` beside the one there always is. A
 * canvas is the manifest's `page`; "page" is the one word for what stands on it.
 */
export const nextPageName = (pages: ReadonlyArray<{ readonly name: string }>): string => {
  for (let n = Math.max(2, pages.length + 1); ; n += 1) {
    const name = `Canvas ${String(n)}`;
    if (!pages.some((page) => page.name === name)) return name;
  }
};
