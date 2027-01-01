/**
 * Words that go back to a composer (`engineWordsBack`): a message this tab took back (Take it back,
 * or the Stop that takes back the words still waiting) and a send admission refused. From the
 * moment the engine says so they are their conversation's draft's, whichever view is shown: the
 * words are written there at once, aimed where the newest message taken back was aimed, each
 * picture and file standing as its label (`[Picture n]`, `[File n]`). Its bytes, read again
 * from the Mate that holds them (`WordsBackReads`), replace that label in that draft when they
 * arrive; one never read keeps its label, and one whose label the person took out stays out. A
 * send of that conversation, typed or requested, waits while they are read
 * (`useWordsBackReading`).
 *
 * @module composerWordsBack
 */
import { ForwardCompatibleRecord, type EnvironmentId } from "@t3tools/contracts";
import type { MateImageRead, SentMessageEnd } from "@t3tools/client-runtime/data";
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
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
  useComposerDraftStore,
} from "./composerDraftStore";
import { tellSendOutcome } from "./hooks/useComposerSendRequests";
import { INLINE_FILE_PLACEHOLDER, type ComposerFileAttachment } from "./lib/composerFiles";
import {
  fullPictureCrop,
  INLINE_PICTURE_PLACEHOLDER,
  type ComposerPicture,
  pictureNeedsNewCopy,
  placeOfLabel,
} from "./lib/composerPictures";
import { storedValue, withNewest } from "./lib/storedState";
import { randomUUID } from "./lib/utils";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

/** A message going back: its words and what it carried. */
export type WordsBackMessage = Pick<EngineWordsBack, "text" | "attachments" | "forBoard"> &
  Partial<Pick<EngineWordsBack, "messageId">>;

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
  return words.startsWith("[") ||
    words.startsWith(INLINE_PICTURE_PLACEHOLDER) ||
    words.startsWith(INLINE_FILE_PLACEHOLDER)
    ? `/board\n${words}`
    : `/board ${words}`;
}

/** Where a stored picture or file is read again from its Mate. */
export interface StoredAttachment {
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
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
  readonly sizeBytes: number;
  readonly asset?: { readonly id: string };
}): StoredAttachment {
  return {
    name: attachment.name,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    resource: {
      _tag: "attachment",
      attachmentId: attachment.id,
      fileName: attachment.name,
      mimeType: attachment.mimeType,
      ...(attachment.asset === undefined ? {} : { occurrenceId: attachment.asset.id }),
    },
  };
}

/** How many labels of each kind stand before a message's own in a draft. */
export interface LabelCount {
  readonly pictures: number;
  readonly files: number;
}

/**
 * The draft's words for messages going back, oldest first, and what they carried: each picture
 * and file stands as its label where the send wrote it, numbered after `after` (labels still
 * coming back in that draft). Unplaced pictures precede the words and unplaced files follow them.
 */
export function draftWordsBack(
  messages: ReadonlyArray<WordsBackMessage>,
  after: LabelCount,
): {
  readonly words: string;
  readonly attachments: ReadonlyArray<AttachmentBack>;
  readonly parts: ReadonlyArray<string>;
} {
  let pictureN = after.pictures;
  let fileN = after.files;
  const attachments: AttachmentBack[] = [];
  const parts = messages.map((message) => {
    const known = message.attachments.flatMap((attachment) =>
      attachment.type === "image" || attachment.type === "file" ? [attachment] : [],
    );
    const pictures = messagePictures(message.text, known);
    const pictureBack = (
      image: (typeof known)[number],
      original: (typeof known)[number] | null,
    ) => {
      pictureN += 1;
      attachments.push({
        kind: "picture",
        n: pictureN,
        ...storedOf(image),
        ...(original === null ? {} : { original: storedOf(original) }),
      });
      return pictureLabel(pictureN);
    };
    const loose = known
      .filter((attachment) => attachment.type === "image")
      .slice(pictures.length)
      .map((image) => pictureBack(image, null));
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
        return [pictureBack(picture.image, picture.original), ...notes];
      }
      return segment.text.split("\n").map((line) => {
        const file = files.find(
          (entry) => entry.placed && !labelled.has(entry) && fileLabel(entry.n) === line,
        );
        return file === undefined ? line : fileBack(file);
      });
    });
    const unplaced = files.filter((file) => !labelled.has(file)).map(fileBack);
    return [...loose, ...lines, ...unplaced].join("\n").trim();
  });
  const words = parts.filter((text) => text.length > 0).join("\n\n");
  return { words, attachments, parts };
}

