/**
 * What a person is told of one file's happening, though two may know it: who deleted what of the
 * person's is the Mate's word (a `gone` or `undone` clash) and only the Mate's; the canvas's own
 * record of the person's work gives that line its press, the things matched by id, and tells
 * alone only what the Mate does not: a look or words of theirs somebody set otherwise after them,
 * a thing they deleted brought back. Heard in either order within a moment, then said.
 */
import type { BringBackOffer } from "../designSession";
import type { DesignSource } from "../source";
import { listWords } from "@t3tools/shared/listWords";

import { byHand, clashWords, names, takenWords } from "./clashLines";

type Clash = NonNullable<DesignSource["clashes"]>["list"][number];

export interface FileHeard {
  /**
   * What the Mate told of the person's in the file within the moment (`wentApart`'s `went`), every
   * event of it, in turn: one note of them all.
   */
  readonly mate: ReadonlyArray<Clash>;
  /** The canvas's own line of what was set otherwise, the things it names by id, and its press. */
  readonly canvas: {
    readonly line: string;
    readonly ids: ReadonlyArray<string>;
    readonly backable: boolean;
  } | null;
  /** The person's things the canvas saw deleted, by id, and whether bringing them back does that. */
  readonly back: { readonly ids: ReadonlyArray<string>; readonly backable: boolean } | null;
}

/** What is heard of a file so far, with what comes now. */
export const heardOf = (was: FileHeard | null, now: Partial<FileHeard>): FileHeard => ({
  mate: [...(was?.mate ?? []), ...(now.mate ?? [])],
  canvas: now.canvas ?? was?.canvas ?? null,
  back: now.back ?? was?.back ?? null,
});

/**
 * The notes said of a file, once: the Mate's line, with the canvas's press where the canvas holds
 * every thing it names to bring back; the canvas's own line where it tells another happening, a
 * look of a thing the Mate says was deleted being none.
 */
export function fileSaid({ mate, canvas, back }: FileHeard): ReadonlyArray<{
  readonly of: "mate" | "canvas";
  readonly press: boolean;
}> {
  const gone = new Set(mate.flatMap(({ id }) => (id === undefined ? [] : [id])));
  const pressed =
    mate.length > 0 &&
    back?.backable === true &&
    gone.size > 0 &&
    [...gone].every((id) => back.ids.includes(id));
  return [
    ...(mate.length === 0 ? [] : [{ of: "mate" as const, press: pressed }]),
    // One press a file: a second would take the first's place.
    ...(canvas === null || canvas.ids.some((id) => gone.has(id))
      ? []
      : [{ of: "canvas" as const, press: canvas.backable && !pressed }]),
  ];
}

/**
 * The Mate's note of a file, of all it told within the moment: one line a happening, and the
 * press's words where the canvas holds what went (`takenWords`); null where it says nothing to
 * this person.
 */
export function mateSaid(
  file: string,
  went: ReadonlyArray<Clash>,
  nameOf: (screen: string) => string,
  person: string | null,
  mates: Parameters<typeof clashWords>[4],
): {
  readonly line: string;
  readonly words: Omit<BringBackOffer, "id" | "change" | "line">;
} | null {
  const lines = clashWords(went, nameOf, person, [], mates).news;
  if (lines.length === 0) return null;
  const taken = takenWords(
    {
      file,
      met: went.flatMap(({ file: at, of, label, tag, id, kind }) =>
        kind === "both"
          ? [
              {
                file: at,
                of,
                label,
                kind,
                ...(tag === undefined ? {} : { tag }),
                ...(id === undefined ? {} : { id }),
              },
            ]
          : [],
      ),
      deleted: went.flatMap((clash) => (clash.kind === "both" ? [] : [clash.label])),
      broughtBack: [],
    },
    nameOf,
    // Every hand by its own name: one never stands for another's.
    listWords([...new Set(byHand(went).map((hand) => names(hand.flatMap((clash) => clash.who))))]),
  );
  // A file that is no thing of hers (`design.json`) is never said as one.
  if (taken === null) return null;
  const { line: _line, ...words } = taken;
  const deleted = deletedOf(went);
  return { line: lines.join("\n"), words: deleted === null ? words : { ...words, deleted } };
}

/**
 * What a note of a file's clashes tells was deleted, by id, where all it tells is deletions:
 * empty for the page deleted whole; null where it tells something else too, or a thing the Mate
 * named no id of.
 */
