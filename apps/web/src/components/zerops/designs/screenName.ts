/**
 * What a screen is called wherever a design's screens are shown: the one rule of
 * `@t3tools/shared/design/naming` (`screenNames`), asked with the design's files: its title, the
 * one its Name field edits, or its file as words where it has no title.
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { fileWords } from "@t3tools/shared/design/naming";
import { namesOfScreens, screenTitle } from "@t3tools/shared/design/tree";

/** A design's names by its files as they stand: read once per set of files, however many ask. */
const named = new WeakMap<ReadonlyMap<string, DesignText>, ReadonlyMap<string, string>>();
/** A screen's title, from its head: read once per text of it, whichever set of files holds it. */
const titles = new WeakMap<DesignText, string>();

const titleOf = (screen: DesignText): string => {
  let title = titles.get(screen);
  if (title === undefined) {
    title = screenTitle(screen.text);
    titles.set(screen, title);
  }
  return title;
};

export function screenNameIn(files: ReadonlyMap<string, DesignText>, screen: string): string {
  let names = named.get(files);
  if (names === undefined) {
    names = namesOfScreens(files.values(), titleOf);
    named.set(files, names);
  }
  return names.get(screen) ?? fileWords(screen);
}
