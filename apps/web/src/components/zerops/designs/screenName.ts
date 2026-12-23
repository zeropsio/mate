/**
 * What a screen is called wherever a design's screens are shown: the one rule of
 * `@t3tools/shared/design/naming` (`screenNames`), asked with the design's files: its title, the
 * one its Name field edits, or its file as words where it has no title.
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { fileWords } from "@t3tools/shared/design/naming";
import { namesOfScreens } from "@t3tools/shared/design/tree";

/** A design's names by its files as they stand: read once per set of files, however many ask. */
const named = new WeakMap<ReadonlyMap<string, DesignText>, ReadonlyMap<string, string>>();

export function screenNameIn(files: ReadonlyMap<string, DesignText>, screen: string): string {
  let names = named.get(files);
  if (names === undefined) {
    names = namesOfScreens(files.values());
    named.set(files, names);
  }
  return names.get(screen) ?? fileWords(screen);
}
