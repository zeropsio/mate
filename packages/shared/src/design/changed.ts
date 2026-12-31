/**
 * What was changed between two states of a design, in the few words a row of its history has room
 * for: the sentence written, the part added, whose look, two colours. Read from the files
 * themselves, so it says what stands different and never what was tried in between.
 */
import { countWords, listWords, oneOrMany } from "../listWords.ts";
import {
  desktopOf,
  designFileKind,
  photoOfFile,
  ownVersionName,
  readManifest,
  versionOfFile,
} from "./format.ts";
import type { DesignManifest, DesignNote, ScreenTree } from "./model.ts";
import { fileWords } from "./naming.ts";
import { pictureName } from "./pictures.ts";
import { readTokens } from "./tokens.ts";
import { followNodes, pagesOfTexts, readScreen } from "./tree.ts";

/** A file by its words: a picture's as pictures are shown, any other's as a page's. */
const thingWords = (file: string): string =>
  designFileKind(file) === "asset" ? pictureName(file) : fileWords(file);

/** Things named one by one; more are only said to be more: the row's title is one line. */
const SAID = 2;

/** Most of a page drawn anew: fewer of its elements than this share stand where they stood. */
const REDRAWN = 0.5;

/** Small counts as words, where a count leads its row ("Three versions added"). */
const COUNTS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const counted = (count: number, noun: string) =>
  `${COUNTS[count] ?? String(count)} ${noun}${count === 1 ? "" : "s"}`;

const short = (words: string) => {
  const line = words.replace(/\s+/gu, " ").trim();
  return line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line;
};

interface Changed {
  readonly texts: string[];
  readonly added: string[];
  readonly deleted: string[];
  /** Whose look changed, and what of it (`lookOf`): null for more than one thing. */
  readonly looks: Array<{ readonly label: string; readonly what: Look | null }>;
  moved: boolean;
}

/** What of an element's look a change set, as its row says it. */
type Look =
  | "moved"
  | "resized"
  | "fill"
  | "radius"
  | "stroke"
  | "type"
  | "colour"
  | "shadow"
  | "opacity"
  | "layout"
  | "hidden"
  | "shown"
  | "picture"
  | "press";

/** A Tailwind class's utility, its variants (`md:`, `hover:`) and `!` left off. */
const utilityOf = (token: string) => {
  let depth = 0;
  let from = 0;
  for (let at = 0; at < token.length; at++) {
    const char = token[at];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) from = at + 1;
  }
  return token.slice(from).replace(/^!|!$/gu, "").replace(/^-/u, "");
};

const TEXT_TYPE =
  /^text-(xs|sm|base|lg|\d?xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|\[\d[^\]]*\])$/u;

/** What a class sets, as a row names it; null for what has no word of its own. */
const lookOfClass = (token: string): Look | null => {
  const utility = utilityOf(token);
  if (/^(left|top|right|bottom|inset|translate|m[trblxyse]?)-/u.test(utility)) return "moved";
  if (/^(w|h|size|min-w|max-w|min-h|max-h|aspect)-/u.test(utility)) return "resized";
  if (/^(bg|from|via|to|fill)-/u.test(utility) || utility === "bg") return "fill";
  if (/^rounded(-|$)/u.test(utility)) return "radius";
  if (/^(border|outline|ring|stroke|divide)(-|$)/u.test(utility)) return "stroke";
  if (/^(shadow|drop-shadow|blur|backdrop)(-|$)/u.test(utility)) return "shadow";
  if (utility.startsWith("opacity-")) return "opacity";
  if (TEXT_TYPE.test(utility)) return "type";
  if (utility.startsWith("text-")) return "colour";
  if (
    /^(font|leading|tracking|decoration|indent)-/u.test(utility) ||
    /^(italic|not-italic|underline|overline|line-through|no-underline|uppercase|lowercase|capitalize|normal-case|truncate)$/u.test(
      utility,
    )
  )
    return "type";
  if (
    /^(flex|grid|inline|block|hidden|gap|p[trblxyse]?|items|justify|self|place|content|order|col|row|basis|grow|shrink|absolute|relative|fixed|static|sticky|overflow)(-|$)/u.test(
      utility,
    )
  )
    return "layout";
  return null;
};

