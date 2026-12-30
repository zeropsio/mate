/**
 * Words that went back to a composer (`putWordsBack`) are the draft's only once the browser's
 * storage has them whole: the words, and each picture and file read again. Until then their Mate
 * is not told they were taken, and a mark of their own (`mate:words-in-box:v1`) says which they
 * are, so a reload, a closed tab or a full storage in between brings them again instead of losing
 * them.
 *
 * @module composerWordsKept
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { fileLabel, pictureLabel } from "@t3tools/shared/composerPictures";

import {
  type ComposerThreadTarget,
  saveComposerDrafts,
  useComposerDraftStore,
} from "./composerDraftStore";
import {
  attachmentsMarked,
  draftWordsBack,
  messageMarks,
  readAttachmentsBack,
  resumeReturnedBatch,
  sentIn,
  useWordsBackReadStore,
  wordsBackReading,
} from "./composerWordsBack";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

const inBoxIn = messageMarks("mate:words-in-box:v1");

/** Words in a draft that storage may not have yet. */
interface WordsInBox {
  readonly target: ComposerThreadTarget;
  readonly conversationKey: string;
  readonly messageId: string;
  /** Says to their Mate that this composer has them. */
  readonly take: () => void;
}

/** The draft store writes 300 ms after the last change; the wait is no shorter. */
const SETTLE_AFTER_MS = 300;

let waiting: ReadonlyArray<WordsInBox> = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let unwatch: (() => void) | undefined;
let settling = false;

function stopWatching() {
  clearTimeout(timer);
  timer = undefined;
  unwatch?.();
  unwatch = undefined;
}

onAccountLifetimeClose(() => {
  waiting = [];
  stopWatching();
});

function settleSoon() {
  if (settling || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    settleWordsInBox();
  }, SETTLE_AFTER_MS);
}

/** Whether the draft holds nothing that only this page has: no read under way, nothing unstored. */
function storable(target: ComposerThreadTarget): boolean {
  if (wordsBackReading(useWordsBackReadStore.getState().reads, target)) return false;
  const draft = useComposerDraftStore.getState().getComposerDraft(target);
  if (draft === null) return true;
  // A picture or file that could not be read: only its name stands in the draft.
  if (/^\[(Picture|File) \d+\]$/m.test(draft.prompt)) return false;
  const stored = new Set(draft.persistedAttachments.map(({ id }) => id));
  return (
    draft.images.every(({ id }) => stored.has(id) && !draft.nonPersistedImageIds.includes(id)) &&
    draft.files.every(({ uploaded }) => uploaded !== null)
  );
}

/** Tells the Mates of the words storage has now. */
export function settleWordsInBox(): void {
  const ready = waiting.filter(({ target }) => storable(target));
  if (ready.length === 0) return;
  settling = true;
  const saved = saveComposerDrafts();
  settling = false;
  if (!saved) return;
  waiting = waiting.filter((one) => !ready.includes(one));
  if (waiting.length === 0) stopWatching();
  for (const { conversationKey, messageId, take } of ready) {
    inBoxIn(conversationKey).delete(messageId);
    take();
  }
}

/** Marks words just put into `target`'s draft, and calls each one's `take` once storage has them. */
export function keepWordsUntilStored(words: ReadonlyArray<WordsInBox>): void {
  for (const { conversationKey, messageId } of words) inBoxIn(conversationKey).add(messageId);
  waiting = [...waiting, ...words];
  if (unwatch === undefined) {
    const unwatchDrafts = useComposerDraftStore.subscribe(settleSoon);
    const unwatchReads = useWordsBackReadStore.subscribe(settleSoon);
    unwatch = () => {
      unwatchDrafts();
      unwatchReads();
    };
  }
  settleSoon();
}

/** A Try again says these words: they are no composer's to take. */
export function letWordsGo(conversationKey: string, messages: ReadonlyArray<EngineWordsBack>) {
  const gone = new Set(messages.map(({ messageId }) => messageId));
  for (const messageId of gone) inBoxIn(conversationKey).delete(messageId);
  waiting = waiting.filter(
    (one) => one.conversationKey !== conversationKey || !gone.has(one.messageId),
  );
  if (waiting.length === 0) stopWatching();
}

const wordsAlone = (marked: string) =>
  marked
    .split("\n")
    .filter((line) => line !== "[Picture]" && line !== "[File]" && line.trim().length > 0)
    .join("\n");
const placesIn = (marked: string) =>
  marked.split("\n").filter((line) => line === "[Picture]" || line === "[File]").length;

/**
 * Words this browser put into a draft before the page went, that storage never had whole. Where
 * the draft has them, each picture and file still standing as its label is read again; anything
 * else marks them as sent from here again, so they come back once the composer is empty.
 */
export function resumeWordsInBox(input: {
  readonly target: ComposerThreadTarget;
  readonly environmentId: EnvironmentId;
  readonly conversationKey: string;
  readonly back: ReadonlyArray<EngineWordsBack>;
  readonly take: (back: EngineWordsBack) => void;
}): void {
  const { target, conversationKey } = input;
  // Read as the conversation opens: a mark another tab makes later is that tab's.
  const inBox = inBoxIn(conversationKey);
  const here = new Set(
    waiting.filter((one) => one.conversationKey === conversationKey).map((one) => one.messageId),
  );
  const left = input.back.filter(
    (back) =>
      !here.has(back.messageId) &&
      inBox.delete(back.messageId) &&
      back.taken !== true &&
      back.saidAgain !== true,
  );
  resumeReturnedBatch(target, left.length > 0 ? left : input.back);
  if (left.length === 0) return;
  const drafts = useComposerDraftStore.getState();
  const draft = drafts.getComposerDraft(target);
  const { words, attachments } = draftWordsBack(left, { pictures: 0, files: 0 });
  const held = attachmentsMarked(draft?.prompt ?? "");
  const theirs = wordsAlone(attachmentsMarked(words));
  if (wordsAlone(held).includes(theirs) && placesIn(held) >= attachments.length) {
    const lines = new Set(draft?.prompt.split("\n"));
    readAttachmentsBack(
      target,
      input.environmentId,
      attachments.filter(({ kind, n }) =>
        lines.has(kind === "picture" ? pictureLabel(n) : fileLabel(n)),
      ),
    );
    keepWordsUntilStored(
      left.map((back) => ({
        target,
        conversationKey,
        messageId: back.messageId,
        take: () => input.take(back),
      })),
    );
    return;
  }
  // The words without a picture storage had no room for: they come again whole, not beside it.
  if (
    draft !== null &&
    theirs.length > 0 &&
    wordsAlone(held) === theirs &&
    placesIn(held) === 0 &&
    draft.terminalContexts.length === 0 &&
    draft.reviewComments.length === 0
  )
    drafts.setPrompt(target, "");
  for (const { sentId, messageId } of left) sentIn(conversationKey).add(sentId ?? messageId);
}
