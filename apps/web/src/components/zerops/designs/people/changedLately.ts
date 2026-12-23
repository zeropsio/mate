/**
 * Who else changed the design a moment ago, from its last save alone: what a person learns of
 * somebody else on the design when the rooms are off. It says only what the saves know, a change
 * and its time, never that they are here or looking.
 */
import { countWords, oneOrMany } from "@t3tools/shared/listWords";

/** One of the hands of a save, as the design's save state names them. */
export interface SaveHand {
  readonly kind: "person" | "mate";
  readonly id: string;
  readonly name: string;
}

/** How long a save by somebody else is said: past it, nobody is changing it now. */
export const LATELY_MS = 3 * 60_000;

/**
 * The people other than the viewer whose save is the design's last, within `LATELY_MS`, each with
 * how long ago in the person's words; those the room shows already are left out.
 */
export function changedLately(input: {
  readonly save: { readonly at: string | null; readonly by: ReadonlyArray<SaveHand> } | null;
  readonly viewer: string | null;
  /** People the room shows here now: they need no word from the saves. */
  readonly here: ReadonlySet<string>;
  readonly now: number;
}): ReadonlyArray<{ readonly id: string; readonly name: string; readonly words: string }> {
  const { save, viewer, here, now } = input;
  if (save === null || save.at === null) return [];
  const ago = now - Date.parse(save.at);
  if (!Number.isFinite(ago) || ago < -60_000 || ago > LATELY_MS) return [];
  const minutes = Math.max(0, Math.floor(ago / 60_000));
  const when =
    minutes === 0
      ? "just now"
      : oneOrMany(minutes, "a minute ago", `${countWords(minutes, "minute")} ago`);
  return save.by
    .filter((hand) => hand.kind === "person" && hand.id !== viewer && !here.has(hand.id))
    .map((hand) => ({ id: hand.id, name: hand.name, words: `${hand.name} changed this ${when}` }));
}
