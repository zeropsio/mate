/**
 * Versions of a screen: other drawings of the same screen, each its own file beside it, so every
 * coding agent can draw them with its own file tools and several subagents can draw at once
 * without touching one file twice. `home.v2.html`, `home.v3.html`… are versions of `home.html`,
 * which counts as the first. They stand in one row under their screen; keeping one replaces the
 * screen with it, keeping several makes them screens of their own.
 */
import {
  desktopOf,
  versionOfFile,
  type DesignPages,
  type VersionSet,
} from "@t3tools/shared/design/format";
import type { DesignNote } from "@t3tools/shared/design/model";

/** The most versions one ask draws, and the least. */
export const MOST_VERSIONS = 6;
export const LEAST_VERSIONS = 2;

/** What makes the versions of one ask differ. */
export type VersionKind = "layout" | "style" | "surprise";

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
    const version = versionOfFile(file);
    if (version?.base === base) highest = Math.max(highest, version.n);
  }
  return Array.from(
    { length: count },
    (_, index) => `${stem}.v${String(highest + index + 1)}.${ext}`,
  );
}

export interface KeptFile {
  readonly file: string;
  readonly text: string | null;
}

/** The `<title>` a screen's text says. */
const TITLE = /<title>([\s\S]*?)<\/title>/iu;

/** `text` under the title `under` says, where both have one. */
const retitled = (text: string, under: string | null): string => {
  const title = under === null ? null : (TITLE.exec(under)?.[1] ?? null);
  return title === null || !TITLE.test(text)
    ? text
    : text.replace(TITLE, () => `<title>${title}</title>`);
};

const stemOf = (file: string) => file.replace(/\.html?$/iu, "");

/** A screen's phone and tablet pages standing beside it, by name (`home-phone.html`). */
export function companionsOf(
  file: string,
  screens: ReadonlyArray<string>,
  pages: DesignPages,
): ReadonlyArray<string> {
  return screens.filter((screen) => desktopOf(screen, pages) === file);
}

/** `companion` of `from` as the same page of `to`: `home.v3-phone.html` of home.v3 is `home-phone.html`. */
const companionFor = (companion: string, from: string, to: string) =>
  // One paired by its own name ("Home, phone") keeps its file: it is no name's copy.
  companion.startsWith(`${stemOf(from)}-`)
    ? `${stemOf(to)}${companion.slice(stemOf(from).length)}`
    : companion;

/**
 * The phone and tablet pages of a screen that stay as they were when `kept` takes its place: those
 * the kept version has none of. Empty when it brings each of them, or the screen itself is kept.
 */
export function companionsLeft(
  set: VersionSet,
  kept: string,
  screens: ReadonlyArray<string>,
  pages: DesignPages,
): ReadonlyArray<string> {
  if (kept === set.base) return [];
  const brought = new Set(
    companionsOf(kept, screens, pages).map((each) => companionFor(each, kept, set.base)),
  );
  return companionsOf(set.base, screens, pages).filter((each) => !brought.has(each));
}

/**
 * Keeping one version: it becomes the screen, under the screen's own title, its phone and tablet
 * pages becoming the screen's; every other version goes with its own. The screen itself is never
 * kept over its versions (`KeepVersion`).
 */
export function keepOne(
  set: VersionSet,
  kept: string,
  screens: ReadonlyArray<string>,
  textOf: (file: string) => string | null,
  pages: DesignPages,
): ReadonlyArray<KeptFile> {
  const gone = set.members
    .slice(1)
    .flatMap((file) => [file, ...companionsOf(file, screens, pages)])
    .map((file) => ({ file, text: null }));
  const text = textOf(kept);
  if (text === null) return [];
  const brought = companionsOf(kept, screens, pages).flatMap((companion) => {
    const own = textOf(companion);
    const to = companionFor(companion, kept, set.base);
    return own === null ? [] : [{ file: to, text: retitled(own, textOf(to)) }];
  });
  return [{ file: set.base, text: retitled(text, textOf(set.base)) }, ...brought, ...gone];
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
  pages: DesignPages,
): ReadonlyArray<KeptFile> {
  const taken = new Set(screens);
  const changes: KeptFile[] = [];
  for (const file of set.members.slice(1)) {
    const companions = companionsOf(file, screens, pages);
    changes.push({ file, text: null }, ...companions.map((each) => ({ file: each, text: null })));
    if (!kept.includes(file)) continue;
    const text = textOf(file);
    const version = versionOfFile(file);
    if (text === null || !version) continue;
    const stem = version.base.replace(/\.html?$/iu, "");
    let n = version.n;
    while (taken.has(`${stem}-${String(n)}.html`)) n += 1;
    const name = `${stem}-${String(n)}.html`;
    taken.add(name);
    changes.push({ file: name, text });
    // Its phone and tablet pages stand beside it under its new name.
    for (const companion of companions) {
      const own = textOf(companion);
      if (own !== null) changes.push({ file: companionFor(companion, file, name), text: own });
    }
  }
  return changes;
}

/** The kinds as a person picks them. */
export const VERSION_KINDS: ReadonlyArray<{ readonly kind: VersionKind; readonly name: string }> = [
  { kind: "layout", name: "Layout" },
  { kind: "style", name: "Style" },
  { kind: "surprise", name: "Surprise me" },
];

/**
 * The notes once versions are kept: a note tried on a kept copy is done, its copy now the screen;
 * a note whose copy went keeps no pointer to it. Null when no note changes.
 */
export function notesAfterKeep(
  notes: ReadonlyArray<DesignNote>,
  kept: ReadonlyArray<string>,
  gone: ReadonlyArray<string>,
): ReadonlyArray<DesignNote> | null {
  let changed = false;
  const next = notes.map((note): DesignNote => {
    if (note.copy === undefined) return note;
    if (kept.includes(note.copy)) {
      changed = true;
      const { copy: _copy, ...rest } = note;
      return { ...rest, done: true };
    }
    if (gone.includes(note.copy)) {
      changed = true;
      const { copy: _copy, ...rest } = note;
      return rest;
    }
    return note;
  });
  return changed ? next : null;
}
