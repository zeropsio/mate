import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { EqualsWith } from "effect/Types";
import { useMemo, useSyncExternalStore, type SetStateAction } from "react";
import type { StateCreator } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";

import {
  accountLocalStorage,
  accountStorageKey,
  onAccountLifetimeClose,
  onAccountLifetimeOpen,
} from "../zerops/accountLifetime";

function storageOr<Value>(key: string, operation: () => Value, fallback: Value): Value {
  try {
    return operation();
  } catch {
    console.warn(`Could not access or decode browser storage for ${key}.`);
    return fallback;
  }
}

type StorageCodec = Schema.Codec<unknown, unknown>;
type MatchingFields<State, Fields extends Record<string, StorageCodec>> = {
  [K in keyof Fields]: K extends keyof State & string
    ? EqualsWith<Fields[K]["Type"], State[K], Fields[K], never>
    : never;
};

// Zustand writes after migration. Keep only the state so hydration is always a read.
const decodeEnvelope = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ state: Schema.Unknown })),
);
const storeStorage: PersistStorage<unknown> = {
  getItem(key) {
    const read = () => {
      const raw = accountLocalStorage.getItem(key);
      return raw === null ? null : decodeEnvelope(raw);
    };
    return storageOr(key, read, null);
  },
  setItem: (key, { state }) =>
    storageOr(key, () => accountLocalStorage.setItem(key, JSON.stringify({ state })), false),
  removeItem: accountLocalStorage.removeItem,
};

/** A plain record: a field kept as a map, by conversation, change or terminal. */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * A field as this window writes it over what another window of the browser may have written
 * since: only what this window changed (`mine` against what it last read or held, `was`) is its
 * own to write, over what is stored now (`disk`). Of a map, each entry so, one taken away gone;
 * any other value whole, or as stored where this window left it as it was.
 */
export function withOwnChanges(was: unknown, mine: unknown, disk: unknown): unknown {
  if (disk === undefined) return mine;
  if (!isRecord(mine) || !isRecord(disk))
    return JSON.stringify(was) === JSON.stringify(mine) ? disk : mine;
  const known = isRecord(was) ? was : {};
  const next: Record<string, unknown> = { ...disk };
  for (const entry of new Set([...Object.keys(known), ...Object.keys(mine)])) {
    if (JSON.stringify(known[entry]) === JSON.stringify(mine[entry])) continue;
    if (Object.hasOwn(mine, entry)) next[entry] = mine[entry];
    else delete next[entry];
  }
  return next;
}

export function storedStore<
  State extends object,
  const Fields extends Record<string, StorageCodec>,
>(
  key: string,
  fields: Fields & MatchingFields<NoInfer<State>, Fields>,
  creator: StateCreator<State>,
): StateCreator<State, [], [["zustand/persist", unknown]]> {
  const entries = Object.entries<StorageCodec>(fields) as [keyof State & string, StorageCodec][];
  /** The fields as this window last read or held them: what it changed since is its own. */
  let known: Readonly<Record<string, unknown>> = {};
  const stateOf = (read: { readonly state: unknown } | null) =>
    read !== null && isRecord(read.state) ? read.state : {};
  // Two windows of one browser write one key: each writes only what it changed over what the
  // other left (`withOwnChanges`), read at the write, so neither puts its old copy back.
  const storage: PersistStorage<unknown> = {
    getItem(name) {
      const read = storeStorage.getItem(name) as { readonly state: unknown } | null;
      known = stateOf(read);
      return read;
    },
    setItem(name, { state }) {
      const mine = isRecord(state) ? state : {};
      const disk = stateOf(storeStorage.getItem(name) as { readonly state: unknown } | null);
      const next = Object.fromEntries(
        Object.entries(mine).map(([field, value]) => [
          field,
          withOwnChanges(known[field], value, disk[field]),
        ]),
      );
      known = mine;
      return storeStorage.setItem(name, { state: next });
    },
    removeItem: storeStorage.removeItem,
  };
  return (reset, get, store) => {
    const initial: State = persist<State, [], [], unknown>(
      (set, get, api) => {
        const defaults = creator(set, get, api);
        onAccountLifetimeClose(() => reset(defaults, true));
        onAccountLifetimeOpen(() => void api.persist.rehydrate());
        return defaults;
      },
      {
        name: key,
        storage,
        skipHydration: true,
        migrate: (state) => state,
        merge(persisted, current) {
          const raw =
            persisted !== null && typeof persisted === "object" && !Array.isArray(persisted)
              ? (persisted as Record<string, unknown>)
              : {};
          const state = { ...current };
          for (const [field, schema] of entries) {
            const decodeField = () =>
              Schema.decodeUnknownOption(schema)(
                Object.hasOwn(raw, field) ? raw[field] : undefined,
              );
            const value = storageOr(`${key}.${field}`, decodeField, Option.none());
            state[field] = Option.isSome(value)
              ? (value.value as State[typeof field])
              : initial[field];
          }
          return state;
        },
        partialize(state) {
          return Object.fromEntries(
            entries.map(([field, schema]) => [field, Schema.encodeSync(schema)(state[field])]),
          );
        },
      },
    )(reset, get, store);
    return initial;
  };
}

