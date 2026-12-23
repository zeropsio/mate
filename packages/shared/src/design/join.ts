/**
 * Two people's changes to one file of a design put together, whatever kind of file it is: a page
 * element by element (`merge.ts`), `design.json` place by place, the theme variable by variable.
 * Where both changed one thing the second text stands and the thing is named; with the sides the
 * other way round the same call answers how the file would stand with the first one's.
 */
import { designFileKind, MANIFEST_FILE, readManifest, THEME_FILE } from "./format.ts";
import { mergePage } from "./merge.ts";
import type { DesignPage } from "./model.ts";
import { readTokens, setToken } from "./tokens.ts";

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A list of things that carry an `id` (notes, live pages) as an object by it, else null. */
const byId = (value: unknown): Json | null => {
  if (!Array.isArray(value)) return null;
  const items: Record<string, unknown> = {};
  for (const item of value) {
    if (!isObject(item) || typeof item.id !== "string") return null;
    items[item.id] = item;
  }
  return items;
};

/** One thing of a design both sides changed, each their own way: the second one stands. */
export interface DesignMet {
  /** The file it is in; for a screen's place, the screen. */
  readonly file: string;
  /** `all`: the whole file, the two too far apart to be read as one. */
  readonly of: "words" | "look" | "place" | "settings" | "note" | "variable" | "all";
  /** What it is called: an element's name, a variable's; empty where the file says it. */
  readonly label: string;
  /** The element's tag, for one of a page. */
  readonly tag?: string;
  /** The first side took it away and the second changed it, so it stands. */
  readonly removal?: true;
}
/** A design file put together of both sides, and what of it only one side could have. */
export interface Joined {
  readonly text: string;
  readonly met: ReadonlyArray<DesignMet>;
}

/** Where a thing stands is one value: never one side's x with the other's y. */
const pointOf = (value: Json): Json | null =>
  "x" in value && "y" in value ? { x: value.x, y: value.y } : null;

/**
 * A list people only add to (a note's replies, its drawn lines): what either added stands, a
 * conversation in the order it was said, and what either took away is gone. Never a choice.
 */
const mergeAdded = (
  base: ReadonlyArray<unknown>,
  ours: ReadonlyArray<unknown>,
  theirs: ReadonlyArray<unknown>,
): ReadonlyArray<unknown> => {
  const known = (one: unknown) => JSON.stringify(isObject(one) ? [one.at, one.by, one.text] : one);
  const [was, mine, saved] = [base, ours, theirs].map((list) => new Set(list.map(known)));
  const list = [
    ...theirs.filter((one) => mine!.has(known(one)) || !was!.has(known(one))),
    ...ours.filter((one) => !was!.has(known(one)) && !saved!.has(known(one))),
  ];
  const at = (one: unknown) => (isObject(one) && typeof one.at === "string" ? one.at : "");
  return list.toSorted((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
};

/** Where both changed one thing: its path, and the side that took it away while the other changed it. */
type Meeting = (path: ReadonlyArray<string>, removal?: true) => void;

/**
 * Three sides of one value: each key's own side, the saved one where both changed the same thing,
 * told by its path.
 */
const mergeValue = (
  base: unknown,
  ours: unknown,
  theirs: unknown,
  met: Meeting,
  path: ReadonlyArray<string> = [],
): unknown => {
  if (same(ours, theirs) || same(ours, base)) return theirs;
  if (same(theirs, base)) return ours;
  // An edit against a removal keeps the edit; a note's is told, since somebody wrote it.
  if (ours === undefined || theirs === undefined) {
    if (ours === undefined && base !== undefined && path.length === 2 && path[0] === "notes")
      met(path, true);
    return ours ?? theirs;
  }
  if (path.length === 3 && path[0] === "notes" && Array.isArray(ours) && Array.isArray(theirs))
    return mergeAdded(Array.isArray(base) ? base : [], ours, theirs);
  // A screen's row is one value too. Two servers each gave a new screen one: nobody put it there.
  if (path.length === 2 && path[0] === "rows") {
    if (base !== undefined) met(path);
    return theirs;
  }
  if (path.length === 1 && path[0] === "pages") return mergePages(base, ours, theirs, met);
  const byKey = (before: Json, mine: Json, saved: Json, skip: ReadonlyArray<string>) => {
    const merged: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(saved), ...Object.keys(mine)])) {
      if (skip.includes(key)) continue;
      const value = mergeValue(before[key], mine[key], saved[key], met, [...path, key]);
      if (value !== undefined) merged[key] = value;
    }
    return merged;
  };
  if (isObject(ours) && isObject(theirs)) {
    const before = isObject(base) ? base : {};
    const [was, mine, saved] = [pointOf(before), pointOf(ours), pointOf(theirs)];
    if (mine === null || saved === null) return byKey(before, ours, theirs, []);
    const moved = !same(mine, saved) && !same(mine, was) && !same(saved, was);
    if (moved) met([...path, "at"]);
    const point = same(saved, was) ? mine : saved;
    return { ...theirs, ...byKey(before, ours, theirs, ["x", "y"]), ...point };
  }
  const [mine, saved] = [byId(ours), byId(theirs)];
  if (mine !== null && saved !== null)
    return Object.values(byKey(byId(base) ?? {}, mine, saved, []));
  met(path);
  return theirs;
};

