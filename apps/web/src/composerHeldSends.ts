/**
 * Sends a composer was told to make while it could not: its Mate's page still opening, its link on
 * the way, pictures still read or uploaded. Each waits here by its draft, not in the composer's own
 * view: a page replaced for a moment while it opens ("This Mate isn't answering.", the composer's
 * held place) takes the composer with it, and a press kept there was lost unsaid, its words back
 * beside a plain Send.
 *
 * Its conversation's composer takes it once, when it can send; nothing else reads it, so the words
 * go only to the conversation they were written in, at its next open where the person left before
 * then. The person's own change to the draft takes it back, whether or not a composer shows it.
 *
 * @module composerHeldSends
 */
import { create } from "zustand";

import type { ComposerSubmissionIntent } from "./composer-logic";
import {
  resolveComposerDraftKey,
  useComposerDraftStore,
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
} from "./composerDraftStore";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

export interface HeldSend {
  readonly intent: ComposerSubmissionIntent;
  /**
   * The model and mode of the press, for a send that waits for its pictures: it goes as it was
   * asked for. One that waits for the link or the conversation goes with those read then (null).
   */
  readonly settingsKey: string | null;
}

interface HeldSends {
  readonly byDraft: Readonly<Record<string, HeldSend>>;
  /** How many pictures of a draft are still being read, before the draft holds them. */
  readonly picturesRead: Readonly<Record<string, number>>;
}

const NONE: HeldSends = { byDraft: {}, picturesRead: {} };
const useHeldSends = create<HeldSends>(() => NONE);
onAccountLifetimeClose(() => useHeldSends.setState(NONE));

const keyOf = (target: ComposerThreadTarget): string =>
  resolveComposerDraftKey(useComposerDraftStore.getState(), target) ?? "";

const without = <Value>(
  record: Readonly<Record<string, Value>>,
  key: string,
): Readonly<Record<string, Value>> => {
  const { [key]: _gone, ...rest } = record;
  return rest;
};

export function holdSend(target: ComposerThreadTarget, send: HeldSend): void {
  const key = keyOf(target);
  if (key === "") return;
  useHeldSends.setState(({ byDraft }) => ({ byDraft: { ...byDraft, [key]: send } }));
}

/** The send this draft holds, taken from it: of two composers that ask, one gets it. */
export function takeHeldSend(target: ComposerThreadTarget): HeldSend | null {
  const key = keyOf(target);
  const held = useHeldSends.getState().byDraft[key];
  if (held === undefined) return null;
  useHeldSends.setState(({ byDraft }) => ({ byDraft: without(byDraft, key) }));
  return held;
}

export function useHeldSend(target: ComposerThreadTarget): HeldSend | null {
  const key = useComposerDraftStore((state) => resolveComposerDraftKey(state, target) ?? "");
  return useHeldSends((state) => state.byDraft[key] ?? null);
}

/** Counts pictures being read for a draft; what it returns says they are done. */
export function beginPictureReads(target: ComposerThreadTarget, count: number): () => void {
  const key = keyOf(target);
  const add = (by: number) =>
    useHeldSends.setState(({ picturesRead }) => {
      const next = (picturesRead[key] ?? 0) + by;
      return {
        picturesRead: next > 0 ? { ...picturesRead, [key]: next } : without(picturesRead, key),
      };
    });
  add(count);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    add(-count);
  };
}

export const picturesBeingRead = (target: ComposerThreadTarget): boolean =>
  (useHeldSends.getState().picturesRead[keyOf(target)] ?? 0) > 0;

export function usePicturesBeingRead(target: ComposerThreadTarget): boolean {
  const key = useComposerDraftStore((state) => resolveComposerDraftKey(state, target) ?? "");
  return useHeldSends((state) => (state.picturesRead[key] ?? 0) > 0);
}

/** What a waiting send does as its composer stands now: waits on, goes, or is the person's again. */
export function heldSendStep(input: {
  readonly held: HeldSend;
  /** A question took the composer's words: they are an answer now. */
  readonly answering: boolean;
  readonly uploadFailed: boolean;
  /** What stops it passes by itself (`pressWaitsFor`). */
  readonly pressWaits: boolean;
  /** Its pictures and files are still read, prepared or uploaded. */
  readonly attachmentsWait: boolean;
  readonly settingsKey: string;
  /** What it waited for ended in something the person has to do; Send says it, the words stay. */
  readonly blocked: boolean;
}): "wait" | "go" | "take-back" {
  const { held } = input;
  if (input.answering || input.uploadFailed) return "take-back";
  // The settings are compared once the conversation is read: until then they are a guess.
  if (input.pressWaits) return "wait";
  if (held.settingsKey !== null && held.settingsKey !== input.settingsKey) return "take-back";
  if (input.attachmentsWait) return "wait";
  return input.blocked ? "take-back" : "go";
}

/**
 * Whether a draft's change was the person's own: words edited, a picture or file removed, a part of
 * a page or a comment pointed at. The pictures and files a send waits on landing (their place
 * written with them, in one store write) are no change of theirs; new ones added take the send back
 * where they start.
 */
export function takesSendBack(
  before: ComposerThreadDraftState | undefined,
  after: ComposerThreadDraftState | undefined,
): boolean {
  const idsOf = (draft: typeof before) =>
    new Set([...(draft?.images ?? []), ...(draft?.files ?? [])].map(({ id }) => id));
  const pointedAt = (draft: typeof before) =>
    [...(draft?.terminalContexts ?? []), ...(draft?.reviewComments ?? [])]
      .map(({ id }) => id)
      .join();
  if (pointedAt(before) !== pointedAt(after)) return true;
  const had = idsOf(before);
  const has = idsOf(after);
  if ([...had].some((id) => !has.has(id))) return true;
  const landed = [...has].some((id) => !had.has(id));
  return !landed && (after?.prompt ?? "") !== (before?.prompt ?? "");
}

useComposerDraftStore.subscribe((state, previous) => {
  const { byDraft } = useHeldSends.getState();
  const gone = Object.keys(byDraft).filter(
    (key) =>
      // Aimed at another Draft, the same words ask for something else.
      state.aimsByThreadKey[key] !== previous.aimsByThreadKey[key] ||
      takesSendBack(previous.draftsByThreadKey[key], state.draftsByThreadKey[key]),
  );
  if (gone.length === 0) return;
  useHeldSends.setState({ byDraft: gone.reduce(without<HeldSend>, byDraft) });
});
