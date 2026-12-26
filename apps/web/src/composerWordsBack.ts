/**
 * Words that go back to a composer (`engineWordsBack`): a message this tab took back (Take it back,
 * or the Stop that takes back the words still waiting) and a send admission refused. From the
 * moment the engine says so they are their conversation's draft's, whichever view is shown: the
 * words are written there at once, aimed where the newest message taken back was aimed, each
 * picture and file standing as its label (`[Picture n]`, `[File n]`). Its bytes, read again
 * from the Mate that holds them (`WordsBackReads`), replace that label in that draft when they
 * arrive; one never read keeps its label, and one whose label the person took out stays out. A
 * send of that conversation, typed or requested, waits while they are read
 * (`useWordsBackReading`). A refused message held as a bubble of its own (`refusedSends`) reads
 * them the same way, into itself.
 *
 * @module composerWordsBack
 */
import { ForwardCompatibleRecord, type EnvironmentId } from "@t3tools/contracts";
import type { MateImageRead } from "@t3tools/client-runtime/data";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import {
  fileLabel,
  messageFiles,
  messagePictures,
  PICTURE_EMPTY_NOTE,
  pictureLabel,
  splitPictureText,
} from "@t3tools/shared/composerPictures";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import {
  composerTargetKey,
  type ComposerImageAttachment,
  type ComposerThreadTarget,
  useComposerDraftStore,
} from "./composerDraftStore";
import { INLINE_FILE_PLACEHOLDER, type ComposerFileAttachment } from "./lib/composerFiles";
import {
  fullPictureCrop,
  INLINE_PICTURE_PLACEHOLDER,
  type ComposerPicture,
} from "./lib/composerPictures";
import { storedValue, withNewest } from "./lib/storedState";
import { randomUUID } from "./lib/utils";
import { useQueuedMessageStore } from "./queuedMessageStore";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

/** A message going back: its words and what it carried. */
export type WordsBackMessage = Pick<EngineWordsBack, "text" | "attachments" | "forBoard">;

/**
 * The draft's words with `/board` put back in front where a Board message comes back alone into an
 * empty draft: its send applies to the whole draft, so it never goes onto words held there or
 * onto another message coming back with it. A picture first keeps its label on a line of its own.
 */
export function withBoardBack(
  held: string,
  messages: ReadonlyArray<WordsBackMessage>,
  words: string,
): string {
  const alone = held.trim().length === 0 && messages.length === 1 && messages[0]?.forBoard === true;
  if (!alone || words.length === 0) return words;
  return words.startsWith("[") ? `/board\n${words}` : `/board ${words}`;
}

/** Where a stored picture or file is read again from its Mate. */
export interface StoredAttachment {
  readonly name: string;
  readonly mimeType: string;
  readonly resource: {
    readonly _tag: "attachment";
    readonly attachmentId: string;
    readonly fileName: string;
    readonly mimeType: string;
    readonly occurrenceId?: string;
  };
}

/**
 * A picture or file a message going back carried, to be read again and attached anew (a stored
 * attachment is its message's; a send claims only fresh uploads). `n` numbers its label among
 * its kind's in the draft; a picture's kept original comes back as the source it was cut from.
 */
export interface AttachmentBack extends StoredAttachment {
  readonly kind: "picture" | "file";
  readonly n: number;
  readonly original?: StoredAttachment;
}

function storedOf(attachment: {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly asset?: { readonly id: string };
}): StoredAttachment {
  return {
    name: attachment.name,
    mimeType: attachment.mimeType,
    resource: {
      _tag: "attachment",
      attachmentId: attachment.id,
      fileName: attachment.name,
      mimeType: attachment.mimeType,
      ...(attachment.asset === undefined ? {} : { occurrenceId: attachment.asset.id }),
    },
  };
}

/**
 * The draft's words for messages going back, oldest first, and what they carried: each picture
 * and file stands as its label where the send wrote it, numbered after `after` (labels still
 * coming back in that draft), a file the message never placed on a line of its own after its
 * words; a picture's notes stay as words.
 */
