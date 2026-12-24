/**
 * The notes a person writes on a change's pages while reviewing it on the canvas. They are the
 * change's, never a design's: kept by the change in this browser under the signed-in account, as a
 * composer's draft is, so a reload keeps them; "Ask ‹Mate›" sends the unsent ones as one message
 * about it. A sent note stays where it was put until the person takes it away: done once the page,
 * read again, shows its element changed. Nothing of them is written to a repository.
 */
import type { DesignPageElement } from "@t3tools/contracts";
import { oneOrMany } from "@t3tools/shared/listWords";
import * as Schema from "effect/Schema";
import { useMemo } from "react";
import { create } from "zustand";

import { storedStore } from "~/lib/storedState";

import { LIVE_SIZES } from "../app/livePage.logic";
import type { ReviewPage, ReviewSideName } from "./reviewPages.logic";
import { elementWords, inChangeWords, type InChange } from "./reviewRead.logic";

const ReviewDraft = Schema.Struct({
  id: Schema.String,
  /** The page it stands on (`ReviewPage.key`), which side of it and at which size. */
  page: Schema.String,
  side: Schema.Literals(["now", "change"]),
  size: Schema.Literals(["desktop", "phone"]),
  /** Where on the page, in its own pixels from its top left corner. */
  x: Schema.Number,
  y: Schema.Number,
  text: Schema.String,
});
/** A note not sent yet: what the person typed, kept as a draft is. */
type ReviewDraft = typeof ReviewDraft.Type;

export interface ReviewNote extends ReviewDraft {
  /**
   * Sent, with the element under it then, the one its being done is judged by (none on a page).
   * Kept in this visit only: the element is the Mate's browser's answer, never kept in the browser.
   */
  readonly sent?: { readonly element: DesignPageElement | null };
}

/** A change by its application and number: what its notes are kept by. */
export const reviewedChangeKey = (appId: string, number: number): string =>
  `${appId}#${String(number)}`;

interface ReviewNotesState {
  /** Each change's unsent notes, kept as drafts are. */
  readonly byChange: Readonly<Record<string, ReadonlyArray<ReviewDraft>>>;
  /** Each change's sent notes, in this visit. */
  readonly sentByChange: Readonly<Record<string, ReadonlyArray<ReviewNote>>>;
  readonly put: (change: string, note: ReviewDraft) => void;
  readonly write: (change: string, id: string, text: string) => void;
  readonly remove: (change: string, id: string) => void;
  /** Sent: each unsent note that says something is the message now, with its element then. */
  readonly sent: (
    change: string,
    elements: Readonly<Record<string, DesignPageElement | null>>,
  ) => void;
}

const NONE: ReadonlyArray<never> = [];

/** A record without `key` where `list` is empty, else with it. */
function withList<T>(
  record: Readonly<Record<string, ReadonlyArray<T>>>,
  key: string,
  list: ReadonlyArray<T>,
): Readonly<Record<string, ReadonlyArray<T>>> {
  const { [key]: _gone, ...rest } = record;
  return list.length === 0 ? rest : { ...rest, [key]: list };
}