/** A read of one attachment going back, for the draft it goes back to. */
export interface WordsBackRead extends AttachmentBack {
  readonly id: string;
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

/** The messages of a conversation whose words come back to this tab: ids alone, each taken once. */
export interface MessageMarks {
  readonly add: (messageId: string) => void;
  readonly delete: (messageId: string) => boolean;
  /** Whether this page made the mark: not one from before a reload, nor another tab's. */
  readonly here: (messageId: string) => boolean;
}

const CONVERSATIONS_KEPT = 60;
const MARKS_KEPT = 40;

/**
 * A mark per message of a conversation (`environmentId:threadId`), kept with the account: it
 * outlives the view that made it and a reload. Of two tabs that hold one, the first takes it.
 */
export function messageMarks(storageKey: string): (conversationKey: string) => MessageMarks {
  const stored = storedValue(storageKey, ForwardCompatibleRecord(Schema.Array(Schema.String)), {});
  // Whether the browser kept the mark too: one it had no room for is this tab's alone.
  const held = new Map<string, Map<string, boolean>>();
  const madeHere = new Set<string>();
  onAccountLifetimeClose(() => {
    held.clear();
    madeHere.clear();
  });
  return (conversationKey) => {
    const read = () => stored.read()[conversationKey] ?? [];
    const keep = (ids: ReadonlyArray<string>) =>
      stored.write(withNewest(stored.read(), conversationKey, ids, CONVERSATIONS_KEPT));
    const marks = held.get(conversationKey) ?? new Map(read().map((id) => [id, true]));
    held.set(conversationKey, marks);
    const own = (id: string) => `${conversationKey} ${id}`;
    return {
      here: (id) => madeHere.has(own(id)),
      add(id) {
        madeHere.add(own(id));
        const ids = [...read().filter((other) => other !== id), id];
        keep(ids.slice(-MARKS_KEPT));
        for (const dropped of ids.slice(0, -MARKS_KEPT))
          if (marks.has(dropped)) marks.set(dropped, false);
        marks.set(id, read().includes(id));
      },
      delete(id) {
        madeHere.delete(own(id));
        const kept = marks.get(id);
        if (!marks.delete(id)) return false;
        const ids = read();
        if (!ids.includes(id)) return kept === false;
        keep(ids.filter((other) => other !== id));
        return true;
      },
    };
  };
}

/** The messages taken back here (Take it back, or the Stop that takes back the words waiting). */
export const takenBackIn = messageMarks("mate:taken-back:v1");

/**
 * The messages sent from here that their Mate took: one admission refuses, or a Stop pressed
 * elsewhere cancels, after that comes back. Marks of v1 also name messages taken back long ago.
 */
export const sentIn = messageMarks("mate:sent-here:v2");

const returnedBatches = new Map<string, ReadonlyArray<WordsBackMessage>>();

onAccountLifetimeClose(() => {
  returnedBatches.clear();
  useWordsBackReadStore.setState({ reads: [] });
});

/**
 * The highest label of each kind `target`'s draft has: of a read under way, of one that landed and
 * storage has only as its label yet, and of one the text still says.
 */
export function labelsIn(target: ComposerThreadTarget): LabelCount {
  const targetKey = composerTargetKey(target);
  const draft = useComposerDraftStore.getState().getComposerDraft(target);
  const labels = [
    ...useWordsBackReadStore
      .getState()
      .reads.filter((read) => read.targetKey === targetKey)
      .map(({ kind, n }) => (kind === "picture" ? pictureLabel(n) : fileLabel(n))),
    ...[...(draft?.images ?? []), ...(draft?.files ?? [])].map(({ standsFor }) => standsFor ?? ""),
    ...(draft?.prompt ?? "").split("\n"),
  ];
  const highest = (label: RegExp) =>
    Math.max(0, ...labels.map((line) => Number(label.exec(line)?.[1] ?? 0)));
  return { pictures: highest(/^\[Picture (\d+)\]$/), files: highest(/^\[File (\d+)\]$/) };
}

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
  const { words: drafted, attachments } = draftWordsBack(input.messages, labelsIn(target));
  const drafts = useComposerDraftStore.getState();
  const held = drafts.getComposerDraft(target)?.prompt ?? "";
  const words = withBoardBack(held, input.messages, drafted);
  const prompt =
    words.length === 0 ? held : held.trim().length === 0 ? words : `${held.trimEnd()}\n\n${words}`;
  if (prompt !== held) {
    drafts.setPrompt(target, prompt);
    const ids = input.messages.flatMap(({ messageId }) => (messageId ? [messageId] : []));
    drafts.markWordsBack(target, ids, true);
  }
  if (held.trim().length === 0 && input.messages.length > 1)
    returnedBatches.set(targetKey, input.messages);
  else returnedBatches.delete(targetKey);
  if (input.aim !== undefined) {
    if (input.aim?.appId !== undefined)
      drafts.aimComposer(target, { ...input.aim, appId: input.aim.appId });
    else drafts.clearComposerAim(target);
  }
  readAttachmentsBack(target, input.environmentId, attachments);
  return prompt;
}

