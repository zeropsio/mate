/**
 * Words a person sent a Mate from outside its conversation (the jump box), from the press until the
 * Mate took them. They carry the Mate they were written for: another Mate picked, the box closed or
 * the page reloaded changes nothing of where they go. `HeldWordsSender` sends them once that Mate's
 * conversation is read; words that cannot go wait in that conversation's composer, and a notice says so.
 *
 * Kept per account in this browser under the page that holds them: a closed tab leaves them, and the
 * next page of the account, or another tab open already, takes them over once that page is gone. A
 * page alive holds its Web Lock, so no two pages send the same words.
 *
 * @module zerops/heldWords
 */
import { create } from "zustand";

import { randomUUID } from "~/lib/utils";
import {
  captureAccountLifetime,
  onAccountLifetimeClose,
  onAccountLifetimeOpen,
} from "./accountLifetime";
import { storedHeldWords, type HeldWords, type HeldWordsByProject } from "./draftStorage";
import { webLocks } from "./keptSessions";
import type { MateDecision } from "./mateDecision.logic";

/** The words held now, one per Mate, by its project. */
export const useHeldWords = create<{ readonly byProject: HeldWordsByProject }>(() => ({
  byProject: {},
}));

/** What a page that is gone left: what it was sending has lost its answer. */
export function heldWordsAfterReload(kept: HeldWordsByProject): HeldWordsByProject {
  return Object.fromEntries(
    Object.entries(kept).map(([projectId, held]) => [
      projectId,
      held.sending === "no" ? held : { ...held, sending: "lost" as const },
    ]),
  );
}

/** This page as the holder of its words, while an account is open: its key, and its lock's end. */
let page: { readonly id: string; readonly leave: () => void } | null = null;
const pageLock = (id: string) => `mate:held-words:${id}`;

function put(projectId: string, held: HeldWords | null): void {
  const { [projectId]: _gone, ...rest } = useHeldWords.getState().byProject;
  const byProject = held === null ? rest : { ...rest, [projectId]: held };
  useHeldWords.setState({ byProject });
  if (page !== null) storedHeldWords.write(page.id, byProject);
}

export const holdMateWords = (held: Omit<HeldWords, "at" | "sending">): void =>
  put(held.projectId, { ...held, at: Date.now(), sending: "no" });

export const heldWordsGoing = (held: HeldWords): void =>
  put(held.projectId, { ...held, sending: "yes" });

/** Ends their hold; whether it was still theirs (nothing ended them, no later words took their place). */
export function dropHeldWords(held: HeldWords): boolean {
  if (useHeldWords.getState().byProject[held.projectId]?.at !== held.at) return false;
  put(held.projectId, null);
  return true;
}

/** Takes over a gone page's words. A Mate this page holds words for keeps its older ones stored. */
function takeOver(gone: string): void {
  const left: Record<string, HeldWords> = {};
  for (const [projectId, held] of Object.entries(
    heldWordsAfterReload(storedHeldWords.read(gone)),
  )) {
    if (useHeldWords.getState().byProject[projectId] === undefined) put(projectId, held);
    else left[projectId] = held;
  }
  storedHeldWords.write(gone, left);
}

onAccountLifetimeOpen(() => {
  const locks = webLocks();
  const sameAccount = captureAccountLifetime();
  const others = storedHeldWords.pages();
  const id = randomUUID();
  let leave = () => {};
  const here = new Promise<void>((resolve) => {
    leave = resolve;
  });
  page = { id, leave };
  void locks?.request(pageLock(id), () => here).catch(() => undefined);
  for (const other of others) {
    const take = () => {
      if (sameAccount()) takeOver(other);
    };
    // Granted once that page is gone, at once where it already is.
    if (locks === undefined) take();
    else void locks.request(pageLock(other), take).catch(() => undefined);
  }
});
onAccountLifetimeClose(() => {
  page?.leave();
  page = null;
  useHeldWords.setState({ byProject: {} });
});

/** How long words wait for their Mate's conversation: past it, sending them would surprise. */
const HELD_WORDS_WAIT_MS = 60_000;

/**
 * What becomes of held words now:
 * - `send`, `answer` — they go, as its next message or as the answer to the one question it asks;
 * - `first` — nobody wrote to it yet: a first message is its conversation's to send;
 * - `choice`, `read-only`, `late` — they do not go, and why;
 * - `failed`, `unsure` — they were sent, and were refused or lost their answer;
 * - `sent` — their answer was lost with their page, and the conversation has them.
 */
export type HeldWordsStep =
  | "wait"
  | "send"
  | "answer"
  | "first"
  | "choice"
  | "read-only"
  | "late"
  | "failed"
  | "unsure"
  | "sent";

/** Whether a conversation has these words, said since their press. */
export const conversationHas = (
  held: HeldWords,
  messages: ReadonlyArray<{
    readonly role: string;
    readonly text: string;
    readonly createdAt: string;
  }>,
): boolean =>
  messages.some(
    ({ role, text, createdAt }) =>
      role === "user" && text === held.text && Date.parse(createdAt) >= held.at,
  );

export function heldWordsStep(input: {
  readonly held: HeldWords;
  readonly nowMs: number;
  /** Its environment is known: until then nothing can be sent to it or kept in its composer. */
  readonly placed: boolean;
  /** Its conversation is read. */
  readonly read: boolean;
  /** What is read is the Mate's own word now, not a copy kept from before. */
  readonly live: boolean;
  /** The conversation has the words already (`conversationHas`). */
  readonly has: boolean;
  /** The write to its conversation, as its act says it (`ActView`), and whether one is held. */
  readonly act: {
    readonly pressed: boolean;
    readonly busy: boolean;
    readonly failure: string | null;
    readonly line: string | null;
  };
  readonly readOnly: boolean;
  readonly started: boolean;
  readonly decision: MateDecision | undefined;
}): HeldWordsStep {
  const { held, act, decision } = input;
  const late = input.nowMs - held.at > HELD_WORDS_WAIT_MS;
  if (held.sending === "lost") {
    if (input.has) return "sent";
    return (input.placed && input.live) || late ? "unsure" : "wait";
  }
  if (held.sending === "yes") {
    // Taken, its act says nothing more and its end drops the words; a lost answer says its line.
    if (act.busy) return "wait";
    if (act.failure !== null) return "failed";
    return act.pressed && act.line === null ? "wait" : "unsure";
  }
  if (input.readOnly) return "read-only";
  if (late) return "late";
  if (!input.read || act.busy) return "wait";
  if (!input.started) return "first";
  if (decision?.kind === "questions") return "choice";
  if (decision?.kind === "question") return decision.allowText ? "answer" : "choice";
  return "send";
}

/** The jump box as it stands: the Mate it writes to, and its closing. */
let writingTo: { readonly projectId: string; readonly close: () => void } | null = null;
export const setWritingTo = (next: typeof writingTo): void => {
  writingTo = next;
};
/** The box's closing where it still writes to this Mate; null once it is closed or on another. */
export const boxWritingTo = (projectId: string): (() => void) | null =>
  writingTo?.projectId === projectId ? writingTo.close : null;
