import { ForwardCompatibleArray, PROVIDER_SEND_TURN_MAX_ATTACHMENTS } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { create } from "zustand";

import { PersistedComposerImageAttachment } from "./composerDraftStore";
import { reconcileInlinePicturePlaceholders, restorePicturePlaces } from "./lib/composerPictures";
import { storedValue } from "./lib/storedState";
import {
  accountLocalStorage,
  onAccountLifetimeClose,
  onAccountLifetimeOpen,
} from "./zerops/accountLifetime";
import { foldDraftBranches } from "./zerops/draftStorage";

const PROMPT_STASH_STORAGE_KEY = "t3code:prompt-stash:v2";
/**
 * v1 bucketed entries into per-provider-instance queues and stored a model
 * selection with each prompt. The stash is provider-agnostic now, so the old
 * payload is deleted at startup rather than migrated — left behind it would
 * silently hold megabytes of the origin's ~5MB localStorage quota forever.
 */
const PROMPT_STASH_STORAGE_VERSION = 2;

export const MAX_STASH_ENTRIES = 20;
/**
 * Budget for an entry's serialized attachment payload. localStorage is a
 * ~5MB origin-wide quota shared with the composer draft store, so oversized
 * images are dropped (tracked in `droppedImageNames`) rather than persisted.
 *
 * Sized to hold two images at the per-image compression budget
 * (`MAX_STASH_IMAGE_DATA_URL_CHARS`) so a typical before/after screenshot
 * pair survives intact.
 */
const MAX_STASH_ENTRY_ATTACHMENT_CHARS = 2_700_000;

/**
 * A stashed prompt carries only what every provider can accept: text and
 * image attachments. Deliberately no provider instance or model selection —
 * the point of stashing is to move a prompt into a different thread or
 * provider, so restoring must never drag the old model choice along.
 */
const StashEntrySchema = Schema.Struct({
  id: Schema.String,
  createdAt: Schema.String,
  prompt: Schema.String,
  attachments: Schema.Array(PersistedComposerImageAttachment),
  /** Names of images that exceeded the attachment budget and were not saved. */
  droppedImageNames: Schema.Array(Schema.String),
  /**
   * Names of images that could not be decoded or re-encoded at all — a
   * distinct failure from exceeding the size budget, so the menu can explain
   * which actually happened. Optional: entries written before this field
   * existed decode without it.
   */
  unreadableImageNames: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * Images still being encoded when the entry was written. The entry is
   * persisted before its images so a crash mid-encode cannot lose the prompt;
   * this field lets the UI show "N images still saving" until
   * `finalizeEntryImages` lands, and flags entries orphaned by a reload.
   */
  pendingImageCount: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: PROVIDER_SEND_TURN_MAX_ATTACHMENTS })),
  ),
  /**
   * The pictures the prompt held, in the order they sat, saved or not: a
   * restore takes the place of each one that does not come back out of the
   * text. Optional: entries written before this field existed decode without
   * it.
   */
  pictureIds: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type PromptStashEntry = typeof StashEntrySchema.Type;

/**
 * What a stashed prompt brings back into a composer that holds the pictures
 * `heldIds` and has room for `room` more: the pictures, in the order they
 * sat, and its text with the place of every picture that does not come back
 * taken out, whether it was dropped when the prompt was stashed, is past the
 * room (`unrestored`), is held already, or cannot be read back.
 */
export function restoreStashedPictures<I extends { readonly id: string }>(
  entry: PromptStashEntry,
  input: {
    readonly heldIds: ReadonlySet<string>;
    readonly room: number;
    readonly hydrate: (attachments: PersistedComposerImageAttachment[]) => I[];
  },
): { prompt: string; images: I[]; unrestored: PersistedComposerImageAttachment[] } {
  const ordered = restorePicturePlaces(
    entry.prompt,
    entry.pictureIds,
    entry.attachments.filter((attachment) => !input.heldIds.has(attachment.id)),
  ).attachments;
  const room = Math.max(0, input.room);
  const images = input.hydrate(ordered.slice(0, room));
  return {
    prompt:
      entry.pictureIds === undefined
        ? reconcileInlinePicturePlaceholders(entry.prompt, images.length)
        : restorePicturePlaces(entry.prompt, entry.pictureIds, images).prompt,
    images,
    unrestored: ordered.slice(room),
  };
}

