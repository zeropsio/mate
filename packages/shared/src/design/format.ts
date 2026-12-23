/** Which file of a design means what, and where its screens stand. */
import type { Box, DesignManifest, DesignNote, LiveScreen, Point, ScreenHead } from "./model.ts";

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
  slides: [],
  live: [],
  notes: [],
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
    x: at.x,
    y: at.y,
    width: isNumber(value.width) && value.width > 0 ? value.width : 1440,
    height: isNumber(value.height) && value.height > 0 ? value.height : UNMEASURED_SCREEN_HEIGHT,
  };
};

const readNote = (value: unknown): DesignNote | null => {
  if (!isObject(value) || !isText(value.id) || !isText(value.text)) return null;
  const at = readPoint(value) ?? { x: 0, y: 0 };
  const replies = Array.isArray(value.replies) ? value.replies : [];
  return {
    id: value.id,
    text: value.text,
    by: isText(value.by) ? value.by : "",
    at: isText(value.at) ? value.at : "",
    screen: isText(value.screen) ? value.screen : null,
    done: value.done === true,
    x: at.x,
    y: at.y,
    replies: replies.flatMap((reply) =>
      isObject(reply) && isText(reply.text)
        ? [
            {
              by: isText(reply.by) ? reply.by : "",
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
  return {
    name: isText(json.name) && json.name.trim() !== "" ? json.name : null,
    places,
    slides: Array.isArray(json.slides) ? json.slides.filter(isText) : [],
    live: Array.isArray(json.live) ? json.live.flatMap((value) => readLive(value) ?? []) : [],
    notes: Array.isArray(json.notes) ? json.notes.flatMap((value) => readNote(value) ?? []) : [],
  };
};

/** Keys the reader does not know are kept as they stand in `before`. */
export const writeManifest = (before: string | null, next: DesignManifest): string => {
  const kept = readJson(before) ?? {};
  const known: Json = {
    name: next.name ?? undefined,
    places: Object.keys(next.places).length > 0 ? next.places : undefined,
    slides: next.slides.length > 0 ? next.slides : undefined,
    live: next.live.length > 0 ? next.live : undefined,
    notes: next.notes.length > 0 ? next.notes : undefined,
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
 * Where every screen stands: its own place, else after the placed ones in one row, in the order
 * given. `held` keeps a place already shown to the person, so a new screen moves no other.
 */
export const placeScreens = (input: {
  readonly screens: ReadonlyArray<{ readonly file: string; readonly head: ScreenHead }>;
  readonly manifest: DesignManifest;
  readonly held: ReadonlyMap<string, Point>;
}): ReadonlyMap<string, Box> => {
  const placed = new Map<string, Box>();
  const unplaced: Array<{ file: string; head: ScreenHead }> = [];
  for (const screen of input.screens) {
    const at = input.manifest.places[screen.file] ?? input.held.get(screen.file);
    if (at) placed.set(screen.file, { ...at, ...sizeOf(screen.head) });
    else unplaced.push(screen);
  }
  let x = 0;
  let y = 0;
  if (placed.size > 0) {
    x = Math.max(...[...placed.values()].map((box) => box.x + box.width)) + SCREEN_GAP;
    y = Math.min(...[...placed.values()].map((box) => box.y));
  }
  for (const screen of unplaced) {
    const size = sizeOf(screen.head);
    placed.set(screen.file, { x, y, ...size });
    x += size.width + SCREEN_GAP;
  }
  // The order given, whatever had a place.
  return new Map(input.screens.map((screen) => [screen.file, placed.get(screen.file)!]));
};

const sizeOf = (head: ScreenHead) => ({
  width: head.width,
  height: head.height ?? UNMEASURED_SCREEN_HEIGHT,
});
