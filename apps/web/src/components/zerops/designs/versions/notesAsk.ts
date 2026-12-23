/** What the composer gets to have the Mate answer every open note at once. */
import type { DesignNote } from "@t3tools/shared/design/model";
import { listWords } from "@t3tools/shared/listWords";

export function openNotesAsk(notes: ReadonlyArray<DesignNote>): string {
  const open = notes.filter((note) => !note.done && note.text.trim() !== "");
  return [
    `Do what the open notes in design.json ask: ${listWords(open.map((note) => note.id))}.`,
    "Answer each in its replies, and leave done to me.",
  ].join(" ");
}

/**
 * What the composer gets to try a note on a copy of its screen: the copy is the screen's next
 * version, so the screen itself stays as it is and the two stand side by side to keep one.
 */
export function noteOnCopyAsk(input: {
  readonly screen: string;
  readonly title: string;
  readonly copy: string;
}): string {
  return [
    `Do what this note asks on a copy: write ${input.copy} beside ${input.screen}, as it stands with the change,`,
    `titled "${input.title} · " and the change in two or three words. Leave ${input.screen} as it is,`,
    "and answer in the note's replies with the copy's name.",
  ].join(" ");
}