/** What stays of an entry whose words are back in a composer and these pictures are not. */
const leftover = (
  entry: PromptStashEntry,
  attachments: ReadonlyArray<PersistedComposerImageAttachment>,
): PromptStashEntry => ({
  id: entry.id,
  createdAt: entry.createdAt,
  prompt: reconcileInlinePicturePlaceholders("", attachments.length),
  attachments,
  droppedImageNames: [],
  pictureIds: attachments.map(({ id }) => id),
});

const RawStashEntries = Schema.Array(Schema.Unknown);
const RawStashEntry: Schema.Codec<PromptStashEntry, unknown> = StashEntrySchema;
const IndexedStashEntry = Schema.Struct({ index: Schema.Int, entry: RawStashEntry });
const StashQueueProjection = Schema.Struct({
  raw: RawStashEntries,
  readable: ForwardCompatibleArray(IndexedStashEntry),
});
const StashQueue = RawStashEntries.pipe(
  Schema.decodeTo(
    StashQueueProjection,
    SchemaTransformation.transform<
      typeof StashQueueProjection.Encoded,
      typeof RawStashEntries.Type
    >({
      decode: (raw) => ({ raw, readable: raw.map((entry, index) => ({ index, entry })) }),
      encode: ({ raw }) => raw,
    }),
  ),
);
const storedStash = storedValue(
  PROMPT_STASH_STORAGE_KEY,
  Schema.NullOr(Schema.Struct({ state: Schema.Struct({ entries: StashQueue }) })),
  null,
);

interface StashSlot {
  readonly raw: unknown;
  readonly entry?: PromptStashEntry;
}

const offeredEntries = (slots: ReadonlyArray<StashSlot>) =>
  slots.flatMap(({ entry }) => (entry ? [entry] : []));

const newSlot = (entry: PromptStashEntry): StashSlot => ({ raw: entry, entry });

/**
 * `pendingImageCount` only has meaning within the session that wrote it: the
 * encode loop that would clear it does not survive a reload. Any entry that
 * comes back from storage still pending was orphaned by a closed tab or a
 * crash mid-encode, so the count is settled here — otherwise the entry would
 * be stuck showing "saving…" and refuse to restore forever.
 *
 * The images are genuinely gone (they were never written), so they are
 * recorded as unreadable to keep the prompt itself restorable.
 */
function settlePendingImages(
  entry: PromptStashEntry,
  encodingHere: ReadonlySet<string>,
): PromptStashEntry {
  if (!entry.pendingImageCount || encodingHere.has(entry.id)) return entry;
  return {
    ...entry,
    pendingImageCount: 0,
    unreadableImageNames: [
      ...(entry.unreadableImageNames ?? []),
      ...Array.from(
        { length: entry.pendingImageCount },
        (_, index) => `image ${index + 1} (not saved before reload)`,
      ),
    ],
  };
}

/**
 * Splits candidate attachments into a persistable set within the entry
 * budget plus the names of any that had to be dropped. Attachments are
 * admitted in order so the earliest-added images win.
 */
export function partitionStashAttachments(
  attachments: ReadonlyArray<PersistedComposerImageAttachment>,
): {
  kept: PersistedComposerImageAttachment[];
  droppedNames: string[];
} {
  const kept: PersistedComposerImageAttachment[] = [];
  const droppedNames: string[] = [];
  let usedChars = 0;
  for (const attachment of attachments) {
    if (usedChars + attachment.dataUrl.length > MAX_STASH_ENTRY_ATTACHMENT_CHARS) {
      droppedNames.push(attachment.name);
      continue;
    }
    usedChars += attachment.dataUrl.length;
    kept.push(attachment);
  }
  return { kept, droppedNames };
}

