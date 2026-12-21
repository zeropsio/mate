/**
 * Words a person sent a Mate from outside its conversation (the jump box), from the press until the
 * Mate took them. They carry the Mate they were written for: another Mate picked, the box closed or
 * the page reloaded changes nothing of where they go. `HeldWordsSender` sends them once that Mate's
 * conversation is read; words that cannot go wait in that conversation's composer, and a notice says so.
 *
 * Kept per account in this tab's session storage, so a reload goes on with them and no other tab does.
 *
 * @module zerops/heldWords
 */
import { create } from "zustand";

import { onAccountLifetimeClose, onAccountLifetimeOpen } from "./accountLifetime";
import { storedHeldWords, type HeldWords, type HeldWordsByProject } from "./draftStorage";
import type { MateDecision } from "./mateDecision.logic";

/** The words held now, one per Mate, by its project. */
export const useHeldWords = create<{ readonly byProject: HeldWordsByProject }>(() => ({
  byProject: {},
}));

/** What an earlier page of this tab left: what it was sending has lost its answer. */
export function heldWordsAfterReload(kept: HeldWordsByProject): HeldWordsByProject {
  return Object.fromEntries(
    Object.entries(kept).map(([projectId, held]) => [
      projectId,
      held.sending === "no" ? held : { ...held, sending: "lost" as const },
    ]),
  );
}

function put(projectId: string, held: HeldWords | null): void {
  const { [projectId]: _gone, ...rest } = useHeldWords.getState().byProject;
  const byProject = held === null ? rest : { ...rest, [projectId]: held };
  useHeldWords.setState({ byProject });
  storedHeldWords.write(byProject);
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

onAccountLifetimeOpen(() => {
  const kept = heldWordsAfterReload(storedHeldWords.read());
  useHeldWords.setState((state) => ({ byProject: { ...kept, ...state.byProject } }));
});
onAccountLifetimeClose(() => {
  useHeldWords.setState({ byProject: {} });
});

/** How long words wait for their Mate's conversation: past it, sending them would surprise. */
const HELD_WORDS_WAIT_MS = 60_000;

/**
 * What becomes of held words now:
 * - `send`, `answer` — they go, as its next message or as the answer to the one question it asks;
 * - `first` — nobody wrote to it yet: a first message is its conversation's to send;
 * - `choice`, `read-only`, `late` — they do not go, and why;
 * - `failed`, `unsure` — they were sent, and were refused or lost their answer.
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
  | "unsure";

export function heldWordsStep(input: {
  readonly held: HeldWords;
  readonly nowMs: number;
  /** Its environment is known: until then nothing can be sent to it or kept in its composer. */
  readonly placed: boolean;
  /** Its conversation is read. */
  readonly read: boolean;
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
  if (held.sending === "lost") return input.placed || late ? "unsure" : "wait";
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
