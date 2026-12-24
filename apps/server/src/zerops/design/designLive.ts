/**
 * A design's changes on their fast way between the project's Mates, decided: what one write is as a
 * frame HQ takes, and what a file another Mate wrote is to this folder. Pure.
 *
 * Git stays the only record. A frame can be lost, late, doubled or out of order, so a file is taken
 * only where it plainly follows what stands here; anything else waits for the next save, which knows
 * the whole history.
 */
import type { DesignChangeFile } from "@t3tools/shared/mateLink";

/** HQ's bounds on one change (mate-hq `spec/mate-link.md`, "Design changes"): past them it ends the link. */
const FILES_AT_MOST = 64;
const PATH_AT_MOST = 256;
const TEXT_BYTES_AT_MOST = 49_152;
const NAME_AT_MOST = 120;
const DESIGN_AT_MOST = 100;
/** The most designs one Mate names as open. */
export const OPEN_AT_MOST = 16;

const encoder = new TextEncoder();
/** What a text costs in a frame. */
const costOf = (text: string) => encoder.encode(JSON.stringify(text)).length;

/**
 * What a Mate names as open while it shows the project's list: HQ says what moved only to a Mate
 * that names one. No design has this name (`isDesignName`).
 */
export const LIST_OPEN = ".list";

/** Whether HQ takes a design by this name; one it does not is never told live. */
export const isLiveName = (design: string): boolean =>
  design.length <= DESIGN_AT_MOST && !/[/\p{Cc}]/u.test(design);

/** One file as a write left it: `text` null removed it. */
export interface LiveWrite {
  readonly path: string;
  /** What it held before, by the name git gives contents; null: it was not there. */
  readonly before: string | null;
  readonly was: string | null;
  readonly text: string | null;
  readonly blob: string | null;
  readonly by: { readonly userId: string; readonly name: string } | null;
}

/**
 * One write's files as a frame carries them. `whole` false: a text did not fit, or the write holds
 * more than a frame may, so the design is pushed at once for the others to read there.
 */
export const liveFiles = (
  writes: ReadonlyArray<LiveWrite>,
): { readonly files: ReadonlyArray<DesignChangeFile>; readonly whole: boolean } => {
  if (writes.length > FILES_AT_MOST || writes.some(({ path }) => path.length > PATH_AT_MOST))
    return { files: [], whole: false };
  let room = TEXT_BYTES_AT_MOST;
  // The smallest texts first: one large screen goes by git, the small files beside it do not wait.
  const fits = new Set<LiveWrite>();
  for (const write of writes.toSorted((a, b) => costOf(a.text ?? "") - costOf(b.text ?? ""))) {
    room -= costOf(write.text ?? "");
    if (room < 0) break;
    fits.add(write);
  }
  return {
    whole: fits.size === writes.length,
    files: writes.map((write): DesignChangeFile => {
      const { path, before, text, blob, by } = write;
      return {
        path,
        ...(text === null || blob === null
          ? { content: null }
          : fits.has(write)
            ? { content: text, blob }
            : { blob }),
        ...(before === null ? {} : { base: before }),
        ...(by === null || by.name.trim() === ""
          ? {}
          : { by: { userId: by.userId, name: by.name.trim().slice(0, NAME_AT_MOST) } }),
      };
    }),
  };
};

export type LiveTake =
  /** It stands here already. */
  | "none"
  | "take"
  /** Both wrote it since the contents it was made from: put together where they do not meet. */
  | "join"
  /** It does not follow from what stands here: the next save settles it. */
  | "wait";

/** What a file another Mate wrote is to the one that stands here; contents by git's names, null for none. */
export const takeLive = (input: {
  readonly mine: string | null;
  readonly theirs: string | null;
  /** What theirs replaced. */
  readonly base: string | null;
  /**
   * What this file last got live from the same Mate, whose changes are taken in their order: where it
   * still stands, a frame between them was lost and theirs is the newer. Undefined: it got none.
   */
  readonly last: string | null | undefined;
}): LiveTake => {
  const { mine, theirs, base, last } = input;
  if (mine === theirs) return "none";
  if (mine === base || mine === last) return "take";
  // An edit against a removal, or two files made under one name, is the save's to settle.
  return mine === null || theirs === null || base === null ? "wait" : "join";
};

/**
 * Other Mates' live changes that no save holds yet, in one file: what they left in it (null:
 * removed), what stood before the first of them came, and when the last came.
 */
export interface OtherUnsaved {
  readonly id: string | null;
  readonly before: string | null;
  readonly at: number;
}

/**
 * What of other Mates' unsaved live changes this Mate holds out, files by git's names. A Mate never
 * saves what only another drew: a file that stands exactly as their change left it `waits`, and a
 * save holds what stood before it; past `within` it is `late` and goes back to that, to come again
 * with their own save. A file somebody here wrote on since is `drawnOn`: what they wrote is put on
 * what stood before the other's change, and that is what waits from then on.
 */
export const othersHeld = (input: {
  readonly folder: ReadonlyMap<string, string>;
  readonly others: ReadonlyMap<string, OtherUnsaved>;
  readonly now: number;
  readonly within: number;
}): {
  readonly waits: ReadonlyArray<string>;
  readonly late: ReadonlyArray<string>;
  readonly drawnOn: ReadonlyArray<string>;
} => {
  const waits = [...input.others].filter(
    ([file, { id, before }]) => (input.folder.get(file) ?? null) === id && before !== id,
  );
  return {
    waits: waits.map(([file]) => file),
    late: waits.flatMap(([file, { at }]) => (at + input.within <= input.now ? [file] : [])),
    // Both sides of the change stand as texts, and one stands here: an edit, never a removal.
    drawnOn: [...input.others].flatMap(([file, { id, before }]) => {
      const here = input.folder.get(file);
      return here !== undefined && here !== id && id !== null && before !== null && before !== id
        ? [file]
        : [];
    }),
  };
};
