import {
  type ComposerImageAttachment,
  type ComposerThreadTarget,
  type PersistedComposerImageAttachment,
  returnImagesToDraft,
} from "../../composerDraftStore";
import { stripInlinePicturePlaceholders } from "../../lib/composerPictures";
import { partitionStashAttachments, usePromptStashStore } from "../../promptStashStore";

/**
 * Ends the saving of a stashed prompt's pictures: those the stash can keep join its entry, the
 * others go back into the composer they left, while it has room. An entry that would hold nothing
 * then leaves the stash.
 */
export function settleStashedImages(input: {
  readonly entryId: string;
  readonly target: ComposerThreadTarget;
  readonly images: ReadonlyArray<ComposerImageAttachment>;
  /** The pictures the stash could make a copy of. */
  readonly candidates: ReadonlyArray<PersistedComposerImageAttachment>;
  /** The entry's words are in the browser's storage, so its pictures are to be there too. */
  readonly durable: boolean;
}): { readonly attached: boolean; readonly returned: ReadonlyArray<ComposerImageAttachment> } {
  const { entryId, target, images, candidates, durable } = input;
  const stash = usePromptStashStore.getState();
  let { kept } = partitionStashAttachments(candidates);
  const first = stash.finalizeEntryImages(entryId, {
    attachments: kept,
    droppedImageNames: [],
    unreadableImageNames: [],
  });
  if (!first.attached) return { attached: false, returned: [] };
  // Storage took the words and refused the pictures: they would be gone at the next read of it.
  if (durable && !first.durable) kept = [];

  const unstored = images.filter((image) => !kept.some(({ id }) => id === image.id));
  if (unstored.length === 0) return { attached: true, returned: [] };
  const returned = returnImagesToDraft(target, unstored);
  const lost = unstored.filter((image) => !returned.includes(image));
  stash.finalizeEntryImages(entryId, {
    attachments: kept,
    droppedImageNames: lost.map(({ name }) => name),
    unreadableImageNames: [],
  });
  const entry = usePromptStashStore.getState().entries.find(({ id }) => id === entryId);
  if (
    kept.length === 0 &&
    lost.length === 0 &&
    stripInlinePicturePlaceholders(entry?.prompt ?? "").trim().length === 0
  ) {
    stash.takeEntry(entryId);
  }
  return { attached: true, returned };
}