/** Starts reading `attachments` again, each for its label in `target`'s draft. */
export function readAttachmentsBack(
  target: ComposerThreadTarget,
  environmentId: EnvironmentId,
  attachments: ReadonlyArray<AttachmentBack>,
): void {
  if (attachments.length === 0) return;
  const targetKey = composerTargetKey(target);
  useWordsBackReadStore.setState((state) => ({
    reads: [
      ...state.reads,
      ...attachments.map((attachment) => ({
        ...attachment,
        id: randomUUID(),
        target,
        targetKey,
        environmentId,
      })),
    ],
  }));
}

/** A line that is a picture's or a file's place, or its label. */
const ATTACHMENT_LINE = new RegExp(
  `^(?:${INLINE_PICTURE_PLACEHOLDER}|${INLINE_FILE_PLACEHOLDER}|\\[(?:Picture|File) (\\d+)\\])$`,
  "u",
);

/** Words with each picture and file as one mark, whether its bytes came back yet or not. */
const attachmentsMarked = (words: string): string =>
  words
    .split("\n")
    .map((line) =>
      line === INLINE_PICTURE_PLACEHOLDER || /^\[Picture \d+\]$/.test(line)
        ? "[Picture]"
        : line === INLINE_FILE_PLACEHOLDER || /^\[File \d+\]$/.test(line)
          ? "[File]"
          : line,
    )
    .join("\n")
    .trim();

/** Whether a file of a draft is the one that came back: the bytes themselves are not kept to compare. */
const sameFile = (
  one: { readonly name: string; readonly sizeBytes: number },
  back: StoredAttachment,
): boolean => one.name === back.name && one.sizeBytes === back.sizeBytes;

/** Whether a picture of a draft is as it came back: the same file, not cut, marked or kept anew. */
function pictureAsBack(image: ComposerImageAttachment, back: AttachmentBack): boolean {
  const { picture } = image;
  if (picture === undefined) return sameFile(image, back);
  const { source, crop, marks } = picture;
  const full = fullPictureCrop(picture.sourceWidth, picture.sourceHeight);
  if (pictureNeedsNewCopy({ crop: full, marks: [] }, { crop, marks })) return false;
  // A reload drops the source: the copy it made is what stands.
  if (source === null) return sameFile(image, back);
  return (
    picture.keepOriginal === (back.original !== undefined) &&
    sameFile({ name: source.name, sizeBytes: source.size }, back.original ?? back)
  );
}

/**
 * Whether each picture and file in `draft` is the one `words` name there. A label whose bytes have
 * not come back stands for its own.
 */
function attachmentsAsBack(
  draft: Pick<ComposerThreadDraftState, "prompt" | "images" | "files">,
  words: string,
  attachments: ReadonlyArray<AttachmentBack>,
): boolean {
  const marksOf = (text: string) => text.split("\n").filter((line) => ATTACHMENT_LINE.test(line));
  const numbers = { Picture: 0, File: 0 };
  const expected = marksOf(words);
  const named = expected.map((label) =>
    attachments.find(
      ({ kind, n }) => (kind === "picture" ? pictureLabel(n) : fileLabel(n)) === label,
    ),
  );
  let picture = 0;
  let file = 0;
  return marksOf(draft.prompt).every((mark, index) => {
    const back = named[index];
    if (mark === INLINE_PICTURE_PLACEHOLDER) {
      const image = draft.images[picture++];
      return back !== undefined && image !== undefined && pictureAsBack(image, back);
    }
    if (mark !== INLINE_FILE_PLACEHOLDER) {
      // Where it was numbered from is its draft's; the order within it is the message's.
      const kind = mark.startsWith("[Picture") ? "Picture" : "File";
      const n = Number(ATTACHMENT_LINE.exec(mark)?.[1]);
      const inOrder = n > numbers[kind];
      numbers[kind] = n;
      return inOrder;
    }
    const attached = draft.files[file++];
    return back !== undefined && attached !== undefined && sameFile(attached, back);
  });
}

