/**
 * What a Mate's conversation hears when the addresses its application's production or stage
 * answers on change (`servedAddressNote`), with the next message, once.
 *
 * What a conversation was last told is kept per conversation and place: in account storage as a
 * digest of each address, so a reload remembers it without keeping a platform fact in browser
 * storage, and in memory with the addresses themselves, so a gone one is named while this tab
 * holds it. A place first seen in a conversation is what it knows: nothing is said of it then.
 */
import { fitContextLine } from "@t3tools/client-runtime/data";
import {
  servedAddressAdvice,
  servedAddressNote,
  servedUrls,
  type ServedPlace,
} from "@t3tools/client-runtime/zerops";
import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";

import { fnv1a32 } from "../lib/diffPresentation";
import { readToldAddressKeys, rememberToldAddressKeys } from "./addressTurnMemory";
import type { Untell } from "./turnNotesBack";
import { usePlaceAddresses } from "./usePlaceAddresses";
import { useZeropsServedPlaces } from "./useZeropsChangeLandedEvents";

/** What a conversation was told of one place: each address's digest, and the addresses held. */
interface Told {
  readonly keys: ReadonlyArray<string>;
  readonly urls: ReadonlyArray<string>;
}

type ConversationTold = Readonly<Record<string, Told>>;

const keyOf = (url: string) => fnv1a32(url).toString(36);

const useToldStore = create<Readonly<Record<string, ConversationTold>>>()(() => ({}));

/** A conversation's record: this tab's, else the one storage kept, its addresses unnamed. */
function toldIn(threadKey: string): ConversationTold {
  const held = useToldStore.getState()[threadKey];
  if (held !== undefined) return held;
  const kept = readToldAddressKeys(threadKey);
  return Object.fromEntries(
    Object.entries(kept).map(([projectId, keys]) => [projectId, { keys, urls: [] }]),
  );
}

const toldOf = (urls: ReadonlyArray<string>): Told => ({ keys: urls.map(keyOf), urls });

/** The conversation was told, or first saw, that these places answer on these addresses. */
function remember(threadKey: string, places: ConversationTold) {
  const next = { ...toldIn(threadKey), ...places };
  useToldStore.setState((state) => ({ ...state, [threadKey]: next }));
  const keys = Object.fromEntries(
    Object.entries(next).map(([projectId, entry]) => [projectId, entry.keys]),
  );
  rememberToldAddressKeys(threadKey, keys);
}

/** What a conversation was last told of a place, as its addresses' digests. */
export const toldAddressKeys = (threadKey: string, projectId: string) =>
  toldIn(threadKey)[projectId]?.keys;

/** A message told a conversation these addresses. Returns what untells them. */
export function tellAddresses(
  threadKey: string,
  places: Readonly<Record<string, ReadonlyArray<string>>>,
): () => void {
  const before = toldIn(threadKey);
  const told = Object.fromEntries(
    Object.entries(places).map(([projectId, urls]) => [projectId, toldOf(urls)]),
  );
  remember(threadKey, told);
  return () => {
    const now = toldIn(threadKey);
    // Told of again since: what it knows of that place is that later message's.
    const back = Object.entries(before).filter(
      ([projectId]) =>
        told[projectId] !== undefined &&
        now[projectId]?.keys.join() === told[projectId].keys.join(),
    );
    remember(threadKey, Object.fromEntries(back));
  };
}

interface AddressTurnNotes {
  /** What the next message tells. */
  readonly lines: ReadonlyArray<string>;
  /** A message carried these: they are told, until what it returns untells them. */
  readonly told: (lines: ReadonlyArray<string>) => Untell;
}

const NO_LINES: ReadonlyArray<string> = [];

/** The addresses a place answers on, or `undefined` while it is unread or there is none. */
function useServed(place: ServedPlace | undefined): ReadonlyArray<string> | undefined {
  const addresses = usePlaceAddresses(place?.projectId);
  const urls = useMemo(() => servedUrls(addresses), [addresses]);
  const joined = urls?.join("\n");
  // Held by what it says, so a read that changes nothing of it asks nothing again.
  return useMemo(
    () => (joined === undefined ? undefined : joined.split("\n").filter(Boolean)),
    [joined],
  );
}

export function useAddressTurnNotes(
  environmentId: string | null,
  threadKey: string | null,
): AddressTurnNotes {
  const places = useZeropsServedPlaces(environmentId);
  const production = places.find((place) => place.tier === "production");
  const stage = places.find((place) => place.tier === "stage");
  const productionUrls = useServed(production);
  const stageUrls = useServed(stage);
  const held = useToldStore((state) => (threadKey === null ? undefined : state[threadKey]));
  const served = useMemo(
    () =>
      [
        { place: production, urls: productionUrls },
        { place: stage, urls: stageUrls },
      ].flatMap(({ place, urls }) =>
        place === undefined || urls === undefined ? [] : [{ place, urls }],
      ),
    [production, productionUrls, stage, stageUrls],
  );
  // A place this conversation has not seen yet is what it knows.
  useEffect(() => {
    if (threadKey === null) return;
    const told = toldIn(threadKey);
    const unseen = served.filter(({ place }) => told[place.projectId] === undefined);
    if (unseen.length > 0)
      remember(
        threadKey,
        Object.fromEntries(unseen.map(({ place, urls }) => [place.projectId, toldOf(urls)])),
      );
  }, [served, threadKey]);
  const notes = useMemo(() => {
    if (threadKey === null) return [];
    const told = held ?? toldIn(threadKey);
    return served.flatMap(({ place, urls }) => {
      const before = told[place.projectId];
      if (before === undefined) return [];
      const line = servedAddressNote(
        place.label,
        { keys: new Set(before.keys), urls: before.urls },
        urls,
        keyOf,
      );
      return line === undefined ? [] : [{ line: fitContextLine(line), place, urls }];
    });
  }, [held, served, threadKey]);
  const lines = useMemo(
    () =>
      notes.length === 0
        ? NO_LINES
        : [
            ...notes.map((note) => note.line),
            servedAddressAdvice(notes.map((note) => note.place.tier)),
          ],
    [notes],
  );
  const told = useCallback(
    (sent: ReadonlyArray<string>) => {
      if (threadKey === null) return undefined;
      const carried = notes.filter((note) => sent.includes(note.line));
      if (carried.length === 0) return undefined;
      return tellAddresses(
        threadKey,
        Object.fromEntries(carried.map(({ place, urls }) => [place.projectId, urls])),
      );
    },
    [notes, threadKey],
  );
  return { lines, told };
}
