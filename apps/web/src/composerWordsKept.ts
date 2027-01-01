/**
 * Words that went back to a composer (`putWordsBack`) are the draft's only once the browser's
 * storage has them whole: the words, and each picture and file read again. The draft names the
 * messages whose words stand in it (`wordsBack`), so words that only look the same prove nothing.
 * Until then their Mate is not told they were taken, and a mark of their own
 * (`mate:words-in-box:v1`) says which they are, so a reload, a closed tab or a full storage in
 * between brings them again instead of losing them. The Mate gives them to one composer: where
 * another took them first, they leave this one as they came, and stay where the person changed them.
 *
 * @module composerWordsKept
 */
import {
  ForwardCompatibleRecord,
  type EnvironmentId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";
import { fileLabel, pictureLabel } from "@t3tools/shared/composerPictures";
import * as Schema from "effect/Schema";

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
  takeBlockOut,
  useWordsBackReadStore,
  wordsBackReading,
} from "./composerWordsBack";
import { randomUUID } from "./lib/utils";
import { storedValue, withNewest } from "./lib/storedState";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

const inBoxIn = messageMarks("mate:words-in-box:v1");

/** What a Mate said to a composer that took words: they are its, another has them, or no answer. */
export type WordsTaken = "taken" | "refused" | "unanswered";

/** Words in a draft that storage may not have yet. */
interface WordsInBox {
  readonly target: ComposerThreadTarget;
  readonly conversationKey: string;
  readonly back: EngineWordsBack;
  /** Says to their Mate that this composer has them. */
  readonly take: () => Promise<WordsTaken> | void;
  /** They left the draft again, which now reads this. */
  readonly onGone?: (prompt: string) => void;
  /** Pressed to go again: once they are this composer's they are sent, the draft still reading this. */
  readonly sendAgain?: { readonly threadRef: ScopedThreadRef; readonly prompt: string };
}

/** The sends each draft last kept, and the words that left one with a send: that keeps them. */
const sendsSeen = new WeakMap<WordsInBox, number>();
const sent = new WeakSet<WordsInBox>();

const thisPage = randomUUID();
const asked = storedValue(
  "mate:words-asked:v1",
  ForwardCompatibleRecord(Schema.Array(Schema.String)),
  {},
);

/** This page asks for the words: the browser's tabs share one draft, so what one took all have. */
function askFor(conversationKey: string, messageId: string) {
  const all = asked.read();
  const ids = [...(all[conversationKey] ?? []), `${messageId} ${thisPage}`].slice(-40);
  asked.write(withNewest<ReadonlyArray<string>>(all, conversationKey, ids, 60));
}

const askedInOtherTab = (conversationKey: string, messageId: string): boolean =>
  (asked.read()[conversationKey] ?? []).some(
    (ask) => ask.startsWith(`${messageId} `) && ask !== `${messageId} ${thisPage}`,
  );

/** The draft store writes 300 ms after the last change; the wait is no shorter. */
const SETTLE_AFTER_MS = 300;

let waiting: ReadonlyArray<WordsInBox> = [];
let asking: ReadonlyArray<WordsInBox> = [];
let unanswered: ReadonlyArray<WordsInBox> = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let unwatch: (() => void) | undefined;
let settling = false;
/** Words an ask of this page went out for with no answer: their Mate may have given them here. */
const unheard = new WeakSet<WordsInBox>();

function stopWatching() {
  clearTimeout(timer);
  timer = undefined;
  unwatch?.();
  unwatch = undefined;
}

onAccountLifetimeClose(() => {
  waiting = [];
  asking = [];
  unanswered = [];
  stopWatching();
});

function settleSoon() {
  if (settling || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    settleWordsInBox();
  }, SETTLE_AFTER_MS);
}

const standsIn = (target: ComposerThreadTarget, messageId: string): boolean =>
  useComposerDraftStore.getState().getComposerDraft(target)?.wordsBack?.includes(messageId) ===
  true;

