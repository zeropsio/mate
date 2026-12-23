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