/** What a CSS property of an element's own `style` sets, as a row names it. */
const lookOfProperty = (property: string): Look | null => {
  if (/^(left|top|right|bottom|inset|translate|margin)/u.test(property)) return "moved";
  if (/^(width|height|min-|max-|aspect)/u.test(property)) return "resized";
  if (/^(background|fill)/u.test(property)) return "fill";
  if (property.endsWith("radius")) return "radius";
  if (/^(border|outline|stroke)/u.test(property)) return "stroke";
  if (/^(box-shadow|filter|backdrop)/u.test(property)) return "shadow";
  if (property === "opacity") return "opacity";
  if (property === "color") return "colour";
  if (/^(font|line-height|letter-spacing|text-)/u.test(property)) return "type";
  return null;
};

/** What of a look differs between two sets of attributes; null for more than one kind, or none known. */
function lookOf(was: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): Look | null {
  const kinds = new Set<Look | null>();
  for (const name of new Set([...was.keys(), ...now.keys()])) {
    const [one, two] = [was.get(name), now.get(name)];
    if (one === two) continue;
    if (name === "class") {
      const before = new Set((one ?? "").split(/\s+/u).filter(Boolean));
      const after = new Set((two ?? "").split(/\s+/u).filter(Boolean));
      for (const token of before) if (!after.has(token)) kinds.add(lookOfClass(token));
      for (const token of after) if (!before.has(token)) kinds.add(lookOfClass(token));
    } else if (name === "style") {
      for (const part of `${one ?? ""};${two ?? ""}`.split(";")) {
        const property = part.split(":")[0]?.trim();
        if (property) kinds.add(lookOfProperty(property));
      }
    } else if (name === "hidden") kinds.add(two === undefined ? "shown" : "hidden");
    else if (name === "src" || name === "srcset") kinds.add("picture");
    else if (
      name === "href" ||
      /^data-(?:press|go|open|close|motion|if|else|place|keep)/u.test(name)
    )
      kinds.add("press");
    else kinds.add(null);
  }
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/** A look's row: "moved Hero", "fill of 3 layers", "Content restyled". */
const lookWords = (what: Look | null, whose: string) => {
  switch (what) {
    case "moved":
    case "resized":
    case "hidden":
    case "shown":
      return `${what} ${whose}`;
    case "press":
      return `on press of ${whose}`;
    case null:
      return `${whose} restyled`;
    default:
      return `${what} of ${whose}`;
  }
};

/**
 * What differs between two states of one page, by element; false, saying nothing of them, where
 * most of the page was drawn anew.
 */
function comparePages(was: ScreenTree, now: ScreenTree, changed: Changed): boolean {
  const followed = followNodes(was, now, [...was.nodes.keys()]);
  const elements = Math.max(was.nodes.size, now.nodes.size) - 1;
  if (elements >= 4 && followed.size - 1 < elements * REDRAWN) return false;
  const from = new Map([...followed].map(([before, after]) => [after, before]));
  for (const node of now.nodes.values()) {
    if (node.id === now.body) continue;
    const before = was.nodes.get(from.get(node.id) ?? "");
    if (before === undefined) {
      if (from.has(node.parent!)) changed.added.push(node.label);
      continue;
    }
    if (node.typable && node.label !== before.label) changed.texts.push(node.text ?? node.label);
    const looks = [...new Set([...node.attributes.keys(), ...before.attributes.keys()])];
    if (looks.some((name) => node.attributes.get(name) !== before.attributes.get(name)))
      changed.looks.push({ label: node.label, what: lookOf(before.attributes, node.attributes) });
  }
  for (const node of was.nodes.values()) {
    if (!followed.has(node.id) && followed.has(node.parent ?? "")) changed.deleted.push(node.label);
    const stands = node.children.flatMap((child) => followed.get(child) ?? []);
    const order = now.nodes
      .get(followed.get(node.id) ?? "")
      ?.children.filter((child) => stands.includes(child));
    if (order !== undefined && order.join() !== stands.filter((one) => order.includes(one)).join())
      changed.moved = true;
  }
  return true;
}

/** A screen's text with its title left out: a kept version takes its screen's title. */
const untitled = (text: string) => text.replace(/<title>[\s\S]*?<\/title>/iu, "");

/** The variables that differ, by what they are. */
function variableWords(was: string, now: string): ReadonlyArray<string> {
  const read = (css: string) =>
    new Map(readTokens(css).tokens.map((token) => [token.name, token] as const));
  const [before, after] = [read(was), read(now)];
  const changed = [...new Set([...before.keys(), ...after.keys()])].flatMap((name) => {
    const [one, two] = [before.get(name), after.get(name)];
    const same =
      one?.value === two?.value && JSON.stringify(one?.themes) === JSON.stringify(two?.themes);
    return same ? [] : [(two ?? one)!.kind];
  });
  const count = (kinds: ReadonlyArray<string>) =>
    changed.filter((kind) => kinds.includes(kind)).length;
  const [colours, fonts] = [count(["color"]), count(["font"])];
  const others = changed.length - colours - fonts;
  return [
    ...(colours > 0 ? [countWords(colours, "colour")] : []),
    ...(fonts > 0 ? [countWords(fonts, "font")] : []),
    ...(others > 0 ? [countWords(others, "variable")] : []),
  ];
}

/** Whether two parts of a design's list say the same. */
const same = (one: unknown, two: unknown): boolean => JSON.stringify(one) === JSON.stringify(two);

/** What differs in the notes: the one written or answered by its words, else how many. */
function noteWords(was: ReadonlyArray<DesignNote>, now: ReadonlyArray<DesignNote>) {
  if (same(was, now)) return [];
  const before = new Map(was.map((note) => [note.id, note]));
  const written = now.filter(({ id }) => !before.has(id));
  const answers = now.flatMap(({ id, replies }) => {
    const held = before.get(id)?.replies ?? replies;
    return replies.filter((reply) => !held.some((one) => same(one, reply)));
  });
  const deleted = was.filter(({ id }) => !now.some((note) => note.id === id)).length;
  const told = (texts: ReadonlyArray<string>, noun: string) =>
    texts.length === 0
      ? []
      : texts.length === 1
        ? [texts[0]!.trim() === "" ? noun : `${noun} “${short(texts[0]!)}”`]
        : [countWords(texts.length, noun)];
  const words = [
    ...told(
      written.map(({ text }) => text),
      "note",
    ),
    ...told(
      answers.map(({ text }) => text),
      "answer",
    ),
    ...(deleted === 0
      ? []
      : [oneOrMany(deleted, "note deleted", `${String(deleted)} notes deleted`)]),
  ];
  return words.length === 0 ? ["notes"] : words;
}

/** The screens in both lists that stand elsewhere in the later one. */
const movedIn = (was: DesignManifest, now: DesignManifest): ReadonlyArray<string> =>
  [
    ...new Set([
      ...Object.keys(was.places),
      ...Object.keys(was.rows),
      ...Object.keys(now.places),
      ...Object.keys(now.rows),
    ]),
  ].filter(
    (file) =>
      (file in now.places || file in now.rows) &&
      !(same(was.places[file], now.places[file]) && same(was.rows[file], now.rows[file])),
  );

/**
 * Of `files`, by their texts before and after; null where nothing a person would name differs.
 * `names`: what its screens were called then, by file.
 */
export function changeWords(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  files: ReadonlyArray<string>,
  names: Readonly<Record<string, string>> = {},
): string | null {
  const changed: Changed = { texts: [], added: [], deleted: [], looks: [], moved: false };
  const title = (file: string, text: string) =>
    names[file] ?? (readScreen(text).head.title || fileWords(file));
  const theme: string[] = [];
  let pictures = 0;
  /** Photos the photo editor wrote, by name: each is one act, whatever files it took. */
  const photos = new Set<string>();
  const list: string[] = [];
  let moves: ReadonlyArray<string> = [];
  let places = false;
  /** Components that are new in this change. */
  const made: string[] = [];
  /** Pages, apart from their elements: new, deleted, drawn anew; versions new and kept. */
  const pages = { added: [] as string[], deleted: [] as string[], redrawn: 0, versions: 0 };
  const all = new Set([...before.keys(), ...after.keys()]);
  // What each page says of itself, as it stands now, else as it stood.
  const drawn = pagesOfTexts(
    [...all].map((file) => ({ file, text: after.get(file) ?? before.get(file) ?? "" })),
  );
  /** A version of a screen there is, or its phone or tablet page: it goes with its screen. */
  const versionOf = (file: string) => {
    const version = versionOfFile(desktopOf(file, drawn) ?? file);
    return version !== null && all.has(version.base) ? version : null;
  };
  // Keeping a version: the screen takes its text, under its own title, and the versions go.
  const kept = files.flatMap((file) => {
    const version = versionOf(file);
    const was = before.get(file);
    if (!version || was === undefined || after.has(file) || desktopOf(file, drawn) !== null)
      return [];
    const base = after.get(version.base);
    const becomes = [...after]
      .filter(([other]) => !before.has(other) || other === version.base)
      .some(([, text]) => untitled(text) === untitled(was));
    if (!becomes || base === undefined) return [];
    return [ownVersionName(title(file, was), title(version.base, base))];
  });
  for (const file of files) {
    const [was, now] = [before.get(file), after.get(file)];
    const kind = designFileKind(file);
    if (kind === "screen" && versionOf(file) !== null) {
      // Its own words are its screen's: what came and went of it is the versions'.
      if (kept.length === 0 && was === undefined && desktopOf(file, drawn) === null)
        pages.versions++;
      continue;
    }
    // A keep is said by what was kept: the screen it became and the pages it brought are its own.
    if (kind === "screen" && kept.length > 0) continue;
    if (kind === "asset") {
      const photo = photoOfFile(file);
      if (photo === null) pictures++;
      else photos.add(photo);
    } else if (kind === "theme") theme.push(...variableWords(was ?? "", now ?? ""));
    else if (kind === "manifest") {
      const [one, two] = [readManifest(was ?? null), readManifest(now ?? null)];
      if (one.name !== null && two.name !== null && one.name !== two.name)
        list.push(`renamed “${short(two.name)}”`);
      list.push(...noteWords(one.notes, two.notes));
      moves = movedIn(one, two);
      places = true;
    } else if (kind !== "screen" && kind !== "part") continue;
    else if (was !== undefined && now !== undefined) {
      const [one, two] = [readScreen(was), readScreen(now)];
      // A page renamed says its new name, which stays true as the list is walked past it.
      if (one.head.title !== two.head.title && two.head.title !== "")
        list.push(`renamed to “${short(two.head.title)}”`);
      if (!comparePages(one, two, changed)) pages.redrawn++;
    } else if (now !== undefined && kind === "part") made.push(title(file, now));
    else if (now !== undefined) pages.added.push(title(file, now));
    else if (was !== undefined) pages.deleted.push(title(file, was));
  }
  // A component made from what was selected takes its place: that is said, not what came and went.
  const { texts, moved } = changed;
  // A page's picture pointed at a photo's new state is that photo's edit, said once.
  const looks =
    photos.size > 0 ? changed.looks.filter(({ what }) => what !== "picture") : changed.looks;
  const [added, deleted] = made.length > 0 ? [[], []] : [changed.added, changed.deleted];
  if (made.length === 1) list.unshift(`component “${short(made[0]!)}” made`);
  else if (made.length > 1) list.unshift(`${String(made.length)} components made`);
  const words = [
    ...(kept.length > 0 ? [`kept ${listWords(kept.map(short))}`] : []),
    ...(pages.versions > 0 ? [`${counted(pages.versions, "version")} added`] : []),
    ...(pages.redrawn === 1 ? ["redrawn"] : []),
    ...(pages.redrawn > 1 ? [`${counted(pages.redrawn, "page")} redrawn`] : []),
    ...(pages.added.length === 1 ? [`${short(pages.added[0]!)} added`] : []),
    ...(pages.added.length > 1 ? [`${counted(pages.added.length, "page")} added`] : []),
    ...(pages.deleted.length === 1 ? [`${short(pages.deleted[0]!)} deleted`] : []),
    ...(pages.deleted.length > 1 ? [`${counted(pages.deleted.length, "page")} deleted`] : []),
    ...(texts.length === 1 ? [`“${short(texts[0]!)}”`] : []),
    ...(texts.length > 1 ? [countWords(texts.length, "text")] : []),
    ...(added.length === 1 ? [`${short(added[0]!)} added`] : []),
    ...(added.length > 1 ? [`${String(added.length)} layers added`] : []),
    ...(deleted.length === 1 ? [`${short(deleted[0]!)} deleted`] : []),
    ...(deleted.length > 1 ? [`${String(deleted.length)} layers deleted`] : []),
    ...(looks.length === 1 ? [lookWords(looks[0]!.what, short(looks[0]!.label))] : []),
    ...(looks.length > 1
      ? [
          lookWords(
            looks.every(({ what }) => what === looks[0]!.what) ? looks[0]!.what : null,
            `${String(looks.length)} layers`,
          ),
        ]
      : []),
    ...(moved ? ["order"] : []),
    ...theme,
    ...(pictures > 0 ? [countWords(pictures, "picture")] : []),
    ...[...photos].map((photo) => `${short(pictureName(photo))} edited in the photo editor`),
    ...list,
  ];
  // Where screens stand is said alone: a new one moves others, and is said itself.
  if (words.length === 0 && moves.length === 1)
    words.push(`${short(names[moves[0]!] ?? thingWords(moves[0]!))} moved`);
  else if (words.length === 0 && moves.length > 1)
    words.push(`${String(moves.length)} pages moved`);
  else if (words.length === 0 && places) words.push("places");
  if (words.length === 0) return null;
  const said = listWords(
    words.length > SAID ? [...words.slice(0, SAID - 1), "more"] : words.slice(0, SAID),
  );
  return said.charAt(0).toUpperCase() + said.slice(1);
}