/**
 * Pages both sides changed, by the page each screen is on: two people sorting different screens
 * keep both, and a page one of them made stays. The first page holds every screen no page names, so
 * a screen on it was put nowhere. Two pages of one name are one: a page is known by its name.
 */
const mergePages = (
  base: unknown,
  ours: unknown,
  theirs: unknown,
  met: Meeting,
): ReadonlyArray<DesignPage> => {
  const read = (pages: unknown) => readManifest(JSON.stringify({ pages })).pages;
  const [was, mine, saved] = [read(base), read(ours), read(theirs)];
  const pageOf = (pages: ReadonlyArray<DesignPage>, screen: string) =>
    pages.slice(1).find((page) => page.screens.includes(screen))?.name;
  const screens = [...new Set([...saved, ...mine].flatMap((page) => page.screens))];
  const on = new Map(
    screens.map((screen) => [
      screen,
      mergeValue(pageOf(was, screen), pageOf(mine, screen), pageOf(saved, screen), () =>
        met(["pages", screen]),
      ),
    ]),
  );
  const holding = new Set(on.values());
  const has = (pages: ReadonlyArray<DesignPage>, name: string) =>
    pages.some((page) => page.name === name);
  // Made by one side it stays, taken away by one it goes, unless a screen was put on it meanwhile.
  const names = [
    ...new Set([...saved, ...mine.slice(saved.length > 0 ? 1 : 0)].map((page) => page.name)),
  ].filter((name) => holding.has(name) || (has(mine, name) && has(saved, name)) || !has(was, name));
  return names.map((name) => ({
    name,
    screens: screens.filter((screen) => (on.get(screen) ?? names[0]) === name),
  }));
};

/**
 * The file with each note's drawn lines in it, in place of beside it, so a note is taken or left
 * whole; a file without notes has none, and a last one deleted is one deleted.
 */
const linesInNotes = (json: Json): Json => {
  const { drawings, ...rest } = json;
  const notes = json.notes === undefined ? [] : json.notes;
  if (byId(notes) === null) return json;
  const lines = isObject(drawings) ? drawings : {};
  return {
    ...rest,
    notes: (notes as ReadonlyArray<Json>).map((note) => {
      const drawn = lines[note.id as string];
      return drawn === undefined ? note : { ...note, lines: drawn };
    }),
  };
};
/** And as the file holds them, with the notes that stay. */
const linesBesideNotes = (json: Json, stays: (note: string) => boolean): Json => {
  if (byId(json.notes) === null) return json;
  const { notes, ...rest } = json;
  const drawings: Record<string, unknown> = {};
  const plain = (notes as ReadonlyArray<Json>).flatMap((note) => {
    const { lines, ...said } = note;
    if (!stays(note.id as string)) return [];
    if (lines !== undefined) drawings[note.id as string] = lines;
    return [said];
  });
  return {
    ...rest,
    ...(plain.length === 0 ? {} : { notes: plain }),
    ...(Object.keys(drawings).length === 0 ? {} : { drawings }),
  };
};

/**
 * `design.json` both sides wrote: every place, page, note and live page by itself, so two people moving
 * two screens both keep their move. `removals: "stand"`: a note the second side took away is gone,
 * whatever the first did to it. Null where a side is not a manifest that reads.
 */
