/**
 * Sends a composer was told to make while it could not: its Mate's page still opening, its link on
 * the way, pictures still read or uploaded. Each waits here by its draft, not in the composer's own
 * view: a page replaced for a moment while it opens ("This Mate isn't answering.", the composer's
 * held place) takes the composer with it, and a press kept there was lost unsaid, its words back
 * beside a plain Send.
 *
 * Its conversation's composer takes it once, when it can send. Where the person left before then,
 * by whatever way, no composer of its conversation is on the page: `LeftSendsSender` takes it there
 * and sends it from the app's layout, so the words go only to the conversation they were written in.
 * A page that goes leaves its marks for the next one, which has the drafts too. The person's own
 * change to the draft takes a send back, whether or not a composer shows it.
 *
 * @module composerHeldSends
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { ModelSelection, RuntimeMode } from "@t3tools/contracts";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";
import { useEffect } from "react";
import { create } from "zustand";

import type { PressSettings } from "./components/chat/leftSend.logic";
import type { ComposerSubmissionIntent } from "./composer-logic";
import {
  composerDraftHasUserContent,
  persistedPicture,
  resolveComposerDraftKey,
  useComposerDraftStore,
  type ComposerThreadDraftState,
  type ComposerThreadTarget,
} from "./composerDraftStore";
import { persistedComposerFiles } from "./lib/composerFiles";
import { pictureCopyGoes } from "./lib/composerPictures";
import { fnv1a32 } from "./lib/diffPresentation";
import { storedValue } from "./lib/storedState";
import {
  isQueuedMessageDue,
  useQueuedMessageStore,
  type QueuedComposerMessage,
} from "./queuedMessageStore";
import { onAccountLifetimeClose, onAccountLifetimeOpen } from "./zerops/accountLifetime";

export interface HeldSend {
  readonly intent: ComposerSubmissionIntent;
  /**
   * The model and mode of the press, for a send that waits for its pictures: it goes as it was
   * asked for. One that waits for the link or the conversation goes with those read then (null).
   */
  readonly settingsKey: string | null;
  /** Those of the press, and the conversation's own then; absent with a null key. */
  readonly settings?: PressSettings | undefined;
  /** When Send was pressed. */
  readonly at: number;
}

interface HeldSends {
  readonly byDraft: Readonly<Record<string, HeldSend>>;
  /** How many composers of a draft the page shows. */
  readonly shown: Readonly<Record<string, number>>;
  /** How many pictures of a draft are still being read, before the draft holds them. */
  readonly picturesRead: Readonly<Record<string, number>>;
}

const NONE: HeldSends = { byDraft: {}, shown: {}, picturesRead: {} };
const useHeldSends = create<HeldSends>(() => NONE);
onAccountLifetimeClose(() => useHeldSends.setState({ byDraft: {}, picturesRead: {} }));

const keyOf = (target: ComposerThreadTarget): string =>
  resolveComposerDraftKey(useComposerDraftStore.getState(), target) ?? "";

const without = <Value>(
  record: Readonly<Record<string, Value>>,
  key: string,
): Readonly<Record<string, Value>> => {
  const { [key]: _gone, ...rest } = record;
  return rest;
};

const counted = (record: Readonly<Record<string, number>>, key: string, by: number) => {
  const next = (record[key] ?? 0) + by;
  return next > 0 ? { ...record, [key]: next } : without(record, key);
};