export function draftWordsBack(
  messages: ReadonlyArray<WordsBackMessage>,
  after: { readonly pictures: number; readonly files: number },
): { readonly words: string; readonly attachments: ReadonlyArray<AttachmentBack> } {
  let pictureN = after.pictures;
  let fileN = after.files;
  const attachments: AttachmentBack[] = [];
  const words = messages
    .map((message) => {
      const known = message.attachments.flatMap((attachment) =>
        attachment.type === "image" || attachment.type === "file" ? [attachment] : [],
      );
      const pictures = messagePictures(message.text, known);
      const files = messageFiles(message.text, known);
      const labelled = new Set<(typeof files)[number]>();
      const fileBack = (file: (typeof files)[number]) => {
        labelled.add(file);
        fileN += 1;
        attachments.push({ kind: "file", n: fileN, ...storedOf(file.file) });
        return fileLabel(fileN);
      };
      const lines = splitPictureText(message.text, pictures.length).flatMap((segment) => {
        const notes =
          segment.kind === "picture"
            ? segment.notes.filter((note) => note !== PICTURE_EMPTY_NOTE)
            : [];
        if (segment.kind === "picture") {
          const picture = pictures[segment.n - 1];
          if (picture === undefined) return notes;
          pictureN += 1;
          attachments.push({
            kind: "picture",
            n: pictureN,
            ...storedOf(picture.image),
            ...(picture.original === null ? {} : { original: storedOf(picture.original) }),
          });
          return [pictureLabel(pictureN), ...notes];
        }
        return segment.text.split("\n").map((line) => {
          const file = files.find(
            (entry) => entry.placed && !labelled.has(entry) && fileLabel(entry.n) === line,
          );
          return file === undefined ? line : fileBack(file);
        });
      });
      const unplaced = files.filter((file) => !labelled.has(file)).map(fileBack);
      return [...lines, ...unplaced].join("\n").trim();
    })
    .filter((text) => text.length > 0)
    .join("\n\n");
  return { words, attachments };
}

/**
 * `prompt` with `label`'s line made the place of what it stood for, and that place's index among
 * its kind's places; null when no line is the label any more.
 */
function placeOfLabel(
  prompt: string,
  label: string,
  placeholder: string,
): { readonly prompt: string; readonly index: number } | null {
  const lines = prompt.split("\n");
  const at = lines.indexOf(label);
  if (at < 0) return null;
  const before = lines.slice(0, at).join("\n");
  lines[at] = placeholder;
  return { prompt: lines.join("\n"), index: before.split(placeholder).length - 1 };
}

/** The held message (`QueuedComposerMessage`) a read goes back to, where that is no draft. */
export interface HeldPlace {
  readonly threadKey: string;
  readonly id: string;
}

/** A read of one attachment going back, for the draft or the held message it goes back to. */
export interface WordsBackRead extends AttachmentBack {
  readonly id: string;
  readonly held?: HeldPlace;
  readonly target: ComposerThreadTarget;
  readonly targetKey: string;
  readonly environmentId: EnvironmentId;
}

/** The reads under way, whichever view is shown: `WordsBackReads` runs each. */
export const useWordsBackReadStore = create<{ readonly reads: ReadonlyArray<WordsBackRead> }>(
  () => ({ reads: [] }),
);

/** Whether pictures or files are still coming back into this draft: its sends wait for them. */
export function wordsBackReading(
  reads: ReadonlyArray<WordsBackRead>,
  target: ComposerThreadTarget | null,
): boolean {
  const key = target === null ? null : composerTargetKey(target);
  return reads.some((read) => read.targetKey === key);
}

/** `wordsBackReading` as a view reads it. */
export function useWordsBackReading(target: ComposerThreadTarget | null): boolean {
  return useWordsBackReadStore((state) => wordsBackReading(state.reads, target));
}

/** Whether pictures or files are still coming back into this held message: its send waits. */
export function heldReading(reads: ReadonlyArray<WordsBackRead>, id: string | undefined): boolean {
  return id !== undefined && reads.some((read) => read.held?.id === id);
}

/** The messages of a conversation whose words come back to this tab: ids alone, each taken once. */
export interface MessageMarks {
  readonly add: (messageId: string) => void;
  readonly delete: (messageId: string) => boolean;
}

/** Marks a held message stands on: held here, the mark outlives this page until it is dropped. */
export interface HeldMarks extends MessageMarks {
  /** This tab holds the message from now on; the browser keeps its mark for the next page. */
  readonly hold: (messageId: string) => boolean;
  /**
   * What was held here is its person's again, or goes under another id: the mark goes. False when
   * another tab took it first.
   */
  readonly drop: (messageId: string) => boolean;
}

const CONVERSATIONS_KEPT = 60;
const MARKS_KEPT = 40;

/**
 * A mark per message of a conversation (`environmentId:threadId`), kept with the account: it
 * outlives the view that made it and a reload. Of two tabs that hold one, the first takes it.
 */
