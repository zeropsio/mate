/**
 * Versions of a screen: other drawings of the same screen, each its own file beside it, so every
 * coding agent can draw them with its own file tools and several subagents can draw at once
 * without touching one file twice. `home.v2.html`, `home.v3.html`… are versions of `home.html`,
 * which counts as the first. They stand in one row under their screen; keeping one replaces the
 * screen with it, keeping several makes them screens of their own.
 */
import type { Box, DesignManifest, Point, ScreenHead } from "@t3tools/shared/design/model";
import { listWords } from "@t3tools/shared/listWords";
import { placeScreens, SCREEN_GAP, UNMEASURED_SCREEN_HEIGHT } from "@t3tools/shared/design/format";

/** The most versions one ask draws, and the least. */
export const MOST_VERSIONS = 6;
export const LEAST_VERSIONS = 2;

/** What makes the versions of one ask differ. */
export type VersionKind = "layout" | "style" | "surprise";

const VERSION_FILE = /^(.+)\.v(\d+)\.(html?)$/iu;

/** The screen a file is a version of, and its number; null for a screen of its own. */
export function versionOfScreen(
  file: string,
): { readonly base: string; readonly n: number } | null {
  const match = VERSION_FILE.exec(file);
  if (!match) return null;
  const n = Number(match[2]);
  return n >= 2 ? { base: `${match[1]!}.${match[3]!}`, n } : null;
}

/** A screen and its versions, the screen first, then by number. */
export interface VersionSet {
  readonly base: string;
  readonly members: ReadonlyArray<string>;
}

/** Every screen that has versions, in the screens' order; a version without its screen is none. */
export function versionSets(screens: ReadonlyArray<string>): ReadonlyArray<VersionSet> {
  const present = new Set(screens);
  const byBase = new Map<string, Array<{ file: string; n: number }>>();
  for (const file of screens) {
    const version = versionOfScreen(file);
    if (!version || !present.has(version.base)) continue;
    const list = byBase.get(version.base) ?? [];
    list.push({ file, n: version.n });
    byBase.set(version.base, list);
  }
  return screens.flatMap((base) => {
    const versions = byBase.get(base);
    if (!versions) return [];
    return [
      {
        base,
        members: [base, ...versions.toSorted((a, b) => a.n - b.n).map((v) => v.file)],
      },
    ];
  });
}

/** The set a screen belongs to, as its screen or as one of its versions. */
export function setOf(sets: ReadonlyArray<VersionSet>, file: string): VersionSet | null {
  return sets.find((set) => set.members.includes(file)) ?? null;
}

/** The files the next `count` versions of a screen take: after the highest number standing. */
export function nextVersionFiles(
  base: string,
  screens: ReadonlyArray<string>,
  count: number,
): ReadonlyArray<string> {
  const stem = base.replace(/\.html?$/iu, "");
  const ext = /\.htm$/iu.test(base) ? "htm" : "html";
  let highest = 1;
  for (const file of screens) {
    const version = versionOfScreen(file);
    if (version?.base === base) highest = Math.max(highest, version.n);
  }
  return Array.from(
    { length: count },
    (_, index) => `${stem}.v${String(highest + index + 1)}.${ext}`,
  );
}

/**
 * Where each version stands that `design.json` gives no place: in one row under its screen, as
 * wide as the screen, clear of every screen above it in the row's span. Measured heights count, so
 * a row moves down while the screens over it grow; a version a person moved keeps its place.
 */
export function placeVersions(
  places: ReadonlyMap<string, Box>,
  heights: ReadonlyMap<string, number>,
  manifest: DesignManifest,
  screens: ReadonlyArray<string>,
): ReadonlyMap<string, Box> {
  const sets = versionSets(screens);
  const loose = sets.flatMap((set) =>
    set.members.slice(1).filter((file) => manifest.places[file] === undefined),
  );
  if (loose.length === 0) return places;
  const looseSet = new Set(loose);
  const out = new Map(places);
  const boxOf = (file: string): Box | null => {
    const place = out.get(file);
    return place ? { ...place, height: heights.get(file) ?? place.height } : null;
  };
  // What a row must stay clear of: every screen that is not a loose version, then each row placed.
  const standing: Box[] = screens.flatMap((file) =>
    looseSet.has(file) ? [] : (boxOf(file) ?? []),
  );
  const rows: Box[] = [];
  for (const set of sets) {
    const base = boxOf(set.base);
    if (!base) continue;
    const row = set.members.slice(1).filter((file) => looseSet.has(file));
    if (row.length === 0) continue;
    const sizes = row.map((file) => out.get(file)!);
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
      ...rows.filter(across).map((box) => box.y + box.height),
    );
    let x = span.left;
    const y = top + SCREEN_GAP;
    for (const file of row) {
      const size = out.get(file)!;
      const box = { ...size, x, y };
      out.set(file, box);
      rows.push({ ...box, height: heights.get(file) ?? size.height });
      x += size.width + SCREEN_GAP;
    }
  }
  return out;
}

/**
 * Where every screen stands: the screens as `placeScreens` puts them, and the versions `design.json`
 * gives no place in rows under their screens (`placeVersions`). `rows` are those versions: their
 * places follow their screen, so the canvas never holds them.
 */
