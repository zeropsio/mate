import { listSome, oneOrMany } from "@t3tools/shared/listWords";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useCallback, useEffect } from "react";

import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS, type ScopedThreadRef } from "@t3tools/contracts";

import { type ComposerTrigger, collapseExpandedComposerCursor } from "../../composer-logic";
import {
  type ComposerImageAttachment,
  type ComposerThreadTarget,
  type PersistedComposerImageAttachment,
  hydrateImagesFromPersisted,
  persistedPicture,
  useComposerDraftStore,
} from "../../composerDraftStore";
import type { DraftId } from "../../composerDraftId";
import { releaseAttachmentUpload } from "../../lib/attachmentUploadQueue";
import { composerAttachmentCount, stripInlineFilePlaceholders } from "../../lib/composerFiles";
import { compressImageForStash } from "../../lib/imageCompression";
import { INLINE_TERMINAL_CONTEXT_PLACEHOLDER } from "../../lib/terminalContext";
import {
  MAX_STASH_ENTRIES,
  usePromptStashStore,
  type PromptStashEntry,
} from "../../promptStashStore";
import { settleStashedImages } from "./stashedImages";
import type { ComposerPromptEditorHandle } from "../ComposerPromptEditor";
import { randomUUID } from "~/lib/utils";
import { noticeDoor } from "~/lib/notices";