function messageMarks(storageKey: string): ((conversationKey: string) => HeldMarks) & {
  /** Tells which messages another tab took. */
  readonly onTakenElsewhere: (taken: (messageIds: ReadonlyArray<string>) => void) => () => void;
} {
  const stored = storedValue(storageKey, ForwardCompatibleRecord(Schema.Array(Schema.String)), {});
  // Whether the browser kept the mark too: one it had no room for is this tab's alone.
  const held = new Map<string, Map<string, boolean>>();
  // What this tab holds as a bubble of its own: no newer mark takes its place.
  const holding = new Map<string, Map<string, boolean>>();
  onAccountLifetimeClose(() => {
    held.clear();
    holding.clear();
  });
  const marksOf = (conversationKey: string): HeldMarks => {
    const read = () => stored.read()[conversationKey] ?? [];
    const keep = (ids: ReadonlyArray<string>) =>
      stored.write(withNewest(stored.read(), conversationKey, ids, CONVERSATIONS_KEPT));
    const marks = held.get(conversationKey) ?? new Map(read().map((id) => [id, true]));
    held.set(conversationKey, marks);
    const standing = holding.get(conversationKey) ?? new Map<string, boolean>();
    holding.set(conversationKey, standing);
    return {
      add(id) {
        const ids = [...read().filter((other) => other !== id), id];
        const over = ids.filter((other) => !standing.has(other)).slice(0, -MARKS_KEPT);
        keep(ids.filter((other) => !over.includes(other)));
        for (const dropped of over) if (marks.has(dropped)) marks.set(dropped, false);
        marks.set(id, read().includes(id));
      },
      delete(id) {
        const kept = marks.get(id);
        if (!marks.delete(id)) return false;
        const ids = read();
        if (!ids.includes(id)) return kept === false;
        keep(ids.filter((other) => other !== id));
        return true;
      },
      hold(id) {
        const kept = marks.get(id);
        if (!marks.delete(id) || (kept !== false && !read().includes(id))) return false;
        standing.set(id, kept !== false);
        return true;
      },
      drop(id) {
        const kept = standing.get(id);
        marks.delete(id);
        standing.delete(id);
        const ids = stored.read()[conversationKey];
        // A list the browser let go of whole, for newer conversations: nobody took anything.
        if (ids === undefined || !ids.includes(id)) return kept === false || ids === undefined;
        keep(ids.filter((other) => other !== id));
        return true;
      },
    };
  };
  return Object.assign(marksOf, {
    onTakenElsewhere: (taken: (messageIds: ReadonlyArray<string>) => void) =>
      stored.watchTabs((before, after) => {
        for (const [conversationKey, ids] of Object.entries(before)) {
          const left = after[conversationKey];
          // A list that did not shrink made room for a newer mark: nothing was taken.
          if (left === undefined || left.length >= ids.length) continue;
          taken(ids.filter((id) => !left.includes(id)));
        }
      }),
  });
}

/** The messages taken back here (Take it back, or the Stop that takes back the words waiting). */
export const takenBackIn = messageMarks("mate:taken-back:v1");

/** The messages sent from here that their Mate took: one admission refuses after that comes back. */
export const sentIn = messageMarks("mate:sent-here:v1");

onAccountLifetimeClose(() => useWordsBackReadStore.setState({ reads: [] }));

/**
 * Writes messages going back into `target`'s draft, after what it holds, and starts reading what
 * they carried. `aim`: the Draft the newest message taken back was aimed at, null for none,
 * absent when the aim stays as it is. Returns the draft's words.
 */
export function putWordsBack(input: {
  readonly target: ComposerThreadTarget;
  readonly environmentId: EnvironmentId;
  readonly messages: ReadonlyArray<WordsBackMessage>;
  readonly aim?: EngineWordsBack["about"] | null;
}): string {
  const { target } = input;
  const targetKey = composerTargetKey(target);
  const pending = useWordsBackReadStore
    .getState()
    .reads.filter((read) => read.targetKey === targetKey);
  const highest = (kind: AttachmentBack["kind"]) =>
    Math.max(0, ...pending.filter((read) => read.kind === kind).map((read) => read.n));
  const { words: drafted, attachments } = draftWordsBack(input.messages, {
    pictures: highest("picture"),
    files: highest("file"),
  });
  const drafts = useComposerDraftStore.getState();
  const held = drafts.getComposerDraft(target)?.prompt ?? "";
  const words = withBoardBack(held, input.messages, drafted);
  const prompt =
    words.length === 0 ? held : held.trim().length === 0 ? words : `${held.trimEnd()}\n\n${words}`;
  if (prompt !== held) drafts.setPrompt(target, prompt);
  if (input.aim !== undefined) {
    if (input.aim?.appId !== undefined)
      drafts.aimComposer(target, { ...input.aim, appId: input.aim.appId });
    else drafts.clearComposerAim(target);
  }
  readBack(attachments, { target, targetKey, environmentId: input.environmentId });
  return prompt;
}