export const mergeManifest = (
  base: string | null,
  ours: string,
  theirs: string,
  removals: "yield" | "stand" = "yield",
): Joined | null => {
  const read = (text: string | null): unknown => {
    if (text === null) return {};
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  const [ourSide, theirSide, before] = [read(ours), read(theirs), read(base)];
  if (!isObject(ourSide) || !isObject(theirSide)) return null;
  const [mine, saved] = [linesInNotes(ourSide), linesInNotes(theirSide)];
  const was = isObject(before) ? linesInNotes(before) : before;
  const met: Array<DesignMet> = [];
  const notesOf = (side: unknown) => (isObject(side) ? byId(side.notes) : null) ?? {};
  const [had, has] = [notesOf(was), notesOf(saved)];
  const stays = (note: string) => removals === "yield" || !(note in had) || note in has;
  /** What a note says, as it stands or last stood. */
  const said = (id: string) => {
    const note = [has[id], notesOf(mine)[id], had[id]].find(isObject);
    return typeof note?.text === "string" ? note.text : "";
  };
  const joined = mergeValue(was, mine, saved, ([part, name, field], removal) => {
    if ((part === "places" || part === "rows" || part === "pages") && name !== undefined)
      met.push({ file: name, of: "place", label: "" });
    else if (part === "notes" && name !== undefined && (field !== undefined || removal))
      met.push({
        file: MANIFEST_FILE,
        of: "note",
        label: said(name),
        ...(removal ? { removal } : {}),
      });
    else met.push({ file: MANIFEST_FILE, of: "settings", label: "" });
  });
  const merged = isObject(joined) ? linesBesideNotes(joined, stays) : joined;
  // Dragged on one side and given another row on the other: where a person put it stands.
  if (isObject(merged) && isObject(merged.places) && isObject(merged.rows))
    for (const file of Object.keys(merged.places))
      delete (merged.rows as Record<string, unknown>)[file];
  return { text: `${JSON.stringify(merged, null, 2)}\n`, met };
};

/** A theme file's variables, each by its name in its theme; the base's stand under no theme. */
const variablesOf = (css: string) => {
  const found = new Map<string, { name: string; theme: string | null; value: string }>();
  for (const { name, value, themes } of readTokens(css).tokens) {
    if (value !== "") found.set(name, { name, theme: null, value });
    for (const [theme, themed] of Object.entries(themes))
      found.set(`${theme} ${name}`, { name, theme, value: themed });
  }
  return found;
};

/**
 * `theme.css` both sides wrote: every variable by its name, so two people adding two colours at the
 * same place both keep theirs. `joined` is the text both wrote put together, either's where the same
 * lines met; what it lost of a side's variables is put back.
 */
export const mergeTheme = (base: string, ours: string, theirs: string, joined: string): Joined => {
  const [before, mine, saved] = [base, ours, theirs].map(variablesOf);
  const met: Array<DesignMet> = [];
  let text = joined;
  for (const key of new Set([...mine!.keys(), ...saved!.keys(), ...before!.keys()])) {
    const at = (side: ReturnType<typeof variablesOf>) => side.get(key)?.value;
    const known = (mine!.get(key) ?? saved!.get(key) ?? before!.get(key))!;
    const wanted = mergeValue(at(before!), at(mine!), at(saved!), () => {
      met.push({ file: THEME_FILE, of: "variable", label: known.name });
    }) as string | undefined;
    if (variablesOf(text).get(key)?.value === wanted) continue;
    text = setToken(text, { name: known.name, theme: known.theme, value: wanted ?? null });
  }
  return { text, met };
};

/**
 * Any text file of a design both sides wrote since `base`; null where they are too far apart to be
 * one, and for a kind of file nothing here reads. `removals` as `mergePage` takes it.
 */
export const joinFile = (
  file: string,
  base: string,
  ours: string,
  theirs: string,
  removals?: Parameters<typeof mergePage>[3],
): Joined | null => {
  if (ours === base) return { text: theirs, met: [] };
  if (theirs === base) return { text: ours, met: [] };
  switch (designFileKind(file)) {
    case "manifest":
      return mergeManifest(base, ours, theirs, removals);
    case "theme":
      return mergeTheme(base, ours, theirs, ours);
    case "screen":
    case "part": {
      const page = mergePage(base, ours, theirs, removals);
      return page && { text: page.text, met: page.clashes.map((one) => ({ file, ...one })) };
    }
    default:
      return null;
  }
};
