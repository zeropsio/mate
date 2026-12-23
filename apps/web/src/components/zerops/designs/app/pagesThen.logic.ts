/**
 * What a reply shows of a design long after its turn: the pages as the turn left them, where the
 * design's saved history still holds them, never today's page under the words of then. A design's
 * files are its only record of a page, and its history its only record of how one stood.
 */

/** A saved sitting of a design's history, as far as a reply reads it (`DesignHistory.sittings`). */
export interface SavedSitting {
  readonly id: string;
  /** ISO time of its last save, and of its first. */
  readonly at: string;
  readonly from: string;
  readonly by: ReadonlyArray<{ readonly kind: string }>;
  /** What differs between the design before it and as it left it, by file. */
  readonly files: ReadonlyArray<string>;
}

/**
 * How long after a turn's end the Mate's own save of what the turn wrote last may come: a sitting
 * of the Mate's alone that begins within it is still the turn's.
 */
const SAVED_AFTER_MS = 60_000;

export type PagesThen =
  /** Nothing saved since the turn changed its pages: as they stand is as it left them. */
  | { readonly kind: "now" }
  /** They were changed since, and this saved state holds the design as the turn left it. */
  | { readonly kind: "state"; readonly id: string }
  /** They were changed since, and no saved state is from the turn: how they stood is not known. */
  | { readonly kind: "lost" };

/**
 * Where a turn's pages stand as it left them. `sittings` newest first, as the history gives them;
 * `endedAt` null for a turn that has not ended, whose pages are the ones that stand.
 */
export function pagesThen(input: {
  readonly endedAt: string | null;
  readonly sittings: ReadonlyArray<SavedSitting>;
  /** The files the turn drew, its theme among them where it wrote it. */
  readonly files: ReadonlyArray<string>;
}): PagesThen {
  const ended = input.endedAt === null ? Number.NaN : Date.parse(input.endedAt);
  if (!Number.isFinite(ended)) return { kind: "now" };
  const drawn = new Set(input.files);
  // A sitting that began after the turn ended is later work: a person's from its first save, the
  // Mate's own once the save of the turn's last write has had its time.
  const later = (sitting: SavedSitting) =>
    Date.parse(sitting.from) >
    ended + (sitting.by.every((hand) => hand.kind === "mate") ? SAVED_AFTER_MS : 0);
  const since = input.sittings.filter(later);
  if (!since.some((sitting) => sitting.files.some((file) => drawn.has(file))))
    return { kind: "now" };
  const then = input.sittings.find((sitting) => !later(sitting));
  return then === undefined ? { kind: "lost" } : { kind: "state", id: then.id };
}

/** A page's text with its title taken out: what a kept version and the page it became share. */
const untitled = (text: string) => text.replace(/<title>[\s\S]*?<\/title>/iu, "");

/**
 * Which of a turn's versions was kept since: the one whose drawing is the page's today (keeping
 * a version makes it the page, under the page's own title). Null where none is, or the page was
 * drawn on since.
 */
export function keptOf(input: {
  /** The versions as the turn left them, by file. */
  readonly versions: ReadonlyMap<string, string>;
  /** The page they are versions of, as it stands; null where it is gone. */
  readonly page: string | null;
}): string | null {
  if (input.page === null) return null;
  const stands = untitled(input.page);
  for (const [file, text] of input.versions) if (untitled(text) === stands) return file;
  return null;
}