/** Whether the draft holds nothing that only this page has: no read under way, nothing unstored. */
function storable(target: ComposerThreadTarget): boolean {
  if (wordsBackReading(useWordsBackReadStore.getState().reads, target)) return false;
  const draft = useComposerDraftStore.getState().getComposerDraft(target);
  if (draft === null) return false;
  // A picture or file that could not be read: only its name stands in the draft.
  if (/^\[(Picture|File) \d+\]$/m.test(draft.prompt)) return false;
  const stored = new Set(draft.persistedAttachments.map(({ id }) => id));
  return (
    draft.images.every(({ id }) => stored.has(id) && !draft.nonPersistedImageIds.includes(id)) &&
    draft.files.every(({ uploaded }) => uploaded !== null)
  );
}

/** A send takes the draft's words with it in one change: they are in the send it saved. */
function noteSends() {
  for (const one of waiting) {
    const draft = useComposerDraftStore.getState().getComposerDraft(one.target);
    const sends = draft?.pendingSends?.length ?? 0;
    if (!standsIn(one.target, one.back.messageId) && sends > (sendsSeen.get(one) ?? 0))
      sent.add(one);
    sendsSeen.set(one, sends);
  }
}

function drop(gone: (one: WordsInBox) => boolean) {
  waiting = waiting.filter((one) => !gone(one));
  if (waiting.length === 0) stopWatching();
}

/** Another composer has them: they leave this one, unless the person made them their own. */
function giveUp(one: WordsInBox) {
  const { target, conversationKey, back, onGone } = one;
  inBoxIn(conversationKey).delete(back.messageId);
  // This one's own ask may be what took them: its answer was lost, and nobody else may hold them.
  if (unheard.has(one)) return;
  if (!standsIn(target, back.messageId) || askedInOtherTab(conversationKey, back.messageId)) return;
  const prompt = takeBlockOut(target, back);
  useComposerDraftStore.getState().markWordsBack(target, [back.messageId], false);
  if (prompt !== null) onGone?.(prompt);
}

/** Tells the Mates of the words storage has now. */
export function settleWordsInBox(): void {
  // Taken out of the draft before storage had them: still their Mate's to offer.
  const gone = waiting.filter((one) => !sent.has(one) && !standsIn(one.target, one.back.messageId));
  for (const { conversationKey, back } of gone) inBoxIn(conversationKey).delete(back.messageId);
  drop((one) => gone.includes(one));
  const ready = waiting.filter((one) => sent.has(one) || storable(one.target));
  if (ready.length === 0) return;
  settling = true;
  const saved = saveComposerDrafts();
  settling = false;
  if (!saved) return;
  drop((one) => ready.includes(one));
  for (const one of ready) void ask(one);
}

/**
 * Sends words a Send again put here, now that no other composer gets them: the draft goes as it is,
 * its pictures back in their places, unless the person sent or changed it meanwhile.
 */
function sendTaken({ target, sendAgain }: WordsInBox) {
  if (sendAgain === undefined) return;
  const drafts = useComposerDraftStore.getState();
  const prompt = drafts.getComposerDraft(target)?.prompt ?? "";
  if (attachmentsMarked(prompt) === attachmentsMarked(sendAgain.prompt))
    drafts.requestSend(sendAgain.threadRef, prompt);
}

/** The mark goes with the answer: a page closed before it asks again as it opens. */
async function ask(one: WordsInBox): Promise<void> {
  const { conversationKey, back } = one;
  askFor(conversationKey, back.messageId);
  const answer = one.take();
  if (answer === undefined) {
    inBoxIn(conversationKey).delete(back.messageId);
    return sendTaken(one);
  }
  asking = [...asking, one];
  const said = await answer;
  if (!asking.includes(one)) return;
  asking = asking.filter((other) => other !== one);
  if (said === "taken") {
    inBoxIn(conversationKey).delete(back.messageId);
    // After an ask nobody answered the person has had the words a while: they send them.
    if (!unheard.has(one)) sendTaken(one);
  } else if (said === "refused") giveUp(one);
  else {
    unheard.add(one);
    unanswered = [...unanswered, one];
  }
}