/** Knows several messages that stand in `target`'s draft from before a reload as returned together. */
export function resumeReturnedBatch(
  target: ComposerThreadTarget,
  back: ReadonlyArray<EngineWordsBack>,
): void {
  const key = composerTargetKey(target);
  if (back.length < 2 || returnedBatches.has(key)) return;
  const prompt = useComposerDraftStore.getState().getComposerDraft(target)?.prompt;
  if (!prompt) return;
  let held = attachmentsMarked(prompt);
  const batch: EngineWordsBack[] = [];
  for (const message of back.toReversed()) {
    if (message.saidAgain) continue;
    const part = attachmentsMarked(draftWordsBack([message], { pictures: 0, files: 0 }).words);
    if (!part) continue;
    batch.push(message);
    if (held === part) {
      if (batch.length > 1) returnedBatches.set(key, batch.reverse());
      return;
    }
    if (!held.endsWith(`\n\n${part}`)) return;
    held = held.slice(0, -part.length - 2);
  }
}

/**
 * Whether `target`'s draft, kept by a page that marked no words in it (`wordsBack`), has those of
 * `messages` with a place for each picture and file; they are marked in it then. Words that stand
 * there alone without their pictures leave it: they come again whole, not beside it.
 */
export function standBefore(
  target: ComposerThreadTarget,
  messages: ReadonlyArray<EngineWordsBack>,
): boolean {
  const drafts = useComposerDraftStore.getState();
  const draft = drafts.getComposerDraft(target);
  if (draft === null) return false;
  const { words, attachments } = draftWordsBack(messages, { pictures: 0, files: 0 });
  const places = (line: string) => line === "[Picture]" || line === "[File]";
  const alone = (marked: string) =>
    marked
      .split("\n")
      .filter((line) => !places(line) && line.trim().length > 0)
      .join("\n");
  const held = attachmentsMarked(draft.prompt);
  const theirs = alone(attachmentsMarked(words));
  const placed = held.split("\n").filter(places).length;
  if (alone(held).includes(theirs) && placed >= attachments.length) {
    drafts.markWordsBack(
      target,
      messages.map(({ messageId }) => messageId),
      true,
    );
    return true;
  }
  if (
    theirs.length > 0 &&
    alone(held) === theirs &&
    placed === 0 &&
    draft.terminalContexts.length === 0 &&
    draft.reviewComments.length === 0
  )
    drafts.setPrompt(target, "");
  return false;
}

/** Why words that came back did not go, where their Mate can tell it. */
export const sendEndWords = (end: SentMessageEnd): string | undefined =>
  end === "never-arrived"
    ? "It never arrived. Send it again."
    : end === "other-words"
      ? "This message changed on its way. Send it again."
      : undefined;

export const promptIn = (target: ComposerThreadTarget): string =>
  useComposerDraftStore.getState().getComposerDraft(target)?.prompt ?? "";

const NO_IDS: ReadonlyArray<string> = [];

/** The messages that came back into `target`'s box and stand there still. */
export const useWordsInBox = (target: ComposerThreadTarget): ReadonlyArray<string> =>
  useComposerDraftStore((store) => store.getComposerDraft(target)?.wordsBack ?? NO_IDS);

