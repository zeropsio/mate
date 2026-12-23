/**
 * The line a clash says (`DesignClash`: two people changed one thing at once, each their own way):
 * who changed what, whose stands, and that the other is kept in the design's history. "Your" only
 * to a person among those whose change does not stand.
 */
import type { DesignSource } from "../source";

import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/naming";
import { listWords } from "@t3tools/shared/listWords";

import { screenNameIn } from "../screenName";

import { kindOfTag } from "./wordsKept";

/** One clash as the design's source tells it. */
type DesignClash = NonNullable<DesignSource["clashes"]>["list"][number];

/** Said where a new screen or component met one somebody else made in its place, called as here. */
export const madeMeanwhileLine = (
  files: ReadonlyMap<string, DesignText>,
  file: string,
  text: string,
): string => {
  const mine = new Map(files).set(file, { file, revision: "", text });
  const name =
    designFileKind(file) === "screen"
      ? screenNameIn(mine, file)
      : partWords(file.replace(/^.*\//u, "").replace(/\.[^.]*$/u, ""));
  return `Someone else made ${name} meanwhile, so yours was not saved.`;
};

const names = (who: DesignClash["who"]) =>
  who.length === 0 ? "Someone" : listWords(who.map((one) => one.name));

/** What the clash is about, in a person's words: "Home's heading", "where Home stands". */
function about(clash: DesignClash, screen: string): string {
  switch (clash.of) {
    case "words":
      return `the words of ${screen}'s ${kindOfTag(clash.tag ?? "")}`;
    case "look":
      return `the look of ${screen}'s ${kindOfTag(clash.tag ?? "")}`;
    case "place":
      return `where ${screen} stands`;
    case "settings":
      return `${screen}'s settings`;
    case "note":
      return clash.label === "" ? "a note" : `the note "${clash.label}"`;
    case "variable":
      return clash.label === "" ? "a variable" : `the variable ${clash.label}`;
    case "all":
      return screen;
  }
}

export function clashLine(clash: DesignClash, screen: string, viewer: string | null): string {
  const mine =
    viewer !== null && clash.lost.some((one) => one.kind === "person" && one.id === viewer);
  const what = about(clash, screen);
  // Nobody is named for what stands when it is the merged design's own (after "Bring it in").
  const merged = clash.who.length === 0;
  const stands = merged ? "The merged design" : names(clash.who);
  if (mine)
    return `${stands} changed ${what} as you did; theirs stands, yours is in the design's history.`;
  return merged
    ? `${names(clash.lost)} changed ${what} as the merged design did; the merged one stands, the other is in the design's history.`
    : `${stands} and ${names(clash.lost)} both changed ${what}; ${stands}'s stands, the other is in the design's history.`;
}