export function placeDesignScreens(input: {
  readonly screens: ReadonlyArray<{ readonly file: string; readonly head: ScreenHead }>;
  readonly manifest: DesignManifest;
  readonly held: ReadonlyMap<string, Point>;
  readonly heights: ReadonlyMap<string, number>;
}): { readonly places: ReadonlyMap<string, Box>; readonly rows: ReadonlySet<string> } {
  const files = input.screens.map((screen) => screen.file);
  const rows = new Set(
    versionSets(files).flatMap((set) =>
      set.members.slice(1).filter((file) => input.manifest.places[file] === undefined),
    ),
  );
  const placed = placeScreens({
    screens: input.screens.filter((screen) => !rows.has(screen.file)),
    manifest: input.manifest,
    held: input.held,
  });
  if (rows.size === 0) return { places: placed, rows };
  const all = new Map(placed);
  for (const screen of input.screens) {
    if (!rows.has(screen.file)) continue;
    all.set(screen.file, {
      x: 0,
      y: 0,
      width: screen.head.width,
      height: screen.head.height ?? UNMEASURED_SCREEN_HEIGHT,
    });
  }
  const versioned = placeVersions(all, input.heights, input.manifest, files);
  return { places: new Map(files.map((file) => [file, versioned.get(file)!])), rows };
}

/** A file's new text, or null to delete it. */
export interface KeptFile {
  readonly file: string;
  readonly text: string | null;
}

/** The `<title>` a screen's text says. */
const TITLE = /<title>([\s\S]*?)<\/title>/iu;

/**
 * Keeping one version: it becomes the screen, under the screen's own title, and every other
 * version goes. Keeping the screen itself takes every version away.
 */
export function keepOne(
  set: VersionSet,
  kept: string,
  textOf: (file: string) => string | null,
): ReadonlyArray<KeptFile> {
  const gone = set.members.slice(1).map((file) => ({ file, text: null }));
  if (kept === set.base) return gone;
  const text = textOf(kept);
  const baseText = textOf(set.base);
  if (text === null) return [];
  const title = baseText === null ? null : (TITLE.exec(baseText)?.[1] ?? null);
  const retitled =
    title === null || !TITLE.test(text)
      ? text
      : text.replace(TITLE, () => `<title>${title}</title>`);
  return [{ file: set.base, text: retitled }, ...gone];
}

/**
 * Keeping several: each kept version becomes a screen of its own (`home.v3.html` is `home-3.html`,
 * or the next free number), the screen stays, and the versions not kept go.
 */
export function keepSeveral(
  set: VersionSet,
  kept: ReadonlyArray<string>,
  screens: ReadonlyArray<string>,
  textOf: (file: string) => string | null,
): ReadonlyArray<KeptFile> {
  const taken = new Set(screens);
  const changes: KeptFile[] = [];
  for (const file of set.members.slice(1)) {
    changes.push({ file, text: null });
    if (!kept.includes(file)) continue;
    const text = textOf(file);
    const version = versionOfScreen(file);
    if (text === null || !version) continue;
    const stem = version.base.replace(/\.html?$/iu, "");
    let n = version.n;
    while (taken.has(`${stem}-${String(n)}.html`)) n += 1;
    const name = `${stem}-${String(n)}.html`;
    taken.add(name);
    changes.push({ file: name, text });
  }
  return changes;
}

/** The kinds as a person picks them, and what each asks of the Mate. */
export const VERSION_KINDS: ReadonlyArray<{
  readonly kind: VersionKind;
  readonly name: string;
  readonly differ: string;
}> = [
  {
    kind: "layout",
    name: "Layout",
    differ: "each a different layout: the same words and style, arranged another way",
  },
  {
    kind: "style",
    name: "Style",
    differ:
      "each a different style: the same layout and words in another look (type, colour, density, surfaces)",
  },
  {
    kind: "surprise",
    name: "Surprise me",
    differ: "each a bold idea of its own, unlike the others and unlike what stands",
  },
];

const differOf = (kind: VersionKind) => VERSION_KINDS.find((entry) => entry.kind === kind)!.differ;

const HOW =
  "Start one subagent per version so they draw at the same time; without subagents, draw them one after another.";
/** Versions drawn by different models differ more than one model's do. */
const MODELS =
  "Where you can pick each subagent's model or coding agent, give each a different one.";

/** What the composer gets for versions of a screen: the person reads it, may change it, and sends. */
export function versionsOfScreen(input: {
  readonly title: string;
  readonly file: string;
  readonly kind: VersionKind;
  readonly files: ReadonlyArray<string>;
  readonly models?: boolean;
}): string {
  return [
    `Draw ${String(input.files.length)} versions of ${input.title} (${input.file}), ${differOf(input.kind)}.`,
    `Write each as its own file beside it: ${listWords(input.files)}, titled "${input.title} · " and its idea in two or three words.`,
    HOW,
    ...(input.models ? [MODELS] : []),
    `Leave ${input.file} as it is.`,
  ].join(" ");
}

/**
 * What the composer gets for versions of a whole ask: the way to draw them first, the person's
 * words after it.
 */
export function versionsOfAsk(input: {
  readonly count: number;
  readonly kind: VersionKind;
  readonly models?: boolean;
}): string {
  const others = Array.from({ length: input.count - 1 }, (_, i) => `<name>.v${String(i + 2)}.html`);
  return [
    `Draw this in ${String(input.count)} versions, ${differOf(input.kind)}.`,
    `The first is the screen, <name>.html; the others stand beside it as ${listWords(others)}, each titled with the screen's name, " · " and its idea in two or three words.`,
    HOW,
    ...(input.models ? [MODELS] : []),
    "What to draw: ",
  ].join(" ");
}

/**
 * What the composer gets to have several agents draw one ask at once, a screen each: each writes
 * only its own file, so none waits on another and no file is written twice.
 */
export function screensSplitAsk(): string {
  return [
    "Draw this with one subagent per screen, each writing only its own screen's file, so they draw at the same time; without subagents, draw them one after another.",
    "Write theme.css and any shared components first, before they start.",
    "What to draw: ",
  ].join(" ");
}