export const useReviewNotes = create<ReviewNotesState>()(
  storedStore(
    "mate:review-notes",
    { byChange: Schema.Record(Schema.String, Schema.Array(ReviewDraft)) },
    (set) => {
      const drafts = (
        key: string,
        next: (notes: ReadonlyArray<ReviewDraft>) => ReadonlyArray<ReviewDraft>,
      ) =>
        set((state) => ({
          byChange: withList(state.byChange, key, next(state.byChange[key] ?? NONE)),
        }));
      return {
        byChange: {},
        sentByChange: {},
        put: (key, note) => drafts(key, (notes) => [...notes, note]),
        write: (key, id, text) =>
          drafts(key, (notes) => notes.map((note) => (note.id === id ? { ...note, text } : note))),
        remove: (key, id) =>
          set((state) => ({
            byChange: withList(
              state.byChange,
              key,
              (state.byChange[key] ?? NONE).filter((note) => note.id !== id),
            ),
            sentByChange: withList(
              state.sentByChange,
              key,
              (state.sentByChange[key] ?? NONE).filter((note) => note.id !== id),
            ),
          })),
        sent: (key, elements) =>
          set((state) => {
            const notes: ReadonlyArray<ReviewDraft> = state.byChange[key] ?? NONE;
            const going = notes.filter((note) => note.text.trim() !== "");
            return {
              byChange: withList(
                state.byChange,
                key,
                notes.filter((note) => note.text.trim() === ""),
              ),
              sentByChange: withList(state.sentByChange, key, [
                ...(state.sentByChange[key] ?? NONE),
                ...going.map((note) => ({ ...note, sent: { element: elements[note.id] ?? null } })),
              ]),
            };
          }),
      };
    },
  ),
);

/** A change's notes, sent and unsent, in the order they were put. */
export function useChangeNotes(change: string): ReadonlyArray<ReviewNote> {
  const drafts = useReviewNotes((state) => state.byChange[change] ?? NONE);
  const sent = useReviewNotes((state) => state.sentByChange[change] ?? NONE);
  return useMemo(
    () =>
      sent.length === 0
        ? drafts
        : [...sent, ...drafts].toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    [drafts, sent],
  );
}

/** The unsent notes that say something, in the order they are numbered in the message. */
export const writtenNotes = (notes: ReadonlyArray<ReviewNote>): ReadonlyArray<ReviewNote> =>
  notes.filter((note) => note.sent === undefined && note.text.trim() !== "");

/** What the canvas knows of a note's place: the element under it, where it stands in the change. */
export interface NotePlace {
  /** The element under it; null on a page its Mate's browser did not read as itself. */
  readonly element: DesignPageElement | null;
  readonly inChange: InChange;
}

const SIDE_WORDS: Readonly<Record<ReviewSideName, string>> = {
  now: "as it is now",
  change: "as this change makes it",
};

/**
 * The unsent notes as one message about the change, each a numbered item: the note's words first,
 * as the person wrote them, then where it stands for the Mate to find it: the page and its path,
 * which copy and at what width, the place on the page, and where known the element there and where
 * the change's own lines hold its words.
 */
export function notesMessage(input: {
  readonly number: number;
  readonly pages: ReadonlyArray<ReviewPage>;
  readonly notes: ReadonlyArray<ReviewNote>;
  readonly placeOf: (note: ReviewNote) => NotePlace;
}): string {
  const written = writtenNotes(input.notes);
  // Numbered as on the canvas, where the sent ones keep theirs.
  const items = written.map((note) => {
    const page = input.pages.find((each) => each.key === note.page);
    const { width } = LIVE_SIZES[note.size];
    const where = [
      page === undefined ? null : `${page.name} (${page.path})`,
      `${SIDE_WORDS[note.side]}${page === undefined ? "" : `, ${page[note.side].copy}`}`,
      `${String(width)} wide, at ${String(note.x)}, ${String(note.y)} from the page's top left`,
    ].filter((part) => part !== null);
    const { element, inChange } = input.placeOf(note);
    const on =
      element === null
        ? null
        : `on ${elementWords(element)} (\`${element.selector}\`)${
            inChange.kind === "in"
              ? `, ${note.side === "change" ? "added" : "removed"} by this change at ${inChangeWords(inChange)}`
              : inChange.kind === "not"
                ? ", whose words are in none of this change's lines"
                : ""
          }`;
    return `${String(input.notes.indexOf(note) + 1)}. ${note.text.trim()}\n   ${[...where, ...(on === null ? [] : [on])].join(" · ")}`;
  });
  const count = oneOrMany(written.length, "A note", `${String(written.length)} notes`);
  return `${count} on #${String(input.number)}, from its pages on the canvas:\n\n${items.join("\n")}`;
}
