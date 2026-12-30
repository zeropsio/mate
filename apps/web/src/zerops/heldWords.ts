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
 * A failed send keeps them here while the box shows them (`refuseHeldWords`), until the box goes away
 * (`boxWords`). Only this module ends a hold, and for these alone: the Mate took the words, their
 * person erased them, their draft stands in storage (`handToDraft`), or their Mate is gone and
 * a notice has them. No time does: past `HELD_WORDS_WAIT_MS` they are only not sent any more.
 *
 * @module zerops/heldWords
 */
import type { SentMessageEnd } from "@t3tools/client-runtime/data";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { saveComposerDrafts, useComposerDraftStore } from "~/composerDraftStore";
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

/** Whether storage has it; without an account open there is none. */
function put(projectId: string, held: HeldWords | null): boolean {
  const { [projectId]: _gone, ...rest } = useHeldWords.getState().byProject;
  const byProject = held === null ? rest : { ...rest, [projectId]: held };
  useHeldWords.setState({ byProject });
  return page === null || storedHeldWords.write(page.id, byProject);
}

export const holdMateWords = (
  held: Omit<HeldWords, "at" | "sending" | "refused" | "commandId">,
): void => void put(held.projectId, { ...held, at: Date.now(), sending: "no" });

/** They go under `commandId`: said before they do, so a page that goes meanwhile leaves it. */
export const heldWordsGoing = (held: HeldWords, commandId: string): void =>
  void put(held.projectId, { ...held, sending: "yes", commandId });

/** Words whose send this page saw fail. Kept nowhere: the page after it reads `refused`, or a lost answer. */
const refusals = new WeakSet<HeldWords>();
export const isRefused = (held: HeldWords): boolean => refusals.has(held);

/** Their send failed and the box shows them: they are held as its field reads, and nothing sends them. */
export function refuseHeldWords(
  held: HeldWords,
  now: Partial<Pick<HeldWords, "text" | "threadId" | "at" | "sending" | "refused">> = {},
): void {
  const { commandId, ...words } = { ...held, ...now };
  // Edited since, or turned to another conversation, they are not the words that went under it.
  const went = words.text === held.text && words.threadId === held.threadId;
  const kept = commandId !== undefined && went ? { ...words, commandId } : words;
  refusals.add(kept);
  put(held.projectId, kept);
}

/** The words on their way to a Mate; refused ones are the box's again. */
export const wordsGoingTo = (
  byProject: HeldWordsByProject,
  projectId: string,
): HeldWords | undefined => {
  const held = byProject[projectId];
  return held === undefined || isRefused(held) ? undefined : held;
};

/** Whether the hold is still theirs: nothing ended them, no later words took their place. */
export const stillHeld = (held: HeldWords): boolean =>
  useHeldWords.getState().byProject[held.projectId]?.at === held.at;

/** Ends their hold, and why; whether it was still theirs. */
export function dropHeldWords(held: HeldWords, _why: "taken" | "erased" | "mate gone"): boolean {
  if (!stillHeld(held)) return false;
  put(held.projectId, null);
  takeLeft();
  return true;
}

/** Puts words in their Mate's composer, under anything typed there. */
export function placeInComposer(threadRef: ScopedThreadRef, text: string): void {
  const drafts = useComposerDraftStore.getState();
  const typed = drafts.getComposerDraft(threadRef)?.prompt.trim() ?? "";
  if (typed === text || typed.endsWith(`\n\n${text}`)) return;
  drafts.setPrompt(threadRef, typed === "" ? text : `${typed}\n\n${text}`);
}

/**
 * Held words become their Mate's draft: they leave their hold only once storage has the draft, so a
 * page ended between has them twice, never nowhere. Where it has no room they stay held too, never
 * to be sent from there: the next page tries again.
 */
export function handToDraft<T>(held: HeldWords, place: () => T): T {
  const placed = place();
  // With no account open neither is stored.
  if (saveComposerDrafts() || page === null) {
    put(held.projectId, null);
    takeLeft();
  } else refuseHeldWords(held, { sending: "lost" });
  return placed;
}

/** Pages gone whose words wait for this one's to end: a Mate has one hold in a page. */
const waiting = new Set<string>();
function takeLeft(): void {
  for (const gone of waiting) takeOver(gone);
}

/**
 * Takes over a gone page's words, each once storage has them under this page. A Mate this page holds
 * words for keeps its older ones where they are.
 */
function takeOver(gone: string): void {
  const left: Record<string, HeldWords> = {};
  for (const [projectId, held] of Object.entries(
    heldWordsAfterReload(storedHeldWords.read(gone)),
  )) {
    if (useHeldWords.getState().byProject[projectId] !== undefined) left[projectId] = held;
    else if (!put(projectId, held)) {
      put(projectId, null);
      left[projectId] = held;
    }
  }
  storedHeldWords.write(gone, left);
  if (Object.keys(left).length === 0) waiting.delete(gone);
  else waiting.add(gone);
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
  waiting.clear();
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
 * - `sent` — their answer was lost with their page, and the Mate says it took them;
 * - `gone` — their Mate is no longer among the person's.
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
  | "sent"
  | "gone";

/** The organizations whose whole list was read without the Mate of held words, one shown after another. */
const listsWithout = new WeakMap<HeldWords, Set<string>>();

/**
 * Whether the lists of Mates prove theirs gone: its organization's, read whole and live, without
 * it. Where the words do not say whose it is, or their person left that organization, the list of
 * each organization of the person has to.
 */
export function mateUnlisted(
  held: HeldWords,
  list: {
    /** The organization shown: its list is the one read. */
    readonly orgId: string | null;
    /** The person's organizations. */
    readonly organizations: ReadonlyArray<string>;
    readonly placements: ReadonlyMap<string, unknown> | null;
    readonly status: { readonly complete: boolean; readonly live: boolean };
  },
): boolean {
  const without = listsWithout.get(held) ?? new Set();
  listsWithout.set(held, without);
  const { orgId, organizations, placements, status } = list;
  if (orgId !== null && placements !== null && status.complete && status.live) {
    if (placements.has(held.projectId)) without.delete(orgId);
    else without.add(orgId);
  }
  const its =
    held.orgId !== undefined && organizations.includes(held.orgId) ? [held.orgId] : organizations;
  return its.length > 0 && its.every((id) => without.has(id));
}

export function heldWordsStep(input: {
  readonly held: HeldWords;
  readonly nowMs: number;
  /** Its environment is known: until then nothing can be sent to it or kept in its composer, so the
   *  words wait, however long (another organization's Mate is known once that one is shown). */
  readonly placed: boolean;
  /** Its deletion was seen to its end, or its organization no longer lists it (`mateUnlisted`). */
  readonly gone: boolean;
  /** Its conversation is read. */
  readonly read: boolean;
  /**
   * What the Mate says became of the words it was sent before this page (`HeldWords.commandId`);
   * `unsaid` where they carry no id or it did not answer in time.
   */
  readonly ended: "asking" | "unsaid" | SentMessageEnd;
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
  if (input.gone) return "gone";
  if (!input.placed) return "wait";
  const late = input.nowMs - held.at > HELD_WORDS_WAIT_MS;
  if (held.sending === "lost") {
    if (input.ended === "asking") return "wait";
    if (input.ended === "taken") return "sent";
    return input.ended !== "unsaid" || held.refused !== undefined ? "failed" : "unsure";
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