const VALUE_CHANGE_EVENT = "t3code:local_storage_change";

function valueReader<Value, Fallback>(
  key: string,
  codec: Schema.Codec<Value, string>,
  fallback: Fallback,
  readText: () => string | null,
) {
  const decode = Schema.decodeSync(codec);
  // React's snapshot must stay identical between reads of the same serialized value.
  const snapshot = () => storageOr(key, readText, null);
  // The last text read and what it decoded to: a value read on every conversation switch (the
  // models remembered of each Mate) decoded its whole record each time, 6-10 ms (2026-12-24).
  let decoded: { readonly raw: string; readonly value: Value | Fallback } | null = null;
  const decodeValue = (raw: string | null): Value | Fallback => {
    if (raw === null) return fallback;
    if (decoded?.raw === raw) return decoded.value;
    const value = storageOr<Value | Fallback>(key, () => decode(raw), fallback);
    decoded = { raw, value };
    return value;
  };
  return { snapshot, decodeValue, read: () => decodeValue(snapshot()) };
}

export function storedValue<Value, Encoded>(
  key: string,
  schema: Schema.Codec<Value, Encoded>,
  fallback: NoInfer<Value>,
) {
  const json = Schema.fromJsonString(schema);
  const encode = Schema.encodeSync(json);
  const { snapshot, decodeValue, read } = valueReader(key, json, fallback, () =>
    accountLocalStorage.getItem(key),
  );
  const notifyWrite = () =>
    window.dispatchEvent(new window.CustomEvent(VALUE_CHANGE_EVENT, { detail: { key } }));
  /** Whether the value landed. */
  const write = (value: Value): boolean => {
    const landed = storageOr(key, () => accountLocalStorage.setItem(key, encode(value)), false);
    if (landed) notifyWrite();
    return landed;
  };
  const update = (value: SetStateAction<Value>) =>
    storageOr(
      key,
      () => {
        const next =
          typeof value === "function" ? (value as (previous: Value) => Value)(read()) : value;
        if (next === null) {
          accountLocalStorage.removeItem(key);
          if (typeof window !== "undefined") notifyWrite();
        } else {
          write(next);
        }
      },
      undefined,
    );
  const subscribe = (notify: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === accountStorageKey(key)) notify();
    };
    const onWrite = (event: Event) => {
      if ((event as CustomEvent<{ key: string }>).detail.key === key) notify();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(VALUE_CHANGE_EVENT, onWrite);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(VALUE_CHANGE_EVENT, onWrite);
    };
  };

  function useStoredValue(): [Value, (value: SetStateAction<Value>) => void] {
    const raw = useSyncExternalStore(subscribe, snapshot, () => null);
    return [useMemo(() => decodeValue(raw), [decodeValue, raw]), update];
  }

  return { read, write, subscribe, useValue: useStoredValue };
}

/** Values also read before an account opens keep their browser-wide text format. */
storedValue.browserText = function <Value, Fallback extends NoInfer<Value> | null>(
  key: string,
  schema: Schema.Codec<Value, string>,
  fallback: Fallback,
) {
  const { read } = valueReader(key, schema, fallback, () =>
    typeof window === "undefined" ? null : window.localStorage.getItem(key),
  );
  return { read };
};

/** `held` with `value` as its newest entry, the oldest beyond `kept` dropped. */
export function withNewest<Value>(
  held: Readonly<Record<string, Value>>,
  key: string,
  value: Value,
  kept: number,
): Readonly<Record<string, Value>> {
  const { [key]: _replaced, ...others } = held;
  return Object.fromEntries([...Object.entries(others).slice(1 - kept), [key, value]]);
}
