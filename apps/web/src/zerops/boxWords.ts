/**
 * When the jump box closes by itself, unsent words wait in the Mate's draft.
 * After a failed send, `heldWords` keeps edits until the box closes, even if the person closes it.
 * If the Mate leaves the menu, a notice shows the unsent words instead.
 *
 * @module zerops/boxWords
 */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { saveComposerDrafts } from "~/composerDraftStore";
import { noticeDoor } from "~/lib/notices";
import { onAccountLifetimeClose } from "./accountLifetime";
import type { HeldWords } from "./draftStorage";
import {
  dropHeldWords,
  handToDraft,
  isRefused,
  placeInComposer,
  refuseHeldWords,
  useHeldWords,
  wordsGoingTo,
} from "./heldWords";

interface BoxWords {
  readonly projectId: string;
  readonly name: string;
  /** The Mate's conversation, while the menu says which. */
  readonly threadRef: ScopedThreadRef | null;
  readonly text: string;
  /** Closes the box. */
  readonly close: () => void;
}

/** `shown`: the box is on their Mate; `failed`: it said that their send failed. */
let typed: (BoxWords & { readonly shown: boolean; readonly failed: boolean }) | null = null;
// Another account's Mates are not theirs; refused words stay stored under their own.
onAccountLifetimeClose(() => {
  typed = null;
});

/** The box's words as they are held, once their send failed; others may wait there for a full storage. */
function refusedOf(words: NonNullable<typeof typed>): HeldWords | null {
  const held = useHeldWords.getState().byProject[words.projectId];
  return words.failed && held !== undefined && isRefused(held) ? held : null;
}

/** What the box holds now; `null` once its words are sent or gone. */
export function setBoxWords(next: BoxWords | null): void {
  if (next === null) {
    typed = null;
    return;
  }
  if (typed !== null && typed.projectId !== next.projectId) closeBoxWords();
  typed = {
    ...next,
    threadRef: next.threadRef ?? typed?.threadRef ?? null,
    shown: true,
    failed: typed?.failed ?? false,
  };
  const held = refusedOf(typed);
  if (held === null) {
    typed = { ...typed, failed: false };
    return;
  }
  // Refused words are held as the field has them, for the conversation it writes to.
  const text = typed.text.trim();
  const threadId = typed.threadRef?.threadId ?? held.threadId;
  if (text === "") dropHeldWords(held, "erased");
  else if (text !== held.text) refuseHeldWords(held, { text, threadId, at: Date.now() });
  else if (threadId !== held.threadId) refuseHeldWords(held, { threadId });
}

/** The box went from their Mate to finding: it still has the words, and shows nothing of them. */
export function hideBoxWords(): void {
  if (typed !== null) typed = { ...typed, shown: false };
}

/** Refused words go from the box to their Mate's message. */
function handOver(words: typeof typed): boolean {
  const held = words === null ? null : refusedOf(words);
  const threadRef = words?.threadRef ?? null;
  if (held === null || threadRef === null) return false;
  handToDraft(held, () => placeInComposer(threadRef, held.text));
  return true;
}

/** Its person closed the box, or took up another Mate: words never sent go with it. */
export function closeBoxWords(): void {
  const words = typed;
  typed = null;
  handOver(words);
}

const shows = (held: HeldWords): boolean =>
  typed?.shown === true && typed.projectId === held.projectId && typed.text.trim() === held.text;

/** The send of words the box still shows failed: it says so under them, and they stay held. */
export function boxSaysFailed(
  held: HeldWords,
  threadRef: ScopedThreadRef | null,
  refused: string | null,
): boolean {
  if (typed === null || threadRef === null || !shows(held)) return false;
  typed = { ...typed, threadRef: typed.threadRef ?? threadRef, failed: true };
  refuseHeldWords(held, refused === null ? {} : { refused });
  return true;
}

/** The box gives up the words it shows: its closing; `null` where it shows other words, or none. */
export function takeFromBox(held: HeldWords): (() => void) | null {
  if (typed === null || !shows(held)) return null;
  const { close } = typed;
  typed = null;
  return close;
}

/** The box goes away and its person did not close it. */
export function keepBoxWords(reason: "closed" | "gone" = "closed"): void {
  const words = typed;
  typed = null;
  const text = words?.text.trim() ?? "";
  if (words === null || text === "") return;
  // Pressed Send already: `useHeldWordsSend` sees to them.
  if (wordsGoingTo(useHeldWords.getState().byProject, words.projectId)?.text === text) return;
  let description: string;
  if (reason === "gone") {
    description = words.text;
    const held = refusedOf(words);
    if (held !== null) dropHeldWords(held, "mate gone");
  } else {
    if (handOver(words)) return;
    if (words.threadRef !== null) {
      placeInComposer(words.threadRef, text);
      saveComposerDrafts();
      return;
    }
    description = `It has no conversation yet. You wrote: ${text}`;
  }
  noticeDoor.add(
    noticeDoor.stacked({
      type: "error",
      title: `Not sent to ${words.name}`,
      description,
      timeout: 0,
    }),
  );
}