/** The composer's prompt stash (⌘S): stash the draft with its pictures, restore or delete an entry (`ChatComposer`). */
export function useComposerStash({
  addComposerDraftImages,
  clearComposerDraftPromptAndImages,
  composerDraftTarget,
  composerEditorRef,
  composerImagesRef,
  draftWords,
  promptRef,
  setComposerCursor,
  setComposerDraftPrompt,
  setComposerTrigger,
  setIsStashMenuOpen,
  setStashPulse,
  stashInFlightRef,
  stashPulseKeyRef,
  stashPulseTimeoutRef,
}: {
  addComposerDraftImages: (
    threadRef: ComposerThreadTarget,
    images: ComposerImageAttachment[],
  ) => void;
  clearComposerDraftPromptAndImages: (threadRef: ComposerThreadTarget) => void;
  composerDraftTarget: ScopedThreadRef | DraftId;
  composerEditorRef: RefObject<ComposerPromptEditorHandle | null>;
  composerImagesRef: RefObject<ComposerImageAttachment[]>;
  draftWords: () => string;
  promptRef: RefObject<string>;
  setComposerCursor: (cursor: number) => void;
  setComposerDraftPrompt: (threadRef: ComposerThreadTarget, prompt: string) => void;
  setComposerTrigger: (candidate: ComposerTrigger | null) => void;
  setIsStashMenuOpen: Dispatch<SetStateAction<boolean>>;
  setStashPulse: Dispatch<SetStateAction<{ key: number; active: boolean }>>;
  stashInFlightRef: RefObject<Set<string>>;
  stashPulseKeyRef: RefObject<number>;
  stashPulseTimeoutRef: RefObject<number | null>;
}) {
  const stashEntryToQueue = usePromptStashStore((state) => state.stashEntry);
  const takeStashEntry = usePromptStashStore((state) => state.takeEntry);
  const restoreStashedEntry = usePromptStashStore((state) => state.restoreEntry);

  useEffect(() => {
    return () => {
      if (stashPulseTimeoutRef.current !== null) {
        window.clearTimeout(stashPulseTimeoutRef.current);
      }
    };
  }, []);

  /** Briefly highlight the badge so the save registers without a flourish. */
  const pulseStashBadge = useCallback(() => {
    stashPulseKeyRef.current += 1;
    setStashPulse({ key: stashPulseKeyRef.current, active: true });
    if (stashPulseTimeoutRef.current !== null) {
      window.clearTimeout(stashPulseTimeoutRef.current);
    }
    stashPulseTimeoutRef.current = window.setTimeout(() => {
      stashPulseTimeoutRef.current = null;
      setStashPulse((current) => ({ ...current, active: false }));
    }, 1200);
  }, []);

  const restoreStashEntry = useCallback(
    (entry: PromptStashEntry) => {
      // One step in the store: a double activation (click + Enter) can't restore twice, and what
      // the composer has no room for stays in the stash.
      const { images: heldImages, files: heldFiles } = useComposerDraftStore
        .getState()
        .getComposerDraft(composerDraftTarget) ?? {
        images: [],
        files: [],
      };
      const back = restoreStashedEntry(entry.id, {
        heldIds: new Set(heldImages.map((image) => image.id)),
        room: PROVIDER_SEND_TURN_MAX_ATTACHMENTS - composerAttachmentCount(heldImages, heldFiles),
        hydrate: hydrateImagesFromPersisted,
      });
      // Gone, or its pictures are still being saved, as its row says.
      if (back === null) return;
      if (!back.durable) {
        noticeDoor.add({
          type: "warning",
          title: "Restored prompt may reappear in the stash",
          description:
            "Browser storage rejected the update, so this entry could still be there after a reload.",
          data: { hideCopyButton: true },
        });
      }
      setIsStashMenuOpen(false);
      const { prompt: entryPrompt, images: restoredImages, stayed } = back;

      // The draft's own words: while a question is answered, `promptRef` holds the answer.
      const currentPrompt = draftWords();
      // An image-only stash must not append blank lines to whatever is
      // already in the composer.
      const nextPrompt =
        entryPrompt.length === 0
          ? currentPrompt
          : currentPrompt.trim().length
            ? `${currentPrompt.replace(/\s+$/, "")}\n\n${entryPrompt}`
            : entryPrompt;
      const promptChanged = nextPrompt !== currentPrompt;
      if (promptChanged) {
        promptRef.current = nextPrompt;
        setComposerDraftPrompt(composerDraftTarget, nextPrompt);
        setComposerCursor(collapseExpandedComposerCursor(nextPrompt, nextPrompt.length));
        setComposerTrigger(null);
      }
      if (restoredImages.length > 0) {
        addComposerDraftImages(composerDraftTarget, restoredImages);
      }

      // Deliberately no model/provider restore: the stash exists to carry a
      // prompt across threads and providers, so whatever the composer has
      // selected right now stays selected.

      if (stayed.length > 0) {
        noticeDoor.add({
          type: "warning",
          title: "Some images stayed in the stash",
          description: `The composer holds at most ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} attachments, so ${listSome(stayed)} ${oneOrMany(stayed.length, "is", "are")} still stashed.`,
        });
      }

      // Each cause gets its own sentence so "too large" is never blamed for a
      // file that actually failed to decode.
      const missingImageReasons: string[] = [];
      if (entry.droppedImageNames.length > 0) {
        missingImageReasons.push(
          `${entry.droppedImageNames.join(", ")} exceeded the stash size limit when this prompt was saved.`,
        );
      }
      if (entry.unreadableImageNames && entry.unreadableImageNames.length > 0) {
        missingImageReasons.push(
          `${entry.unreadableImageNames.join(", ")} could not be read when this prompt was saved.`,
        );
      }
      if (missingImageReasons.length > 0) {
        noticeDoor.add({
          type: "warning",
          title: "Some images were not restored",
          description: missingImageReasons.join(" "),
        });
      }

      // Only yank the caret to the end when text was actually inserted;
      // restoring images alone should leave the user where they were typing.
      if (promptChanged) {
        window.requestAnimationFrame(() => {
          composerEditorRef.current?.focusAtEnd();
        });
      }
    },
    [
      setComposerCursor,
      addComposerDraftImages,
      composerDraftTarget,
      draftWords,
      promptRef,
      setComposerDraftPrompt,
      setComposerTrigger,
      restoreStashedEntry,
    ],
  );

  const deleteStashEntry = useCallback(
    (entry: PromptStashEntry) => {
      const { durable } = takeStashEntry(entry.id);
      if (!durable) {
        noticeDoor.add({
          type: "warning",
          title: "Stash entry may come back",
          description:
            "Browser storage rejected the delete, so this prompt could reappear after a reload.",
          data: { hideCopyButton: true },
        });
      }
    },
    [takeStashEntry],
  );

  const stashCurrentPrompt = useCallback(async () => {
    // Terminal-context placeholders reference live sessions the stash can't
    // round-trip, so they are stripped from the stashed prompt.
    // Files stay in the composer too: the stash keeps words and pictures.
    const prompt = stripInlineFilePlaceholders(
      promptRef.current.split(INLINE_TERMINAL_CONTEXT_PLACEHOLDER).join(""),
    ).trim();
    const images = [...composerImagesRef.current];
    if (prompt.length === 0 && images.length === 0) {
      setIsStashMenuOpen((open) => !open);
      return;
    }
    // A repeat ⌘S on the *same* still-unencoded snapshot would stash it
    // twice. Guard on the snapshot itself rather than a bare boolean: once
    // the composer has been cleared the user can type something genuinely
    // new (or switch threads) while encoding continues, and that deserves its
    // own entry.
    const snapshotKey = `${String(composerDraftTarget)}\0${prompt}\0${images
      .map((image) => image.id)
      .join(",")}`;
    if (stashInFlightRef.current.has(snapshotKey)) return;
    stashInFlightRef.current.add(snapshotKey);

    const stashTarget = composerDraftTarget;
    const entryId = randomUUID();
    try {
      // Persist the text-only entry *first*, then clear. Ordering matters in
      // both directions: writing before clearing means a crash or closed tab
      // mid-encode still leaves the prompt recoverable, while clearing before
      // the async image work means edits typed during encoding are not wiped.
      // Images are appended to the stored entry as they finish encoding.
      const { evicted, written, durable } = stashEntryToQueue({
        id: entryId,
        createdAt: new Date().toISOString(),
        prompt,
        attachments: [],
        droppedImageNames: [],
        unreadableImageNames: [],
        pendingImageCount: images.length,
        pictureIds: images.map((image) => image.id),
      });

      // Clearing the composer is only safe once the write actually landed.
      // If it was rejected (quota) the store has already rolled itself back,
      // so leave the composer untouched rather than making it the second
      // casualty of a reload.
      if (!written) {
        noticeDoor.add({
          type: "error",
          title: "Could not stash this prompt",
          description:
            "Browser storage rejected the write, so the composer was left as-is. Free up site data and try again.",
          data: { hideCopyButton: true },
        });
        return;
      }
      // Written but only into the in-memory fallback (localStorage blocked):
      // the entry is visible and restorable this session, so proceed with the
      // clear, but say it won't survive a reload.
      if (!durable) {
        noticeDoor.add({
          type: "warning",
          title: "Stashed prompt will not survive a reload",
          description:
            "Browser storage is unavailable, so this stash is kept in memory only for this session.",
          data: { hideCopyButton: true },
        });
      }

      // Only the prompt and images are cleared — terminal/element contexts,
      // preview annotations, and review comments are not stashable, so
      // destroying them here would be unrecoverable.
      promptRef.current = "";
      clearComposerDraftPromptAndImages(stashTarget);
      for (const image of images) {
        releaseAttachmentUpload(image.id);
      }
      setComposerCursor(0);
      setComposerTrigger(null);
      pulseStashBadge();

      if (evicted) {
        noticeDoor.add({
          type: "warning",
          title: "Oldest stashed prompt discarded",
          description: `The stash holds ${MAX_STASH_ENTRIES} prompts; the oldest was removed to make room.`,
          data: { hideCopyButton: true },
        });
      }

      // Images are re-encoded for the stash rather than stored verbatim: the
      // composer allows up to 10MB per image, but localStorage gives the whole
      // origin ~5MB. Only the stashed copy shrinks; the live attachment (and
      // anything sent without stashing) keeps the original file.
      const candidateAttachments: PersistedComposerImageAttachment[] = [];
      for (const image of images) {
        const result = await compressImageForStash(image.file);
        if (!result.ok) continue;
        candidateAttachments.push({
          id: image.id,
          name: image.name,
          mimeType: result.image.mimeType,
          sizeBytes: result.image.sizeBytes,
          dataUrl: result.image.dataUrl,
          // The notes are words the person wrote: they travel with the picture.
          ...(image.picture ? { picture: persistedPicture(image.picture) } : {}),
        });
      }
      const { attached, returned } = settleStashedImages({
        entryId,
        target: stashTarget,
        images,
        candidates: candidateAttachments,
        durable,
      });
      if (returned.length > 0) {
        noticeDoor.add({
          type: "warning",
          title: "Some images stayed in the composer",
          description: `${listSome(returned.map(({ name }) => name))} could not be saved in the stash.`,
          data: { hideCopyButton: true },
        });
      }
      if (!attached && candidateAttachments.length > 0) {
        // The entry was restored in another tab or deleted before its images finished encoding,
        // so they have nowhere to land. Say so rather than letting them evaporate.
        const count = candidateAttachments.length;
        noticeDoor.add({
          type: "warning",
          title: "Stashed images did not attach",
          description: `That prompt was restored or deleted before ${count} image${oneOrMany(count, "", "s")} finished saving. Re-attach ${oneOrMany(count, "it", "them")} if you still need ${oneOrMany(count, "it", "them")}.`,
          data: { hideCopyButton: true },
        });
      }
    } finally {
      // Must clear on every path: a throw that left this set would wedge this
      // snapshot's ⌘S until the composer remounts.
      stashInFlightRef.current.delete(snapshotKey);
    }
  }, [
    clearComposerDraftPromptAndImages,
    setComposerTrigger,
    composerDraftTarget,
    composerImagesRef,
    promptRef,
    pulseStashBadge,
    stashEntryToQueue,
  ]);

  return { restoreStashEntry, deleteStashEntry, stashCurrentPrompt };
}
