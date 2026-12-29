import { fileTextRevision } from "@t3tools/shared/fileTextRevision";

/**
 * Text typed in this page that the Mate has not confirmed, and what its saves may replace. A draft
 * is `typing` while it saves on its own, `changed` once a save found other text in the file (it is
 * kept and saved no more until the person chooses), and `keeping` while the save the person chose
 * replaces whatever the file holds.
 */
export interface FileDraft {
  readonly contents: string;
  /**
   * `fileTextRevision` of each text a save may replace, oldest first: the one the draft was typed
   * over (or its last confirmed save), then each sent since, which may have landed.
   */
  readonly typedOver: ReadonlyArray<string>;
  readonly state: "typing" | "changed" | "keeping";
}

/** The person typed `contents`; `shown` is the text on screen, which a first edit was typed over. */
export function typedDraft(draft: FileDraft | null, contents: string, shown: string): FileDraft {
  return draft === null
    ? { contents, typedOver: [fileTextRevision(shown)], state: "typing" }
    : { ...draft, contents };
}

/** A save of `sent` leaves: the next one may replace it, whether or not its answer comes. */
export function sentDraft(draft: FileDraft, sent: string): FileDraft {
  const revision = fileTextRevision(sent);
  return draft.typedOver.includes(revision)
    ? draft
    : { ...draft, typedOver: [...draft.typedOver, revision] };
}

/**
 * The Mate confirmed `saved`: the draft is done, or typed on and replaces what the save wrote or
 * what a save sent after it did.
 */
export function savedDraft(draft: FileDraft | null, saved: string): FileDraft | null {
  if (draft === null || draft.contents === saved) return null;
  const revision = fileTextRevision(saved);
  const from = draft.typedOver.indexOf(revision);
  const typedOver = from < 0 ? [revision] : draft.typedOver.slice(from);
  return { ...draft, typedOver, state: "typing" };
}

/** The person chose their text over the file's, or over its removal: the next save writes it. */
export function keptDraft(draft: FileDraft | null): FileDraft | null {
  return draft === null || draft.state === "keeping" ? null : { ...draft, state: "keeping" };
}

const CHANGED_ON_DISK = "ProjectWriteFileError:changed_on_disk";

/** The draft after its save failed with `fault` (`null`: it was stopped, unsent). */
export function afterFailedSave(
  draft: FileDraft,
  fault: { readonly code?: string | undefined } | null,
): FileDraft {
  if (fault?.code === CHANGED_ON_DISK) return { ...draft, state: "changed" };
  // The save the person chose ended unsaved, so they choose again.
  return draft.state === "keeping" ? { ...draft, state: "changed" } : draft;
}
