/**
 * The notes a person writes on a change's pages while reviewing it on the canvas. They are the
 * change's, never a design's: kept here by the change until "Ask ‹Mate›" sends them all as one
 * message about it, and gone with that send. Nothing of them is written to a repository.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { create } from "zustand";

import { LIVE_SIZES } from "../app/livePage.logic";
import type { ReviewPage, ReviewSideName, ReviewSize } from "./reviewPages.logic";

export interface ReviewNote {
  readonly id: string;
  /** The page it stands on (`ReviewPage.key`), which side of it and at which size. */
  readonly page: string;
  readonly side: ReviewSideName;
  readonly size: ReviewSize;
  /** Where on the page, in its own pixels from its top left corner. */
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

/** A change by its application and number: what its notes are kept by. */
export const changeKey = (appId: string, number: number): string => `${appId}#${String(number)}`;

interface ReviewNotesState {
  readonly byChange: Readonly<Record<string, ReadonlyArray<ReviewNote>>>;
  readonly put: (change: string, note: ReviewNote) => void;
  readonly write: (change: string, id: string, text: string) => void;
  readonly remove: (change: string, id: string) => void;
  /** Sent: the change's notes are the message now. */
  readonly clear: (change: string) => void;
}

const NONE: ReadonlyArray<ReviewNote> = [];

export const useReviewNotes = create<ReviewNotesState>()((set) => {
  const change = (
    key: string,
    next: (notes: ReadonlyArray<ReviewNote>) => ReadonlyArray<ReviewNote>,
  ) =>
    set((state) => ({ byChange: { ...state.byChange, [key]: next(state.byChange[key] ?? NONE) } }));
  return {
    byChange: {},
    put: (key, note) => change(key, (notes) => [...notes, note]),
    write: (key, id, text) =>
      change(key, (notes) => notes.map((note) => (note.id === id ? { ...note, text } : note))),
    remove: (key, id) => change(key, (notes) => notes.filter((note) => note.id !== id)),
    clear: (key) => change(key, () => NONE),
  };
});

export const notesOf = (state: ReviewNotesState, change: string): ReadonlyArray<ReviewNote> =>
  state.byChange[change] ?? NONE;

/** The notes that say something, in the order they are numbered on the canvas and in the message. */
export const writtenNotes = (notes: ReadonlyArray<ReviewNote>): ReadonlyArray<ReviewNote> =>
  notes.filter((note) => note.text.trim() !== "");

const SIDE_WORDS: Readonly<Record<ReviewSideName, string>> = {
  now: "as it is now",
  change: "as this change makes it",
};

/**
 * Every note as one message about the change, each a numbered item: the note's words first, as the
 * person wrote them, then where it stands for the Mate to find it: the page and its path, which
 * copy and at what width, and the place on the page.
 */
export function notesMessage(input: {
  readonly number: number;
  readonly pages: ReadonlyArray<ReviewPage>;
  readonly notes: ReadonlyArray<ReviewNote>;
}): string {
  const written = writtenNotes(input.notes);
  const items = written.map((note, index) => {
    const page = input.pages.find((each) => each.key === note.page);
    const { width } = LIVE_SIZES[note.size];
    const where = [
      page === undefined ? null : `${page.name} (${page.path})`,
      `${SIDE_WORDS[note.side]}${page === undefined ? "" : `, ${page[note.side].copy}`}`,
      `${String(width)} wide, at ${String(note.x)}, ${String(note.y)} from the page's top left`,
    ].filter((part) => part !== null);
    return `${String(index + 1)}. ${note.text.trim()}\n   ${where.join(" · ")}`;
  });
  const count = oneOrMany(written.length, "A note", `${String(written.length)} notes`);
  return `${count} on #${String(input.number)}, from its pages on the canvas:\n\n${items.join("\n")}`;
}
