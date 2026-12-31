/**
 * What a clash says (`DesignClash`: what happened to somebody's change, its `kind`): who changed
 * what and whose stands, "you" only to a person whose change does not; one sentence each.
 */
import type { DesignSource } from "../source";

import { designFileKind, MANIFEST_FILE } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { fileWords, partWords } from "@t3tools/shared/design/naming";
import { pictureName } from "@t3tools/shared/design/pictures";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { BringBackOffer } from "../designSession";
import { screenNameIn } from "../screenName";
import { variableWords } from "../system/variables.logic";

import type { WorkTaken } from "./ownWork";
import { kindOfTag } from "@t3tools/shared/design/thingKind";

/** One clash as the design's source tells it. */
type DesignClash = NonNullable<DesignSource["clashes"]>["list"][number];
/** What both changed, whoever tells it. */
type Met = Pick<DesignClash, "file" | "of" | "label" | "tag" | "kind">;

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

/**
 * A file of the design as a person calls it: a page or a component by its name, the theme as its
 * variables, a font or a picture by its file's words. Null for what is no thing of hers
 * (`design.json`, a file beside the design's own): no line is made of it as a file; what stands in
 * it is told by the thing's own name. Never a file's name of ours.
 */
export const fileThing = (file: string, nameOf: (screen: string) => string): string | null => {
  switch (designFileKind(file)) {
    case "screen":
    case "part":
      return nameOf(file);
    case "theme":
      return "the variables";
    case "asset":
      return /\.(?:woff2?|ttf|otf)$/iu.test(file)
        ? `the font ${fileWords(file)}`
        : `the picture ${pictureName(file)}`;
    default:
      return null;
  }
};
/** Where a thing stood, in a person's words: its file's thing, else the design. */
const placeOf = (file: string, nameOf: (screen: string) => string) =>
  fileThing(file, nameOf) ?? "the design";

/** Who, by name: a person's Mate drew by their hand, so beside a person no Mate is named. */
export const names = (who: ReadonlyArray<{ readonly name: string; readonly kind?: string }>) => {
  const people = who.some((one) => one.kind === "person")
    ? who.filter((one) => one.kind !== "mate")
    : who;
  return people.length === 0 ? "Someone" : listWords([...new Set(people.map((one) => one.name))]);
};

/** An element's label, which may be all its words, for a sentence. */
const short = (label: string) => (label.length > 40 ? `${label.slice(0, 39).trimEnd()}…` : label);
/** A thing by its name in quotes; one the Mate could not name, by where it was. */
const named = (label: string, place: string) =>
  label === "" ? `something on ${place}` : `“${short(label)}”`;
/** Taken away: by its taker (`gone`), or by the person, who was overruled (`kept`). */
const deleted = ({ kind }: Pick<Met, "kind">) => kind === "gone" || kind === "kept";

/** What the clash is about, in a person's words: "Home's heading", "where Home stands". */
function about(clash: Met, screen: string): string {
  if (deleted(clash)) return `${named(clash.label, screen)}, which was deleted,`;
  switch (clash.of) {
    case "words":
      return `the words of ${screen}'s ${kindOfTag(clash.tag ?? "")}`;
    case "look":
      // A line by its kind; a shape or a block by its name, as Layers says it.
      return LINE.test(clash.tag ?? "") || clash.label === ""
        ? `the look of ${screen}'s ${kindOfTag(clash.tag ?? "")}`
        : `the look of “${short(clash.label)}” on ${screen}`;
    case "place":
      return clash.tag === undefined
        ? `where ${screen} stands`
        : `where ${short(clash.label)} stands in ${screen}`;
    case "settings":
      return `${screen}'s settings`;
    case "note":
      return clash.label === "" ? "a note" : `the note “${short(clash.label)}”`;
    case "variable":
      return clash.label === "" ? "a variable" : `the variable ${variableWords(clash.label)}`;
    case "all":
      return screen;
  }
}

/** An element that is a line of words, not a part that holds others. */
const LINE = /^(?:h[1-6]|p|li|a|button|span|label|small|strong|em|blockquote)$/u;

