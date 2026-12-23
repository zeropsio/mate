/**
 * What this person last saw of a design, kept as the app keeps a conversation's last visit
 * (`useUiStateStore`'s visits, this browser, their account): the newest word of each note they read,
 * so a note or a reply since is unread, and when they last had the design open, so what changed
 * while they were away is said once on their return. A visit only moves forward.
 */
import { useUiStateStore } from "~/uiStateStore";

const noteKey = (path: string, note: string) => `design-note:${path}:${note}`;
const designKey = (path: string) => `design:${path}`;

/** The newest word of a note this person read; undefined for none. */
export function useNoteReadAt(path: string, note: string): string | undefined {
  return useUiStateStore((state) => state.threadLastVisitedAtById[noteKey(path, note)]);
}

export function markNoteRead(path: string, note: string, at: string): void {
  useUiStateStore.getState().markThreadVisited(noteKey(path, note), at);
}

/** When this person last left the design; undefined before their first visit ended. */
export function useDesignVisitedAt(path: string): string | undefined {
  return useUiStateStore((state) => state.threadLastVisitedAtById[designKey(path)]);
}

export function markDesignVisited(path: string, at: string): void {
  useUiStateStore.getState().markThreadVisited(designKey(path), at);
}

/** The time of a note's newest word, who said it, and as whom. */
export function noteNewest(note: {
  readonly at: string;
  readonly by: string;
  readonly who?: { readonly kind: string; readonly id: string } | undefined;
  readonly replies: ReadonlyArray<{
    readonly at: string;
    readonly by: string;
    readonly who?: { readonly kind: string; readonly id: string } | undefined;
  }>;
}) {
  const last = note.replies.at(-1);
  return last === undefined
    ? { at: note.at, by: note.by, who: note.who }
    : { at: last.at, by: last.by, who: last.who };
}
