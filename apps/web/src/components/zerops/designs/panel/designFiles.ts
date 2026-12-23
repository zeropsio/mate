/** What the panel reads of a design's files: its screens in order, its theme and its parts. */
import type { DesignText } from "@t3tools/shared/design/model";
import {
  designFileKind,
  readManifest,
  MANIFEST_FILE,
  THEME_FILE,
} from "@t3tools/shared/design/format";

export interface DesignScreens {
  /** Screen files, the slides' order first, then home, then by name. */
  readonly screens: ReadonlyArray<string>;
  readonly theme: string | null;
  readonly parts: ReadonlyMap<string, string>;
  /** `design.json`'s name, when it gives one. */
  readonly name: string | null;
}

/** Its pictures and fonts as a page loads them: `composeScreen`'s `assetUrl`. */
export const assetUrlOf =
  (assets: ReadonlyMap<string, { readonly url: string }>) =>
  (file: string): string | null =>
    assets.get(file)?.url ?? null;

export function designScreens(files: ReadonlyMap<string, DesignText>): DesignScreens {
  const manifest = readManifest(files.get(MANIFEST_FILE)?.text ?? null);
  const all = [...files.keys()].filter((file) => designFileKind(file) === "screen");
  const slides = manifest.slides.filter((file) => all.includes(file));
  // A home or index screen leads, then the rest by name.
  const lead = (file: string) => (/^(home|index)\.html$/.test(file) ? 0 : 1);
  const rest = all
    .filter((file) => !slides.includes(file))
    .toSorted((a, b) => lead(a) - lead(b) || a.localeCompare(b));
  const parts = new Map<string, string>();
  for (const [file, entry] of files)
    if (designFileKind(file) === "part") parts.set(file, entry.text);
  return {
    screens: [...slides, ...rest],
    theme: files.get(THEME_FILE)?.text ?? null,
    parts,
    name: manifest.name,
  };
}