/**
 * What the Mate says of words this page put in a box: taken by another before this one asked, they
 * leave it. Taken with this one's ask unanswered, the draft keeps them; not taken, it asks again.
 */
export function followWordsInBox(
  conversationKey: string,
  now: ReadonlyArray<EngineWordsBack>,
): void {
  const taken = (one: WordsInBox) =>
    one.conversationKey === conversationKey &&
    now.some((back) => back.messageId === one.back.messageId && back.taken === true);
  const lost = waiting.filter(taken);
  drop((one) => lost.includes(one));
  for (const one of lost) giveUp(one);
  const open = unanswered.filter((one) => one.conversationKey === conversationKey);
  unanswered = unanswered.filter((one) => !open.includes(one));
  for (const one of open)
    if (taken(one)) inBoxIn(conversationKey).delete(one.back.messageId);
    else keepWordsUntilStored([one]);
}

/** Marks words just put into `target`'s draft, and calls each one's `take` once storage has them. */
export function keepWordsUntilStored(words: ReadonlyArray<WordsInBox>): void {
  for (const { conversationKey, back } of words) inBoxIn(conversationKey).add(back.messageId);
  waiting = [...waiting, ...words];
  noteSends();
  if (unwatch === undefined) {
    const unwatchDrafts = useComposerDraftStore.subscribe(() => {
      noteSends();
      settleSoon();
    });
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
  const theirs = (one: WordsInBox) =>
    one.conversationKey === conversationKey && gone.has(one.back.messageId);
  unanswered = unanswered.filter((one) => !theirs(one));
  drop(theirs);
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
 * else marks them as sent from here again, so they come back once the composer is empty, or, with
 * `offers` (their Mate offers them), leaves them to that offer.
 */
export function resumeWordsInBox(input: {
  readonly target: ComposerThreadTarget;
  readonly environmentId: EnvironmentId;
  readonly conversationKey: string;
  readonly back: ReadonlyArray<EngineWordsBack>;
  readonly take: (back: EngineWordsBack) => ReturnType<WordsInBox["take"]>;
  readonly onGone?: (prompt: string) => void;
  readonly offers?: boolean;
}): void {
  const { target, conversationKey } = input;
  // Read as the conversation opens: a mark another tab makes later is that tab's.
  const inBox = inBoxIn(conversationKey);
  const here = new Set(
    [...waiting, ...asking, ...unanswered]
      .filter((one) => one.conversationKey === conversationKey)
      .map((one) => one.back.messageId),
  );
  const marked = input.back.filter(
    (back) =>
      !here.has(back.messageId) &&
      inBox.delete(back.messageId) &&
      back.taken !== true &&
      back.saidAgain !== true,
  );
  const inDraft = marked.filter((back) => standsIn(target, back.messageId));
  const left = input.offers === true ? inDraft : marked;
  resumeReturnedBatch(target, left.length > 0 ? left : input.back);
  if (left.length === 0) return;
  const drafts = useComposerDraftStore.getState();
  const draft = drafts.getComposerDraft(target);
  const { words, attachments } = draftWordsBack(left, { pictures: 0, files: 0 });
  const held = attachmentsMarked(draft?.prompt ?? "");
  const theirs = wordsAlone(attachmentsMarked(words));
  if (
    inDraft.length === left.length ||
    // A draft from before it named the messages in it.
    (wordsAlone(held).includes(theirs) && placesIn(held) >= attachments.length)
  ) {
    drafts.markWordsBack(
      target,
      left.map(({ messageId }) => messageId),
      true,
    );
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
        back,
        take: () => input.take(back),
        ...(input.onGone === undefined ? {} : { onGone: input.onGone }),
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