/**
 * Reading the `localStorage` property itself can throw `SecurityError` when
 * storage is blocked by policy or the page is a sandboxed iframe — so the
 * access has to be guarded, not just the get/set calls on it. Otherwise
 * importing this module would crash the app at load.
 *
 * `durable` is false for the in-memory fallback: writes there "succeed" but
 * vanish on reload, and callers clear the composer on the strength of a
 * successful stash, so they must be told the difference.
 */
const storageIsDurable = (() => {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
})();

/**
 * Persists the queue, immediately rather than debounced. Stashing is a
 * deliberate, infrequent keystroke — not a per-character autosave — so there
 * is nothing to coalesce, and the caller clears the composer on the strength
 * of this write landing, which a debounce timer cannot honestly report.
 *
 * Returns whether the write will survive a reload: false on a quota rejection
 * or when only the in-memory fallback is available.
 */
function persistEntries(slots: ReadonlyArray<StashSlot>): {
  /** The write succeeded (possibly only into the in-memory fallback). */
  written: boolean;
  /** The write will survive a reload. */
  durable: boolean;
} {
  if (!storageIsDurable) return { written: true, durable: false };
  try {
    const written = accountLocalStorage.setItem(
      PROMPT_STASH_STORAGE_KEY,
      JSON.stringify({
        version: PROMPT_STASH_STORAGE_VERSION,
        state: { entries: slots.map(({ raw }) => raw) },
      }),
    );
    return { written, durable: written };
  } catch (error) {
    console.error("[PROMPT-STASH] Could not persist stash (storage quota?).", error);
    return { written: false, durable: false };
  }
}

/**
 * Every change starts from the stored queue. The index pairs each readable entry with its raw
 * value even if an unreadable entry has the same id. Settling images affects the view alone.
 */
function currentEntries(local: ReadonlyArray<PromptStashEntry>): StashSlot[] {
  const stored = storageIsDurable ? storedStash.read() : null;
  if (stored === null) return local.map(newSlot);
  const { raw, readable } = stored.state.entries;
  const slots: StashSlot[] = raw.map((value) => ({ raw: value }));
  const encodingHere = new Set(
    local.filter((entry) => entry.pendingImageCount).map((entry) => entry.id),
  );
  for (const { index, entry } of readable) {
    slots[index] = { raw: raw[index], entry: settlePendingImages(entry, encodingHere) };
  }
  return slots;
}

interface PromptStashStoreState {
  entries: ReadonlyArray<PromptStashEntry>;
  /**
   * Prepends an entry to the queue, evicting the oldest entry past the cap.
   * Returns the evicted entry (for messaging) if any.
   */
  stashEntry: (entry: PromptStashEntry) => {
    evicted: PromptStashEntry | null;
    /** False when the write failed outright (e.g. quota); nothing was kept. */
    written: boolean;
    /**
     * False when the write will not survive a reload: either it failed, or it
     * landed only in the in-memory fallback because localStorage is blocked.
     */
    durable: boolean;
  };
  /**
   * Removes and returns an entry from the queue (restore + delete).
   * `durable` is false when the removal could not be persisted, meaning a
   * reload would resurrect the entry.
   */
  takeEntry: (entryId: string) => { entry: PromptStashEntry | null; durable: boolean };
  /**
   * Brings an entry back into a composer with room for `room` more pictures: what fits leaves the
   * stash, and the pictures that do not stay in it as an entry in the same place. Null, and the
   * stash unchanged, for an entry that is gone or still saves its pictures here.
   */
  restoreEntry: <I extends { readonly id: string }>(
    entryId: string,
    composer: {
      readonly heldIds: ReadonlySet<string>;
      readonly room: number;
      readonly hydrate: (attachments: PersistedComposerImageAttachment[]) => I[];
    },
  ) => {
    readonly entry: PromptStashEntry;
    readonly prompt: string;
    readonly images: I[];
    /** The names of the pictures that stay in the stash. */
    readonly stayed: string[];
    readonly durable: boolean;
  } | null;
  /**
   * Attaches the encoded images to an entry written earlier by `stashEntry`,
   * clearing its pending count. Returns attached=false when the entry is gone
   * (restored or deleted while encoding was still running) so the caller can
   * tell the user their images did not make it.
   */
  finalizeEntryImages: (
    entryId: string,
    images: {
      attachments: ReadonlyArray<PersistedComposerImageAttachment>;
      droppedImageNames: ReadonlyArray<string>;
      unreadableImageNames: ReadonlyArray<string>;
    },
  ) => { attached: boolean; durable: boolean };
}