/** Aims a composer where words that did not go were aimed, unless it is aimed already. */
export function aimBack(target: ComposerThreadTarget, about: EngineWordsBack["about"]): void {
  const drafts = useComposerDraftStore.getState();
  if (about?.appId !== undefined && drafts.getComposerAim(target) === undefined)
    drafts.aimComposer(target, { ...about, appId: about.appId });
}

/** Starts reading what words going back carried, for where they go back to. */
export function readBack(
  attachments: ReadonlyArray<AttachmentBack>,
  to: Pick<WordsBackRead, "target" | "targetKey" | "environmentId" | "held">,
): void {
  if (attachments.length === 0) return;
  useWordsBackReadStore.setState((state) => ({
    reads: [
      ...state.reads,
      ...attachments.map((attachment) => ({ ...attachment, ...to, id: randomUUID() })),
    ],
  }));
}

/**
 * A read of a stored attachment as its landing takes it: its file once read, null once it failed
 * for good, undefined while it runs or retries.
 */
export function wordsBackReadEnd(
  read: MateImageRead,
  attachment: StoredAttachment,
): File | null | undefined {
  if (read.kind === "ready")
    return new File([read.blob], attachment.name, {
      type: read.blob.type || attachment.mimeType,
    });
  return read.kind === "failed" && !read.retryable ? null : undefined;
}

/** A picture whose kept original came back with it: the original is its source again. */
async function pictureWithOriginal(
  copy: File,
  original: File,
): Promise<ComposerPicture | undefined> {
  try {
    const [source, fitted] = await Promise.all([
      createImageBitmap(original),
      createImageBitmap(copy),
    ]);
    const picture: ComposerPicture = {
      source: original,
      sourceWidth: source.width,
      sourceHeight: source.height,
      crop: fullPictureCrop(source.width, source.height),
      marks: [],
      keepOriginal: true,
      width: fitted.width,
      height: fitted.height,
      asPasted: false,
      preparing: false,
    };
    source.close();
    fitted.close();
    return picture;
  } catch {
    // An original this browser cannot draw: the copy comes back as a picture of its own.
    return undefined;
  }
}

/**
 * One read ended: `file` in place of its label in its draft or held message (null: it could not be
 * read, and its label stays), with its kept original (`original`) as a picture's source. The draft's prompt
 * and the attachment are one write, so a send waiting for it is not taken back as an edit.
 */
export async function landWordsBack(
  read: WordsBackRead,
  file: File | null,
  original: File | null,
): Promise<void> {
  try {
    if (file === null) return;
    const picture =
      read.kind === "picture" && original !== null
        ? await pictureWithOriginal(file, original)
        : undefined;
    const drafts = useComposerDraftStore.getState();
    const { held } = read;
    const queue = useQueuedMessageStore.getState();
    const waiting =
      held && queue.queuesByThreadKey[held.threadKey]?.find(({ id }) => id === held.id);
    // Gone while it was read: put back into the composer, which reads it anew, or another tab's.
    if (held !== undefined && waiting === undefined) return;
    const prompt = waiting?.prompt ?? drafts.getComposerDraft(read.target)?.prompt ?? "";
    if (read.kind === "picture") {
      const place = placeOfLabel(prompt, pictureLabel(read.n), INLINE_PICTURE_PLACEHOLDER);
      if (place === null) return;
      const image: ComposerImageAttachment = {
        type: "image",
        id: randomUUID(),
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        previewUrl: URL.createObjectURL(file),
        file,
        ...(picture === undefined ? {} : { picture }),
      };
      if (held && waiting)
        queue.fill(held.threadKey, held.id, {
          prompt: place.prompt,
          images: waiting.images.toSpliced(place.index, 0, image),
        });
      else drafts.insertImage(read.target, place.prompt, image, place.index);
      return;
    }
    const place = placeOfLabel(prompt, fileLabel(read.n), INLINE_FILE_PLACEHOLDER);
    if (place === null) return;
    const attached: ComposerFileAttachment = {
      type: "file",
      id: randomUUID(),
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      file,
      uploaded: null,
    };
    if (held && waiting)
      queue.fill(held.threadKey, held.id, {
        prompt: place.prompt,
        files: (waiting.files ?? []).toSpliced(place.index, 0, attached),
      });
    else drafts.insertFile(read.target, place.prompt, attached, place.index);
  } finally {
    useWordsBackReadStore.setState((state) => ({
      reads: state.reads.filter((entry) => entry.id !== read.id),
    }));
  }
}