/** Try again removes only the messages it sends from an unchanged draft. */
export function takeWordsOut(
  target: ComposerThreadTarget,
  messages: ReadonlyArray<WordsBackMessage & Pick<EngineWordsBack, "about">>,
): boolean {
  const drafts = useComposerDraftStore.getState();
  const draft = drafts.getComposerDraft(target);
  const targetKey = composerTargetKey(target);
  const batch = returnedBatches.get(targetKey);
  const retried = (item: WordsBackMessage) =>
    messages.some((message) =>
      item.messageId === undefined ? item === message : item.messageId === message.messageId,
    );
  const returned = batch && batch.filter(retried).length === messages.length ? batch : messages;
  const {
    words: drafted,
    attachments,
    parts,
  } = draftWordsBack(returned, { pictures: 0, files: 0 });
  const words = withBoardBack("", returned, drafted);
  const aim = drafts.getComposerAim(target);
  const aimedElsewhere =
    aim !== undefined &&
    !messages.every(({ about }) => about?.appId === aim.appId && about?.number === aim.number);
  if (
    aimedElsewhere ||
    draft === null ||
    words.length === 0 ||
    attachmentsMarked(draft.prompt) !== attachmentsMarked(words) ||
    !attachmentsAsBack(draft, words, attachments) ||
    draft.terminalContexts.length > 0 ||
    draft.reviewComments.length > 0
  )
    return false;
  const remaining = returned.filter((item) => !retried(item));
  let stays = new Set<string>();
  if (remaining.length === 0) {
    returnedBatches.delete(targetKey);
    drafts.clearComposerContent(target);
    drafts.clearComposerAim(target);
  } else {
    if (draft.prompt.trim() !== draft.prompt) return false;
    const lines = draft.prompt.split("\n");
    const images: string[] = [];
    const files: string[] = [];
    let line = 0;
    let picture = 0;
    let file = 0;
    const kept: string[] = [];
    for (const [index, item] of returned.entries()) {
      const part = parts[index];
      if (!part) continue;
      const end = line + part.split("\n").length;
      const block = lines.slice(line, end);
      line = end + 1;
      const keep = !retried(item);
      if (keep) kept.push(block.join("\n"));
      for (const mark of block) {
        if (mark === INLINE_PICTURE_PLACEHOLDER) {
          const image = draft.images[picture++];
          if (keep && image) images.push(image.id);
        } else if (mark === INLINE_FILE_PLACEHOLDER) {
          const attached = draft.files[file++];
          if (keep && attached) files.push(attached.id);
        }
      }
    }
    if (picture !== draft.images.length || file !== draft.files.length) return false;
    const prompt = withBoardBack("", remaining, kept.join("\n\n"));
    stays = new Set(prompt.split("\n"));
    returnedBatches.set(targetKey, remaining);
    drafts.setPrompt(target, prompt);
    drafts.markWordsBack(
      target,
      messages.flatMap(({ messageId }) => (messageId ? [messageId] : [])),
      false,
    );
    drafts.syncImages(target, images);
    drafts.syncFiles(target, files);
  }
  useWordsBackReadStore.setState((state) => ({
    reads: state.reads.filter(
      ({ targetKey: key, kind, n }) =>
        key !== targetKey || stays.has(kind === "picture" ? pictureLabel(n) : fileLabel(n)),
    ),
  }));
  return true;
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
 * One read ended: `file` in place of its label in its draft (null: it could not be read, and its
 * label stays), with its kept original (`original`) as a picture's source. The draft's prompt
 * and the attachment are one write, so a send waiting for it is not taken back as an edit.
 */
export async function landWordsBack(
  read: WordsBackRead,
  file: File | null,
  original: File | null,
): Promise<void> {
  try {
    if (file === null) {
      // Its label stays for the person to see; a send asked for meanwhile would go without it.
      const asked = useComposerDraftStore.getState().takeSendRequest(read.target);
      if (asked?.ids !== undefined)
        tellSendOutcome(asked.ids.messageId, {
          kind: "waits",
          why: "A picture or file in it could not be read.",
        });
      return;
    }
    const picture =
      read.kind === "picture" && original !== null
        ? await pictureWithOriginal(file, original)
        : undefined;
    const current = useWordsBackReadStore.getState().reads.find((entry) => entry.id === read.id);
    if (!current) return;
    const drafts = useComposerDraftStore.getState();
    const prompt = drafts.getComposerDraft(read.target)?.prompt ?? "";
    if (read.kind === "picture") {
      const place = placeOfLabel(prompt, pictureLabel(current.n), INLINE_PICTURE_PLACEHOLDER);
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
        standsFor: pictureLabel(current.n),
      };
      drafts.insertImage(read.target, place.prompt, image, place.index);
      return;
    }
    const place = placeOfLabel(prompt, fileLabel(current.n), INLINE_FILE_PLACEHOLDER);
    if (place === null) return;
    const attached: ComposerFileAttachment = {
      type: "file",
      id: randomUUID(),
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      file,
      uploaded: null,
      standsFor: fileLabel(current.n),
    };
    drafts.insertFile(read.target, place.prompt, attached, place.index);
  } finally {
    useWordsBackReadStore.setState((state) => ({
      reads: state.reads.filter((entry) => entry.id !== read.id),
    }));
  }
}