export const usePromptStashStore = create<PromptStashStoreState>()((set, get) => ({
  entries: [],
  stashEntry: (entry) => {
    const nextEntries = [newSlot(entry), ...currentEntries(get().entries)];
    let evicted: PromptStashEntry | null = null;
    if (offeredEntries(nextEntries).length > MAX_STASH_ENTRIES) {
      const oldest = nextEntries.findLastIndex((slot) => slot.entry !== undefined);
      const [removed] = nextEntries.splice(oldest, 1);
      evicted = removed?.entry ?? null;
    }
    const { written, durable } = persistEntries(nextEntries);
    // A rejected write must not leave the entry visible either: the caller
    // keeps the composer intact on failure, so a stashed copy would
    // duplicate the prompt. Eviction likewise only sticks on success.
    if (!written) {
      return { evicted: null, written: false, durable: false };
    }
    set(() => ({ entries: offeredEntries(nextEntries) }));
    return { evicted, written: true, durable };
  },
  takeEntry: (entryId) => {
    const entries = currentEntries(get().entries);
    const entry = entries.find((slot) => slot.entry?.id === entryId)?.entry ?? null;
    if (!entry) return { entry: null, durable: true };
    const nextEntries = entries.filter((slot) => slot.entry?.id !== entryId);
    const { durable } = persistEntries(nextEntries);
    set(() => ({ entries: offeredEntries(nextEntries) }));
    return { entry, durable };
  },
  restoreEntry: (entryId, composer) => {
    const entries = currentEntries(get().entries);
    const index = entries.findIndex((slot) => slot.entry?.id === entryId);
    const entry = entries[index]?.entry;
    if (!entry || entry.pendingImageCount) return null;
    const { prompt, images, unrestored } = restoreStashedPictures(entry, composer);
    entries.splice(
      index,
      1,
      ...(unrestored.length === 0 ? [] : [newSlot(leftover(entry, unrestored))]),
    );
    const { durable } = persistEntries(entries);
    set(() => ({ entries: offeredEntries(entries) }));
    return { entry, prompt, images, stayed: unrestored.map(({ name }) => name), durable };
  },
  finalizeEntryImages: (entryId, images) => {
    const entries = currentEntries(get().entries);
    const index = entries.findIndex((slot) => slot.entry?.id === entryId);
    const existing = entries[index]?.entry;
    // Restored or deleted mid-encode: nothing to attach to.
    if (!existing) return { attached: false, durable: true };
    entries[index] = newSlot({
      ...existing,
      attachments: images.attachments,
      droppedImageNames: images.droppedImageNames,
      unreadableImageNames: images.unreadableImageNames,
      pendingImageCount: 0,
    });
    const { durable } = persistEntries(entries);
    set(() => ({ entries: offeredEntries(entries) }));
    return { attached: true, durable };
  },
}));

onAccountLifetimeOpen(() => {
  if (storageIsDurable) {
    foldDraftBranches(accountLocalStorage, PROMPT_STASH_STORAGE_KEY, (value) =>
      accountLocalStorage.setItem(PROMPT_STASH_STORAGE_KEY, value),
    );
  }
  usePromptStashStore.setState({ entries: offeredEntries(currentEntries([])) });
});
onAccountLifetimeClose(() => {
  usePromptStashStore.setState({ entries: [] });
});
