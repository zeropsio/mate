/** Stores a draft's pictures with it, so a reload brings them back with its words. */
import { useEffect } from "react";

import {
  type ComposerImageAttachment,
  type ComposerThreadTarget,
  persistableImageAttachments,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { readOncePerFile } from "@t3tools/client-runtime/zerops/composer/fileReads";
import { readFileAsDataUrl } from "../ChatView.logic";

/** A draft's image as its save for a reload reads it: each file once. */
export const readComposerFileDataUrl = readOncePerFile(readFileAsDataUrl);

export function usePersistedDraftImages(
  target: ComposerThreadTarget,
  images: ReadonlyArray<ComposerImageAttachment>,
): void {
  useEffect(() => {
    const drafts = useComposerDraftStore.getState();
    if (images.length === 0) {
      drafts.clearPersistedAttachments(target);
      return;
    }
    let cancelled = false;
    // In the draft's order, and only files not read before are read.
    void persistableImageAttachments(
      images,
      drafts.getComposerDraft(target)?.persistedAttachments ?? [],
      readComposerFileDataUrl,
    ).then((attachments) => {
      if (!cancelled) drafts.syncPersistedAttachments(target, attachments);
    });
    return () => {
      cancelled = true;
    };
  }, [images, target]);
}