/** Said where all that is overruled is what somebody took away. */
function removalWords(who: string, clashes: ReadonlyArray<DesignClash>, place: string) {
  const [only] = clashes;
  if (clashes.length > 1)
    return {
      what: `${String(clashes.length)} things you deleted`,
      line: `${who} changed ${String(clashes.length)} things you deleted, so they stand.`,
      press: "Delete them",
    };
  const what = `${named(only!.label, place)}, which you deleted`;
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
const thingsWords = (met: ReadonlyArray<Met>, nameOf: (screen: string) => string) => {
  const things = [...new Set(met.map((one) => about(one, placeOf(one.file, nameOf))))];
  return things.length > NAMED ? `${String(things.length)} things` : listWords(things);
};

/** What a person is told of their work in one file that somebody changed after them (`ownWork`). */
export function takenWords(
  {
    file,
    met,
    deleted,
    broughtBack,
  }: Pick<WorkTaken, "file" | "met" | "broughtBack"> & {
    /** The things deleted, by name: the Mate's word of them, with the canvas's press. */
    readonly deleted: ReadonlyArray<string>;
  },
  nameOf: (screen: string) => string,
  who: string,
  /** It was the person themself through another Mate: that Mate's name, null not known. */
  self: { readonly mate: string | null } | null = null,
): Omit<BringBackOffer, "id" | "change"> | null {
  const by = self === null ? who : "You";
  const thing = fileThing(file, nameOf);
  const place = thing ?? "the design";
  // Of a file that is no thing of hers only its things are told, each by its own name.
  if (thing === null && met.every(({ of }) => of === "all") && deleted.length === 0)
    if (broughtBack.length === 0) return null;
  // Herself through a Mate not known by name: elsewhere, never as if it were here.
  const at = self === null ? "" : self.mate === null ? " elsewhere" : ` with ${self.mate}`;
  /** What the person did here, after the thing: "you changed", or "you had changed here". */
  const here = (count: number, did: string) =>
    self === null ? `${oneOrMany(count, ", which", "")} you ${did}` : `, which you had ${did} here`;
  if (met.length === 1 && met[0]!.of === "all" && met[0]!.kind === "gone")
    return thing === null
      ? null
      : {
          who: by,
          what: `${thing}, which ${by} deleted`,
          line: `${by} deleted ${thing}${at}, with what you changed in it${self === null ? "" : " here"}.`,
          press: "Bring it back",
          deleted: [],
        };
  const gone = met.length > 0 && met.every(({ kind }) => kind === "gone");
  const lost = gone ? thingsOf(met).map(({ label }) => label) : deleted;
  if (lost.length > 0) {
    const what = oneOrMany(lost.length, named(lost[0]!, place), countWords(lost.length, "thing"));
    return {
      who: by,
      what: `${what}, which ${by} deleted`,
      line: `${by} deleted ${what}${at}${here(lost.length, "changed")}.`,
      press: oneOrMany(lost.length, "Bring it back", "Bring them back"),
    };
  }
  if (met.length > 0) {
    const what = thingsWords(met, nameOf);
    return {
      who: by,
      what,
      line: `${by} changed ${what}${at}${self === null ? " after you did" : " after that"}.`,
    };
  }
  // What the person had deleted, brought back: bringing theirs back deletes it again.
  if (broughtBack.length > 0) {
    const what = oneOrMany(
      broughtBack.length,
      named(broughtBack[0]!, place),
      countWords(broughtBack.length, "thing"),
    );
    return {
      who: by,
      what: `${what}, which ${by} brought back`,
      line: `${by} brought back ${what}${at}${here(broughtBack.length, "deleted")}.`,
      press: oneOrMany(broughtBack.length, "Delete it", "Delete them"),
    };
  }
  // Nothing more is known of it than the page: said so, and theirs to bring back. Of a file that
  // is no thing of hers nothing is said.
  if (thing === null) return null;
  return {
    who: by,
    what: place,
    line: `${by} changed ${place}${at}${self === null ? " after you did" : " after that"}.`,
  };
}

/** Clashes by the thing each is of: one thing with two lost changes is one (file, name, tag). */
const thingsOf = <T extends Pick<Met, "file" | "label" | "tag"> & { readonly id?: string }>(
  clashes: ReadonlyArray<T>,
) => [
  ...new Map(
    clashes.map((one) => [
      // A thing by what it is, where the Mate names its id; else by its name.
      one.id === undefined
        ? `${one.file}\u0000${one.tag ?? ""}\u0000${one.label}`
        : `${one.file}\u0000\u0001${one.id}`,
      one,
    ]),
  ).values(),
];

/**
 * Clashes by whose hand they are, in the order they came: a name stands only beside what that
 * hand did, and the unnamed are a hand of their own.
 */
export const byHand = <
  T extends {
    readonly who: ReadonlyArray<{
      readonly kind: string;
      readonly id: string;
      readonly mate?: string | undefined;
    }>;
  },
>(
  clashes: ReadonlyArray<T>,
): ReadonlyArray<ReadonlyArray<T>> => {
  const hands = new Map<string, T[]>();
  for (const clash of clashes) {
    const hand = clash.who
      .map((one) => `${one.kind}:${one.id}:${one.mate ?? ""}`)
      .toSorted()
      .join("\n");
    hands.set(hand, [...(hands.get(hand) ?? []), clash]);
  }
  return [...hands.values()];
};

/**
 * Said once where an undo does not go, of what it would take back, by `whose` changed it since:
 * "You" the person here, a name; "Someone": nobody named (the person through another Mate, a hand
 * not known here, a step older than all its Mate holds), it can't be taken back any more. A thing
 * not there now (`gone`) has nothing to take back: who deleted it is said, "somebody" where the
 * hand is not known. The thing by its name, else by its page (`named`).
 */
function notTakenBackLine(input: {
  readonly label: string;
  readonly page: string;
  readonly whose: string;
  readonly gone: boolean;
  /** The words of a line (`tag`) changed around the thing, not the thing: the line is named. */
  readonly line?: string;
}): string {
  const { label, page, whose, gone, line } = input;
  const thing =
    line === undefined ? named(label, page) : `the words of ${page}'s ${kindOfTag(line)}`;
  if (gone)
    return `Nothing to take back: ${whose === "You" ? "you" : whose === "Someone" ? "somebody" : whose} deleted ${thing}.`;
  if (whose === "You") return `Not taken back: you changed ${thing} again after that.`;
  if (whose === "Someone")
    return `${thing.replace(/^something/u, "Something")} can't be taken back any more.`;
  return `Not taken back: ${whose} changed ${thing} after you.`;
}

/**
 * Things made at a Mate that stopped before saving them, a change of hers on them: by their maker
 * (one hand), by name up to `NAMED`, then counted; her change comes back with them if they do.
 */
function notSavedLine(
  here: ReadonlyArray<Pick<DesignClash, "label" | "who">>,
  page: string,
): string {
  const maker = here[0]?.who[0]?.name;
  const labels = [
    ...new Set(here.flatMap(({ label }) => (label === "" ? [] : [`“${short(label)}”`]))),
  ];
  const many = here.length > 1;
  const things =
    labels.length === 0
      ? maker === undefined
        ? `Something on ${page}`
        : `Something of ${maker}'s on ${page}`
      : labels.length > NAMED || (maker !== undefined && many)
        ? `${maker === undefined ? "" : `${maker}'s `}${String(here.length)} things`
        : `${maker === undefined ? "" : `${maker}'s `}${listWords(labels)}`;
  const stopped =
    maker === undefined
      ? `the Mate ${many ? "they were" : "it was"} drawn at stopped`
      : "their Mate stopped";
  return many
    ? `${things} were not saved: ${stopped}. Your changes come back if they do.`
    : `${things} was not saved: ${stopped}. Your change comes back if it does.`;
}

/** Said over several of them at once. */
export const sameThingsLine = (whos: ReadonlySet<string>): string => {
  const [only] = whos;
  const other =
    whos.size === 1 ? only!.replace(/^(?:Someone|The)\b/u, (word) => word.toLowerCase()) : "others";
  return `You and ${other} changed the same things, and theirs stand.`;
};

/** A file clashes are in, as it stands and as it would with the overruled one's word. */
type DesignAside = NonNullable<DesignSource["clashes"]>["asides"][number];

/**
 * The one line of words that stands one way and was written another: both, for a sentence that
 * says both. Null where the two differ in more than one line, or in no words at all.
 */
function bothWords({ file, theirs, mine }: DesignAside) {
  if (designFileKind(file) !== "screen") return null;
  const [stands, lost] = [readScreen(theirs), readScreen(mine)];
  const lines = [...lost.nodes.values()].filter((node) => node.typable);
  const followed = followNodes(
    lost,
    stands,
    lines.map((node) => node.id),
  );
  const differ = lines.flatMap((node) => {
    const to = followed.get(node.id);
    const now = to === undefined ? undefined : stands.nodes.get(to)?.text?.trim();
    const was = node.text?.trim();
    return now === undefined || was === undefined || now === was
      ? []
      : [{ theirs: now, mine: was }];
  });
  return differ.length === 1 ? differ[0]! : null;
}

/** The file a clash is in: where a screen stands, a note and the design's own settings are its list's. */
const fileOf = (clash: DesignClash) =>
  clash.of === "place" && clash.tag === undefined ? MANIFEST_FILE : clash.file;

/** What a person is told of one file where their own word does not stand, and offered. */
interface Overruled extends Omit<BringBackOffer, "id" | "change"> {
  readonly file: string;
}

/**
 * What one saved change did to the person's own work, file by file: `mine`, offers where her own
 * word does not stand; `news`, the notes of the rest that happened to it.
 */
export function clashWords(
  clashes: ReadonlyArray<DesignClash>,
  nameOf: (screen: string) => string,
  viewer: string | null,
  /** What each file would hold with the overruled one's word, where the source tells it. */
  asides: ReadonlyArray<DesignAside> = [],
  /** This canvas's Mate, and a Mate's name by its id: the person through another Mate. */
  mates: { readonly own: string | null; readonly nameOf: (id: string) => string | null } = {
    own: null,
    nameOf: () => null,
  },
): {
  readonly mine: ReadonlyArray<Overruled>;
  readonly news: string[];
} {
  const mine: Overruled[] = [];
  const news: string[] = [];
  const self = (one: { readonly kind: string; readonly id: string }) =>
    one.kind === "person" && one.id === viewer;
  // A page of hers a Mate's agent wrote anew without having read it: said by that Mate's name, hers
  // in the page's history.
  const anew = clashes.filter((clash) => clash.anew === true && clash.lost.some(self));
  for (const file of new Set(anew.map(fileOf)))
    for (const here of byHand(anew.filter((clash) => fileOf(clash) === file)))
      news.push(
        `${here[0]?.who[0]?.name ?? "A Mate"} wrote ${placeOf(file, nameOf)} anew. Yours is in History.`,
      );
  // What a change of hers was on, made at a Mate that stopped before saving it: said by its maker,
  // her change coming back with it should that Mate come back.
  const unsaved = clashes.filter((clash) => clash.kind === "unplaced" && clash.unsaved === true);
  for (const file of new Set(unsaved.map(fileOf)))
    for (const here of byHand(unsaved.filter((clash) => fileOf(clash) === file))) {
      if (!here.some((clash) => clash.lost.some(self))) continue;
      news.push(notSavedLine(here, placeOf(file, nameOf)));
    }
  // What nobody took away but could not be put in place (into a piece that never came): told to
  // the one whose change it was, naming nobody, with nothing to bring back.
  const unplaced = clashes.filter((clash) => clash.kind === "unplaced" && clash.unsaved !== true);
  for (const file of new Set(unplaced.map(fileOf))) {
    const here = unplaced.filter((clash) => fileOf(clash) === file);
    if (!here.some((clash) => clash.lost.some(self))) continue;
    const labels = [
      ...new Set(here.flatMap(({ label }) => (label === "" ? [] : [`“${short(label)}”`]))),
    ];
    news.push(
      `${labels.length === 0 ? "Your change" : labels.length > NAMED ? `${String(labels.length)} things` : listWords(labels)} could not be put in place.`,
    );
  }
  // What somebody took away with the person's change in it, and an undo the Mate did not take
  // because somebody changed it since: told to that person alone, with nothing to bring back.
  // An undo the Mate did not take, somebody having changed the thing since: told to its maker; a
  // change of her own at another tab is hers, said as hers ("you changed it again").
  const since = clashes.filter((clash) => clash.kind === "since" && clash.lost.some(self));
  for (const file of new Set(since.map((clash) => clash.file)))
    for (const gone of [true, false])
      for (const here of byHand(
        since.filter((clash) => clash.file === file && (clash.gone === true) === gone),
      )) {
        const by = here.flatMap((clash) => clash.who);
        const [only] = here;
        news.push(
          notTakenBackLine({
            label: here.length === 1 ? only!.label : "",
            page: placeOf(file, nameOf),
            whose: by.some(self) ? "You" : names(by),
            gone,
            ...(here.length === 1 && only!.of === "words" && only!.tag !== undefined
              ? { line: only!.tag }
              : {}),
          }),
        );
      }
  // What somebody took away with the person's change in it, deleted (`gone`) or taken back by its
  // maker (`undone`): told to that person alone, nothing to bring back. Themself at another Mate
  // is "you" and that Mate.
  const away = clashes.filter(
    (clash) =>
      clash.anew !== true &&
      (clash.kind === "gone" || clash.kind === "undone") &&
      clash.lost.some(self),
  );
  for (const file of new Set(away.map((clash) => clash.file))) {
    // Said by whose hand it was: anybody else's in one line, hers by the Mate she did it at.
    // Herself at this Mate (another tab) is this same person: her own taking away is no loss,
    // and nothing is said of it, whatever else the file's note says.
    const hands = new Map<string | null, DesignClash[]>();
    for (const clash of away) {
      if (clash.file !== file) continue;
      const me = clash.who.find(self);
      if (me !== undefined && me.mate === mates.own) continue;
      const hand = me === undefined ? null : (me.mate ?? "");
      hands.set(hand, [...(hands.get(hand) ?? []), clash]);
    }
    for (const [hand, here] of hands) {
      const kinds = new Set(here.map((clash) => clash.kind));
      const did = kinds.size > 1 ? "removed" : kinds.has("gone") ? "deleted" : "took back";
      // Each thing by its name, as far as a sentence holds names; past that, how many.
      const labels = [
        ...new Set(thingsOf(here).map(({ label }) => named(label, placeOf(file, nameOf)))),
      ];
      const things = thingsOf(here).length;
      // Counted past what a sentence holds, and where things share a name: never fewer than went.
      const counted = things > NAMED || labels.length < things;
      const thing = counted ? countWords(things, "thing") : listWords(labels);
      // A whole page taken away with her change in it: the page by its name, as Bring it back says.
      const page = fileThing(file, nameOf);
      if (
        hand === null &&
        page !== null &&
        here.every(({ of, label }) => of === "all" && label === "")
      ) {
        news.push(
          `${names(here.flatMap((clash) => clash.who))} ${did} ${page}, with what you changed in it.`,
        );
        continue;
      }
      if (hand === null) {
        news.push(
          `${names(here.flatMap((clash) => clash.who))} ${did} ${thing}${counted ? " you changed." : ", which you changed."}`,
        );
        continue;
      }
      // At a Mate not known by name, elsewhere: never as if it were here.
      const other = hand === "" ? null : mates.nameOf(hand);
      news.push(
        `You ${did} ${thing}${other === null ? " elsewhere" : ` with ${other}`}, which you had changed here.`,
      );
    }
  }
  // What another person set otherwise after the person's own step on it: told to that person.
  const after = clashes.filter(
    (clash) => clash.kind === "both" && clash.after === true && clash.lost.some(self),
  );
  for (const file of new Set(after.map(fileOf)))
    for (const here of byHand(after.filter((clash) => fileOf(clash) === file)))
      news.push(
        `${names(here.flatMap((clash) => clash.who))} changed ${thingsWords(here, nameOf)} after you did.`,
      );
  const placed = clashes.filter(
    (clash) => (clash.kind === "both" && clash.after !== true) || clash.kind === "kept",
  );
  for (const file of new Set(placed.map(fileOf))) {
    const aside = asides.find((one) => one.file === file);
    // Each hand's own line; one offer a file, as its aside brings back the whole file.
    const said = byHand(placed.filter((clash) => fileOf(clash) === file)).flatMap((here) => {
      const { who: saved, lost: overruled } = here[0]!;
      // Told only to the one overruled: whose own word stands is not, and somebody else's clash
      // is no news to anybody else (History holds it).
      if (saved.some(self) || !overruled.some(self)) return [];
      const what = thingsWords(here, nameOf);
      // Nobody is named for what stands when it is the merged design's own (after "Bring it in").
      const merged = saved.length === 0;
      const who = merged ? "The merged design" : names(saved);
      // A line both wrote says both words: which of ten headings, and what each made of it.
      const both =
        !merged &&
        aside !== undefined &&
        here.every((clash) => clash.of === "words" || clash.of === "all")
          ? bothWords(aside)
          : null;
      return [
        {
          who,
          ...(here.every((clash) => clash.kind === "kept")
            ? removalWords(who, here, placeOf(file, nameOf))
            : {
                what,
                line:
                  both === null
                    ? `${who} changed ${what} as you did, and ${merged ? "it" : "theirs"} stands.`
                    : `${who} wrote “${short(both.theirs)}” · you wrote “${short(both.mine)}”`,
              }),
        },
      ];
    });
    const [first] = said;
    if (first === undefined) continue;
    if (said.length === 1) {
      mine.push({ file, ...first });
      continue;
    }
    const presses = new Set(said.map((one) => ("press" in one ? one.press : undefined)));
    const [press] = presses;
    mine.push({
      file,
      who: listWords([...new Set(said.map((one) => one.who))]),
      what: listWords(said.map((one) => one.what)),
      line: said.map((one) => one.line).join("\n"),
      ...(presses.size === 1 && press !== undefined ? { press } : {}),
    });
  }
  return { mine, news };
}