function deletedOf(went: ReadonlyArray<Clash>): ReadonlyArray<string> | null {
  const deletions = went.filter((clash) => clash.kind === "gone" || clash.kind === "undone");
  if (deletions.length === 0 || deletions.length < went.length) return null;
  if (deletions.length === 1 && deletions[0]!.of === "all") return [];
  const ids = deletions.flatMap((clash) => (clash.id === undefined ? [] : [clash.id]));
  return ids.length === deletions.length ? [...new Set(ids)] : null;
}

/**
 * The Mate's clashes that are this seat's to say: one that only took what the person did through
 * another of her Mates is that seat's, told by its own Mate there, never here as hers.
 */
export function ofSeat<
  C extends {
    readonly lost: ReadonlyArray<{
      readonly kind: string;
      readonly id: string;
      readonly mate?: string | undefined;
    }>;
  },
>(clashes: ReadonlyArray<C>, person: string | null, mate: string | null): ReadonlyArray<C> {
  const hers = (one: C["lost"][number]) => one.kind === "person" && one.id === person;
  const here = (one: C["lost"][number]) =>
    hers(one) && (one.mate === undefined || mate === null || one.mate === mate);
  return clashes.filter((clash) => clash.lost.some(here) || !clash.lost.some(hers));
}

/**
 * A file's clashes split: what of the person's went with another's deletion (`gone`, `undone`)
 * or was set otherwise after her (`after`), which waits a moment for what the canvas holds to
 * bring it back, and the rest (both at once, kept, since, unplaced), said as they come.
 */
export function wentApart<
  C extends {
    readonly kind: string;
    readonly after?: true;
    readonly anew?: true;
    readonly lost: ReadonlyArray<{ readonly kind: string; readonly id: string }>;
  },
>(
  clashes: ReadonlyArray<C>,
  person: string | null,
): { readonly went: ReadonlyArray<C>; readonly rest: ReadonlyArray<C> } {
  // A page written anew is said as such, never offered back as a thing went (`clashWords`).
  const went = clashes.filter(
    (clash) =>
      clash.anew !== true &&
      (clash.kind === "gone" || clash.kind === "undone" || clash.after === true) &&
      clash.lost.some((one) => one.kind === "person" && one.id === person),
  );
  return { went, rest: clashes.filter((clash) => !went.includes(clash)) };
}

/**
 * What one moment says of every file heard in it: each file's notes (`fileSaid`), a press made an
 * offer (one a file, as offers stand) where what brings it back is there, and every line of every
 * file in one note, so the line of one file never takes another's place.
 */
export function momentSaid(
  moment: ReadonlyMap<string, FileHeard>,
  words: {
    /** The Mate's line of a file (`mateSaid`); null where it says nothing to this person. */
    readonly mate: (file: string) => string | null;
    /** Whether the canvas holds what brings back the file's things: its own offer, or the Mate's line's. */
    readonly offers: (file: string, of: "mate" | "canvas") => boolean;
    /**
     * The pages whose going is offered back already, with her words written in them as they went
     * (`pageOffered`): that offer is the one line of it, and nothing more is said.
     */
    readonly offered?: ReadonlySet<string>;
  },
): {
  readonly offers: ReadonlyArray<{ readonly file: string; readonly of: "mate" | "canvas" }>;
  readonly note: string | null;
} {
  const offers: Array<{ readonly file: string; readonly of: "mate" | "canvas" }> = [];
  const lines: string[] = [];
  for (const [file, said] of moment) {
    if (words.offered?.has(file) === true) continue;
    const line = words.mate(file);
    for (const { of, press } of fileSaid(said)) {
      if (of === "mate" && line === null) continue;
      if (press && words.offers(file, of)) offers.push({ file, of });
      else lines.push(of === "canvas" ? said.canvas!.line : line!);
    }
  }
  return { offers, note: lines.length === 0 ? null : lines.join("\n") };
}

/** The pages a standing offer brings back whole, gone from the canvas as they are (`momentSaid`). */
export const pageOffered = (
  offers: ReadonlyArray<Pick<BringBackOffer, "change">>,
  files: ReadonlyMap<string, unknown>,
): ReadonlySet<string> =>
  new Set(
    offers.flatMap(({ change }) =>
      change.theirs === "" && !files.has(change.file) ? [change.file] : [],
    ),
  );
