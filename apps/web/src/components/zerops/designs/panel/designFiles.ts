/** What the panel reads of a design's files: its screens in order, its theme and its parts. */
import {
  designPageFiles,
  type ComposeLibrary,
  type DesignPageFiles,
} from "@t3tools/shared/design/compose";
import type { DesignText } from "@t3tools/shared/design/model";
import {
  designFileKind,
  readManifest,
  MANIFEST_FILE,
  THEME_FILE,
} from "@t3tools/shared/design/format";

import type { DesignLibrary } from "../source";

export interface DesignScreens {
  /** Screen files, the slides' order first, then home, then by name. */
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
  // A home or index screen leads, then the rest by name.
  const lead = (file: string) => (/^(home|index)\.html$/.test(file) ? 0 : 1);
  const rest = all
    .filter((file) => !slides.includes(file))
    .toSorted((a, b) => lead(a) - lead(b) || a.localeCompare(b));
  return {
    screens: [...slides, ...rest],
    page: pageFilesOf(files),
    name: manifest.name,
  };
}
