/** What the panel reads of a design's files: its screens in order, its theme and its parts. */
import {
  designPageFiles,
  type ComposeLibrary,
  type DesignPageFiles,
} from "@t3tools/shared/design/compose";
import type { DesignText } from "@t3tools/shared/design/model";
import {
  designFileKind,
  pagesInOrder,
  placeScreens,
  readManifest,
  MANIFEST_FILE,
  THEME_FILE,
} from "@t3tools/shared/design/format";
import { readScreen } from "@t3tools/shared/design/tree";

import type { DesignLibrary } from "../source";

export interface DesignScreens {
  /** Screen files, the slides' order first, then as the canvas lays them (`pagesInOrder`). */
  readonly screens: ReadonlyArray<string>;
  /** Its theme, components and code, as every page of it draws with them. */
  readonly page: DesignPageFiles;
  /** `design.json`'s name, when it gives one. */
  readonly name: string | null;
}

/** Its pictures and fonts as a page loads them: `composeScreen`'s `assetUrl`. */
export const assetUrlOf =
  (assets: ReadonlyMap<string, { readonly url: string }>) =>
  (file: string): string | null =>
    assets.get(file)?.url ?? null;

/** A design's page files from its files as they stand: the one way a page of it is made whole. */
export const pageFilesOf = (files: ReadonlyMap<string, DesignText>): DesignPageFiles =>
  designPageFiles([...files.values()].map((file) => [file.file, file.text] as const));

/** A style's page files: its theme alone. */
export const stylePageFiles = (theme: string): DesignPageFiles =>
  designPageFiles([[THEME_FILE, theme]]);

/**
 * A design's library as `composeScreen` reads it; null for none, and for one that is gone or not
 * read yet: its components then stand as named placeholders.
 */
export function composeLibraryOf(
  library:
    | (Pick<DesignLibrary, "files"> & {
        readonly assets: ReadonlyMap<string, { readonly url: string }>;
      })
    | null
    | undefined,
): ComposeLibrary | null {
  if (!library || library.files.size === 0) return null;
  return { ...pageFilesOf(library.files), assetUrl: assetUrlOf(library.assets) };
}

export function designScreens(files: ReadonlyMap<string, DesignText>): DesignScreens {
  const manifest = readManifest(files.get(MANIFEST_FILE)?.text ?? null);
  const all = [...files.keys()].filter((file) => designFileKind(file) === "screen");
  const slides = manifest.slides.filter((file) => all.includes(file));
  // The rest as the canvas lays them: the one order of a design's pages.
  const places = placeScreens({
    screens: all.map((file) => ({ file, head: readScreen(files.get(file)!.text).head })),
    manifest,
  });
  const rest = pagesInOrder(
    all.filter((file) => !slides.includes(file)),
    places,
  );
  return {
    screens: [...slides, ...rest],
    page: pageFilesOf(files),
    name: manifest.name,
  };
}

/**
 * A design's first page in `designScreens`' order, from what is read of it so far: the names of
 * its files, the texts read, and what still has to be read before it can say (`read`). The
 * manifest says the slides and the places; where it places every page their places alone order
 * them, and no page is read but the first; where it leaves one to flow, every page is read for the
 * size its head names, as the canvas lays them. `page`: undefined while it cannot say yet, null
 * for a design with no page.
 */
export function firstScreenOf(
  names: ReadonlyArray<string>,
  read: ReadonlyMap<string, DesignText>,
): { readonly read: ReadonlyArray<string>; readonly page: string | null | undefined } {
  const screens = names.filter((file) => designFileKind(file) === "screen");
  if (screens.length === 0) return { read: [], page: null };
  if (names.includes(MANIFEST_FILE) && !read.has(MANIFEST_FILE))
    return { read: [], page: undefined };
  const manifest = readManifest(read.get(MANIFEST_FILE)?.text ?? null);
  const flowing = screens.some((file) => manifest.places[file] === undefined);
  const heads = flowing ? screens : [];
  const unread = heads.filter((file) => !read.has(file));
  if (unread.length > 0) return { read: heads, page: undefined };
  // A placed page's head does not move it: it stands as an empty page of its own name.
  const files = new Map(read);
  for (const file of screens)
    if (!files.has(file)) files.set(file, { file, revision: "", text: "" });
  const page = designScreens(files).screens[0] ?? null;
  // Known once its own text is read too.
  return {
    read: page === null ? heads : [...new Set([...heads, page])],
    page: page === null || read.has(page) ? page : undefined,
  };
}
