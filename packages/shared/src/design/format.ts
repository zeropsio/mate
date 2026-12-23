/** Which file of a design means what, and where its screens stand. */
import type {
  Box,
  DesignLink,
  DesignManifest,
  DesignNote,
  LiveScreen,
  Point,
  RowSpot,
  ScreenHead,
} from "./model.ts";

export const MANIFEST_FILE = "design.json";
export const THEME_FILE = "theme.css";
export const PARTS_FOLDER = "parts/";
export const ASSETS_FOLDER = "assets/";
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
  slides: [],
  live: [],
  notes: [],
  appTheme: null,
  library: null,
  isLibrary: false,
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
  if (!isObject(value) || !isText(value.id) || !isText(value.service) || !isText(value.path))
    return null;
  const at = readPoint(value) ?? { x: 0, y: 0 };
  return {
    id: value.id,
    service: value.service,
    path: value.path,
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
    x: at.x,
    y: at.y,
    replies: replies.flatMap((reply) =>
      isObject(reply) && isText(reply.text)
        ? [
            {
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
        rows[file] = { at: value.at, n: value.n };
      }
    }
  }
  return {
    name: isText(json.name) && json.name.trim() !== "" ? json.name : null,
    places,
    rows,
    slides: Array.isArray(json.slides) ? json.slides.filter(isText) : [],
    live: Array.isArray(json.live) ? json.live.flatMap((value) => readLive(value) ?? []) : [],
    notes: Array.isArray(json.notes) ? json.notes.flatMap((value) => readNote(value) ?? []) : [],
    appTheme: isText(json.appTheme) && json.appTheme.trim() !== "" ? json.appTheme : null,
    library: isText(json.library) && isFolderName(json.library.trim()) ? json.library.trim() : null,
    isLibrary: json.isLibrary === true,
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

/** Keys the reader does not know are kept as they stand in `before`. */
export const writeManifest = (before: string | null, next: DesignManifest): string => {
  const kept = readJson(before) ?? {};
  const known: Json = {
    name: next.name ?? undefined,
    places: Object.keys(next.places).length > 0 ? next.places : undefined,
    rows: Object.keys(next.rows).length > 0 ? next.rows : undefined,
    slides: next.slides.length > 0 ? next.slides : undefined,
    live:
      next.live.length > 0
        ? next.live.map(({ screen, ...page }) => (screen === null ? page : { ...page, screen }))
        : undefined,
    notes: next.notes.length > 0 ? next.notes : undefined,
    appTheme: next.appTheme ?? undefined,
    library: next.library ?? undefined,
    isLibrary: next.isLibrary ? true : undefined,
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
): ReadonlySet<string> =>
  new Set(
    versionSets(screens).flatMap((set) =>
      set.members.slice(1).filter((file) => manifest.places[file] === undefined),
    ),
  );

/** A row of screens wraps once it would pass about four desktop widths. */
export const ROW_WRAP = 6400;

/**
 * How long after a row's last arrival a new screen still joins it: a turn writes its screens
 * minutes apart at most. Neither the server nor the canvas sees turns where they place screens;
 * this pause stands for one ending.
 */
export const ARRIVAL_ROW_MS = 5 * 60 * 1000;

/** The phone or tablet screen of a desktop one, by name: `home-phone.html` of `home.html`. */
export const desktopOf = (file: string, files: ReadonlySet<string>): string | null => {
  const named = /^(.+)-(?:phone|mobile|tablet)\.(html?)$/iu.exec(file);
  if (!named) return null;
  const base = `${named[1]}.${named[2]}`;
  return files.has(base) ? base : null;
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
): { readonly places: ReadonlyMap<string, Point>; readonly cursor: RowCursor } => {
  const places = new Map<string, Point>();
  let { x, y, height } = cursor;
  for (const size of sizes) {
    if (x > cursor.left && x + size.width - cursor.left > ROW_WRAP) {
      y += height + SCREEN_GAP;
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
 * Where every screen stands, the canvas's one derivation: a screen a person put somewhere stands
 * at its place; the others stand in rows (`design.json`'s `rows`), each row under the lowest thing
 * above it as the screens show (`heights`, measured; else the sizes their files name), left edges
 * aligned, in their order, each phone screen after its desktop one, wrapping after about four
 * desktop widths; a version design.json gives no place in one row under its screen. A screen with
 * neither place nor row yet (its row not written) goes on in the last row. `held` keeps a place
 * already shown, so a design.json written without it moves nothing.
 */
export const placeScreens = (input: {
  readonly screens: ReadonlyArray<{ readonly file: string; readonly head: ScreenHead }>;
  readonly manifest: DesignManifest;
  readonly held: ReadonlyMap<string, Point>;
  readonly heights?: ReadonlyMap<string, number>;
}): ReadonlyMap<string, Box> => {
  const files = input.screens.map((screen) => screen.file);
  const heads = new Map(input.screens.map((screen) => [screen.file, screen.head]));
  const heights = input.heights ?? new Map<string, number>();
  const versions = versionRows(files, input.manifest);
  const placed = new Map<string, Box>();
  const rows = new Map<number, Array<{ file: string; n: number }>>();
  const loose: string[] = [];
  for (const screen of input.screens) {
    if (versions.has(screen.file)) continue;
    const at = input.manifest.places[screen.file] ?? input.held.get(screen.file);
    const spot = input.manifest.rows[screen.file];
    if (at) placed.set(screen.file, { ...at, ...sizeOf(screen.head) });
    else if (spot)
      rows.set(spot.at, [...(rows.get(spot.at) ?? []), { file: screen.file, n: spot.n }]);
    else loose.push(screen.file);
  }
  const order = [...rows.keys()].toSorted((a, b) => a - b);
  const last = order.at(-1) ?? Number.POSITIVE_INFINITY;
  if (loose.length > 0) {
    if (!rows.has(last)) order.push(last);
    rows.set(last, [
      ...(rows.get(last) ?? []),
      ...loose.map((file) => ({ file, n: Number.POSITIVE_INFINITY })),
    ]);
  }
  const shownHeight = (file: string, box: Box) => Math.max(heights.get(file) ?? 0, box.height);
  if (versions.size > 0) placeVersionRows(input.screens, placed, versions, heights);
  for (const at of order) {
    const members = rows
      .get(at)!
      .toSorted((a, b) => a.n - b.n)
      .map((member) => member.file);
    const standing = [...placed].map(([file, box]) => ({ ...box, height: shownHeight(file, box) }));
    const laid = layInRow(
      withCompanions(members).map((file) => {
        const size = sizeOf(heads.get(file)!);
        return { file, width: size.width, height: Math.max(heights.get(file) ?? 0, size.height) };
      }),
      rowUnder(standing),
    );
    for (const [file, point] of laid.places) {
      placed.set(file, { ...point, ...sizeOf(heads.get(file)!) });
    }
    // The row's versions stand under it before the next row goes under them.
    if (versions.size > 0) placeVersionRows(input.screens, placed, versions, heights);
  }
  // The order given, whatever had a place.
  return new Map(input.screens.map((screen) => [screen.file, placed.get(screen.file)!]));
};

/**
 * The rows the screens that arrived with neither place nor row get: one row per turn, going on
 * in `open` (the last row this writer began, and when its last screen came) while screens come
 * less than `ARRIVAL_ROW_MS` apart, else a row of its own begun `now`. Answers the rows to write
 * (none when nothing arrived) and the row now open.
 */
export const rowArrivals = (input: {
  readonly files: ReadonlyArray<string>;
  readonly manifest: DesignManifest;
  readonly open: { readonly at: number; readonly n: number; readonly last: number } | null;
  readonly now: number;
}): {
  readonly rows: Readonly<Record<string, RowSpot>>;
  readonly open: { readonly at: number; readonly n: number; readonly last: number } | null;
} => {
  const versions = versionRows(input.files, input.manifest);
  const arrived = input.files.filter(
    (file) =>
      !versions.has(file) &&
      input.manifest.places[file] === undefined &&
      input.manifest.rows[file] === undefined,
  );
  if (arrived.length === 0) return { rows: {}, open: input.open };
  const goesOn = input.open !== null && input.now - input.open.last < ARRIVAL_ROW_MS;
  const at = goesOn ? input.open!.at : input.now;
  let n = goesOn ? input.open!.n : -1;
  const rows: Record<string, RowSpot> = {};
  for (const file of withCompanions(arrived)) rows[file] = { at, n: ++n };
  return { rows, open: { at, n, last: input.now } };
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
    const row = set.members.slice(1).filter((file) => rows.has(file));
    if (row.length === 0) continue;
    const sizes = row.map((file) => sizeOf(heads.get(file)!));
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

/** The height of the device a width stands for, as its screen's least height. */
const DEVICE_HEIGHTS: ReadonlyArray<readonly [width: number, height: number]> = [
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [430, 932],
  [390, 844],
  [375, 812],
  [360, 640],
];

/**
 * The least height a screen without a height of its own shows: its device's (1440 → 900,
 * 768 → 1024, 390 → 844), else a landscape page's for a wide width and a phone's for a narrow
 * one. A half-drawn screen is then a page with room, and does not jump at each write.
 */
export const deviceHeight = (width: number): number => {
  const known = DEVICE_HEIGHTS.find(([each]) => each === width);
  if (known) return known[1];
  if (width >= 1024) return Math.round(width * 0.625);
  if (width >= 600) return Math.round(width * (4 / 3));
  return Math.round(width * 2.16);
};

const sizeOf = (head: ScreenHead) => ({
  width: head.width,
  height: head.height ?? deviceHeight(head.width),
});