export function holdSend(target: ComposerThreadTarget, send: Omit<HeldSend, "at">): void {
  const key = keyOf(target);
  if (key === "") return;
  const held = { ...send, at: Date.now() };
  useHeldSends.setState(({ byDraft }) => ({ byDraft: { ...byDraft, [key]: held } }));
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

/** Says a draft's composer is on the page: the sends it holds are that composer's to make. */
export function useComposerShown(target: ComposerThreadTarget): void {
  const key = useComposerDraftStore((state) => resolveComposerDraftKey(state, target) ?? "");
  useEffect(() => {
    const add = (by: number) =>
      useHeldSends.setState(({ shown }) => ({ shown: counted(shown, key, by) }));
    add(1);
    return () => add(-1);
  }, [key]);
}

/** The held sends whose conversation the person left, by the key of their draft. */
export function useLeftSends(): Readonly<Record<string, HeldSend>> {
  const byDraft = useHeldSends((state) => state.byDraft);
  const shown = useHeldSends((state) => state.shown);
  return leftSends(byDraft, shown);
}

export const leftSends = (
  byDraft: Readonly<Record<string, HeldSend>>,
  shown: Readonly<Record<string, number>>,
): Readonly<Record<string, HeldSend>> =>
  Object.fromEntries(Object.entries(byDraft).filter(([key]) => (shown[key] ?? 0) === 0));

/**
 * The messages that said they go again by themselves, in conversations whose person left, by the
 * key of each: the first of its queue, sent before and never answered. One that waits for the
 * person's own press stays for them.
 */
export const leftQueued = (
  queues: Readonly<Record<string, ReadonlyArray<QueuedComposerMessage>>>,
  isShown: (threadKey: string) => boolean,
): Readonly<Record<string, QueuedComposerMessage>> =>
  Object.fromEntries(
    Object.entries(queues).flatMap(([key, [first]]) =>
      first?.sendIds !== undefined &&
      (isQueuedMessageDue(first) || first.againAt !== undefined) &&
      !isShown(key)
        ? [[key, first]]
        : [],
    ),
  );

export function useLeftQueued(): Readonly<Record<string, QueuedComposerMessage>> {
  const queues = useQueuedMessageStore((state) => state.queuesByThreadKey);
  const shown = useHeldSends((state) => state.shown);
  return leftQueued(queues, (threadKey) => {
    const thread = parseScopedThreadKey(threadKey);
    return (shown[(thread === null ? "" : keyOf(thread)) || threadKey] ?? 0) > 0;
  });
}

/** Drafts whose Send was pressed: the words on their way are no longer a draft of the person's. */
export const useHeldSendsByDraft = (): Readonly<Record<string, HeldSend>> =>
  useHeldSends((state) => state.byDraft);

/** Counts pictures being read for a draft; what it returns says they are done. */
export function beginPictureReads(target: ComposerThreadTarget, count: number): () => void {
  const key = keyOf(target);
  const add = (by: number) =>
    useHeldSends.setState(({ picturesRead }) => ({
      picturesRead: counted(picturesRead, key, by),
    }));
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

/** A send waits this long for its Mate's link and conversation; then its words are the person's again. */
export const HELD_SEND_WAIT_MS = 60_000;

const KeptSettings = Schema.Struct({ modelSelection: ModelSelection, runtimeMode: RuntimeMode });
const KeptSend = Schema.Struct({
  settingsKey: Schema.NullOr(Schema.String),
  settings: Schema.optional(Schema.Struct({ picked: KeptSettings, shown: KeptSettings })),
  at: Schema.Number,
  words: Schema.Number,
});

/**
 * The marks a page that goes leaves for the next one, which finds the words in their drafts: never
 * the words, only a number that tells whether they still stand as pressed. One older than a send
 * waits is not made any more: the words stand in the composer, unsent as it says.
 */
const keptSends = storedValue("mate:held-sends", Schema.Record(Schema.String, KeptSend), {});

function attachmentsStored(draft: ComposerThreadDraftState | undefined): boolean {
  if (!draft) return false;
  return (
    draft.files.every((file) => file.uploaded !== null) &&
    draft.images.every(({ id, name, mimeType, sizeBytes, picture }) => {
      if (picture && (picture.keepOriginal || !pictureCopyGoes(picture))) return false;
      const saved = draft.persistedAttachments.find((entry) => entry.id === id);
      return (
        saved !== undefined &&
        !draft.nonPersistedImageIds.includes(id) &&
        saved.name === name &&
        saved.mimeType === mimeType &&
        saved.sizeBytes === sizeBytes &&
        Equal.equals(saved.picture, picture && persistedPicture(picture))
      );
    })
  );
}

export const pressedWords = (
  draft: ComposerThreadDraftState | undefined,
  aim: { readonly about: unknown } | undefined,
): number =>
  fnv1a32(
    JSON.stringify([
      draft?.prompt ?? "",
      (draft?.terminalContexts ?? []).map(({ id }) => id),
      (draft?.reviewComments ?? []).map(({ id }) => id),
      aim?.about ?? null,
      ...(draft?.images ?? []).map(({ id, name, mimeType, sizeBytes }) => {
        const saved = draft?.persistedAttachments.find((entry) => entry.id === id);
        return [id, name, mimeType, sizeBytes, saved?.picture, fnv1a32(saved?.dataUrl ?? "")];
      }),
      ...persistedComposerFiles(draft?.files ?? []),
    ]),
  );

export function heldSendsKept(
  kept: Readonly<Record<string, Omit<HeldSend, "intent"> & { readonly words: number }>>,
  {
    draftsByThreadKey: drafts,
    aimsByThreadKey: aims,
  }: Pick<
    ReturnType<typeof useComposerDraftStore.getState>,
    "draftsByThreadKey" | "aimsByThreadKey"
  >,
  nowMs: number,
): Readonly<Record<string, HeldSend>> {
  return Object.fromEntries(
    Object.entries(kept).flatMap(([key, { settingsKey, settings, at, words }]) =>
      nowMs - at <= HELD_SEND_WAIT_MS &&
      composerDraftHasUserContent(drafts[key]) &&
      attachmentsStored(drafts[key]) &&
      // Another tab may have written over them since: those words nobody sent.
      words === pressedWords(drafts[key], aims[key])
        ? [[key, { intent: "foreground" as const, settingsKey, settings, at }]]
        : [],
    ),
  );
}

/** The page goes: its waiting sends are the next page's to make, and no longer its own. */
export function leaveHeldSends(): void {
  const { byDraft, picturesRead } = useHeldSends.getState();
  const { draftsByThreadKey, aimsByThreadKey } = useComposerDraftStore.getState();
  const kept = Object.keys(byDraft).filter(
    (key) => picturesRead[key] === undefined && attachmentsStored(draftsByThreadKey[key]),
  );
  if (kept.length === 0) return;
  const marks = kept.flatMap((key) => {
    const held = byDraft[key];
    if (held === undefined) return [];
    const words = pressedWords(draftsByThreadKey[key], aimsByThreadKey[key]);
    const { settingsKey, settings, at } = held;
    return [[key, { settingsKey, settings, at, words }] as const];
  });
  keptSends.write({ ...keptSends.read(), ...Object.fromEntries(marks) });
  useHeldSends.setState({ byDraft: kept.reduce(without<HeldSend>, byDraft) });
}

/** A page that opens, or comes back whole, takes the sends left waiting: of two pages, one gets them. */
export function takeKeptSends(): void {
  const kept = keptSends.read();
  if (Object.keys(kept).length === 0) return;
  keptSends.write({});
  const taken = heldSendsKept(kept, useComposerDraftStore.getState(), Date.now());
  useHeldSends.setState(({ byDraft }) => ({ byDraft: { ...byDraft, ...taken } }));
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("pagehide", leaveHeldSends);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) takeKeptSends();
  });
  // After the drafts are read (`composerDraftStore`), whose words these are.
  onAccountLifetimeOpen(takeKeptSends);
}
