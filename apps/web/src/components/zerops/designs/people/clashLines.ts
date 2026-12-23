/**
 * What a clash says (`DesignClash`: two people changed one thing at once, each their own way): who
 * changed what and whose stands, "you" only to a person whose change does not.
 */
import type { DesignSource } from "../source";

import { designFileKind, MANIFEST_FILE } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/naming";
import { listWords } from "@t3tools/shared/listWords";

import type { BringBackOffer } from "../designSession";
import { screenNameIn } from "../screenName";
import { variableWords } from "../system/variables.logic";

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

export const names = (who: ReadonlyArray<{ readonly name: string }>) =>
  who.length === 0 ? "Someone" : listWords(who.map((one) => one.name));

/** An element's label, which may be all its words, for a sentence. */
const short = (label: string) => (label.length > 40 ? `${label.slice(0, 39).trimEnd()}…` : label);

/** What the clash is about, in a person's words: "Home's heading", "where Home stands". */
function about(clash: DesignClash, screen: string): string {
  if (clash.removal) return `“${short(clash.label)}”, which was deleted,`;
  switch (clash.of) {
    case "words":
      return `the words of ${screen}'s ${kindOfTag(clash.tag ?? "")}`;
    case "look":
      return `the look of ${screen}'s ${kindOfTag(clash.tag ?? "")}`;
    case "place":
      return clash.tag === undefined
        ? `where ${screen} stands`
        : `where ${short(clash.label)} stands in ${screen}`;
    case "settings":
      return `${screen}'s settings`;
    case "note":
      return clash.label === "" ? "a note" : `the note "${clash.label}"`;
    case "variable":
      return clash.label === "" ? "a variable" : `the variable ${variableWords(clash.label)}`;
    case "all":
      return screen;
  }
}

/** An element that is a line of words, not a part that holds others. */
const LINE = /^(?:h[1-6]|p|li|a|button|span|label|small|strong|em|blockquote)$/u;

/** Said where all that is overruled is what somebody took away. */
function removalWords(who: string, clashes: ReadonlyArray<DesignClash>) {
  const [only] = clashes;
  if (clashes.length > 1)
    return {
      what: `${String(clashes.length)} things you deleted`,
      line: `${who} changed ${String(clashes.length)} things you deleted, so they stand.`,
      press: "Delete them",
    };
  const what = `“${short(only!.label)}”, which you deleted`;
  return {
    what,
    line: LINE.test(only!.tag ?? "")
      ? `${who} wrote in the line you deleted, so it stands.`
      : `${who} changed ${what}, so it stands.`,
    press: "Delete it",
  };
}

/** Named one by one up to this many. */
const NAMED = 3;

/** The file a clash is in: where a screen stands, a note and the design's own settings are its list's. */
const fileOf = (clash: DesignClash) =>
  clash.of === "place" && clash.tag === undefined ? MANIFEST_FILE : clash.file;

/** What a person is told of one file where their own word does not stand, and offered. */
interface Overruled extends Omit<BringBackOffer, "id" | "change"> {
  readonly file: string;
}

/**
 * What one saved change could keep of one side only, file by file: `mine` to a person whose own
 * word does not stand, `news` to anybody else.
 */
export function clashWords(
  clashes: ReadonlyArray<DesignClash>,
  nameOf: (screen: string) => string,
  viewer: string | null,
): {
  readonly mine: ReadonlyArray<Overruled>;
  readonly news: string[];
} {
  const mine: Overruled[] = [];
  const news: string[] = [];
  for (const file of new Set(clashes.map(fileOf))) {
    const here = clashes.filter((clash) => fileOf(clash) === file);
    const { who: stand, lost } = here[0]!;
    const things = [...new Set(here.map((clash) => about(clash, nameOf(clash.file))))];
    const what = things.length > NAMED ? `${String(things.length)} things` : listWords(things);
    // Nobody is named for what stands when it is the merged design's own (after "Bring it in").
    const merged = stand.length === 0;
    const who = merged ? "The merged design" : names(stand);
    if (viewer !== null && lost.some((one) => one.kind === "person" && one.id === viewer))
      mine.push({
        file,
        who,
        ...(here.every((clash) => clash.removal)
          ? removalWords(who, here)
          : {
              what,
              line: `${who} changed ${what} as you did, and ${merged ? "it" : "theirs"} stands.`,
            }),
      });
    else
      news.push(
        `${who} and ${names(lost)} both changed ${what}. ${who}'s stands, the other is in Recent changes.`,
      );
  }
  return { mine, news };
}
