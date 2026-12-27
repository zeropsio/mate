import { ForwardCompatibleArray, ForwardCompatibleRecord } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, expectTypeOf, it } from "vite-plus/test";
import { createStore } from "zustand/vanilla";

import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "../zerops/accountLifetime";
import { createMemoryStorage } from "./storage";
import { storedStore, storedValue } from "./storedState";

const STORE = "layout";
const OWNER = "account-a";
const fields = {
  mode: Schema.Literals(["auto", "manual"]),
  list: ForwardCompatibleArray(
    Schema.Union([
      Schema.Struct({ kind: Schema.Literal("chat"), title: Schema.String }),
      Schema.Struct({ kind: Schema.Literal("terminal"), id: Schema.Number }),
    ]),
  ),
  map: ForwardCompatibleRecord(Schema.Struct({ open: Schema.Boolean })),
  label: Schema.String.pipe(
    Schema.decodeTo(
      Schema.String,
      SchemaTransformation.transform({
        decode: (value) => {
          if (value === "broken") throw new Error("Label format is unreadable");
          return value;
        },
        encode: (value) => value,
      }),
    ),
  ),
  width: Schema.NumberFromString,
};

interface Layout {
  mode: "auto" | "manual";
  list: typeof fields.list.Type;
  map: typeof fields.map.Type;
  label: string;
  width: number;
  transient: string;
  setTransient: (value: string) => void;
}

const createLayout = () =>
  createStore<Layout>()(
    storedStore(STORE, fields, (set) => ({
      mode: "auto",
      list: [],
      map: {},
      label: "default",
      width: 250,
      transient: "",
      setTransient: (transient) => set({ transient }),
    })),
  );
const store = createLayout();

let storage: ReturnType<typeof createMemoryStorage>;
let events: EventTarget;
let storageDenied: boolean;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const storedKey = (owner = OWNER) => accountStorageKeyOf(owner, STORE);

function save(state: unknown, owner = OWNER, version?: number): string {
  const bytes = `${JSON.stringify({ state, version })}\n`;
  storage.setItem(storedKey(owner), bytes);
  return bytes;
}

beforeEach(() => {
  const memory = createMemoryStorage();
  storageDenied = false;
  storage = {
    ...memory,
    getItem: (key) => {
      if (storageDenied) throw new DOMException("Storage denied", "SecurityError");
      return memory.getItem(key);
    },
  };
  events = Object.assign(new EventTarget(), { localStorage: storage, CustomEvent });
  Object.defineProperty(globalThis, "window", { configurable: true, value: events });
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// witness: apps/web/src/lib/storedState.ts | : initial[field]; → : current[field];
it("WL18: A saved store field of the wrong type takes its initial value and leaves readable fields intact", async () => {
  expectTypeOf<
    Parameters<typeof storedStore<Layout, { mode: Schema.String }>>[1]["mode"]
  >().toBeNever();
  expectTypeOf<
    Parameters<typeof storedStore<Layout, { mode: Schema.Literal<"manual"> }>>[1]["mode"]
  >().toBeNever();
  expectTypeOf<
    Parameters<typeof storedStore<Layout, { mode: Schema.Any }>>[1]["mode"]
  >().toBeNever();
  expectTypeOf<
    Parameters<typeof storedStore<Layout, { obsolete: Schema.String }>>[1]["obsolete"]
  >().toBeNever();

  openAccountLifetime(OWNER);
  store.setState({ mode: "manual" });
  const list = [{ kind: "chat", title: "Review" }];
  const map = { left: { open: true } };
  save({ mode: 17, list, map }, OWNER, 0);
  await store.persist.rehydrate();

  expect(store.getState().mode).toBe("auto");
  expect(store.getState().list).toEqual(list);
  expect(store.getState().map).toEqual(map);
});

// witness: apps/web/src/lib/storedState.ts | return raw === null ? null : decodeEnvelope(raw); → return raw === null ? null : JSON.parse(raw);
it("WL19: A saved store opens with any envelope version and leaves the stored bytes intact", async () => {
  for (const version of [0, 27, 999, undefined]) {
    const saved = save({ mode: "manual" }, OWNER, version);
    expect(store.getState().mode).toBe("auto");
    openAccountLifetime(OWNER);
    expect(store.getState().mode, `version ${version}`).toBe("manual");
    expect(storage.getItem(storedKey()), `version ${version}`).toBe(saved);
    await closeAccountLifetime();
  }
});

// witness: packages/contracts/src/baseSchemas.ts | Schema.UndefinedOr(element).pipe(Schema.catchDecoding(() => Effect.succeedSome(undefined))) → Schema.UndefinedOr(element)
it("WL20: A saved list drops unknown kinds and damaged known members and keeps the remaining entries in order", () => {
  const chat = { kind: "chat", title: "Review" };
  const terminal = { kind: "terminal", id: 2 };
  save({ list: [terminal, { kind: "future" }, { kind: "terminal", id: "old" }, chat] });
  openAccountLifetime(OWNER);

  expect(store.getState().list).toEqual([terminal, chat]);
});

// witness: apps/web/src/lib/storedState.ts | return storageOr(key, read, null); → return read();
it("WL21: A store finishes opening on its defaults when the saved text is damaged or browser storage denies the read", async () => {
  for (const text of ["not JSON", '{"state":']) {
    storage.setItem(storedKey(), text);
    openAccountLifetime(OWNER);
    expect(store.persist.hasHydrated()).toBe(true);
    expect(store.getState().mode).toBe("auto");
    await closeAccountLifetime();
  }

  storageDenied = true;
  openAccountLifetime(OWNER);
  expect(store.persist.hasHydrated()).toBe(true);
  expect(store.getState().mode).toBe("auto");
});

// witness: apps/web/src/lib/storedState.ts | return state; → return { ...raw, ...state };
it("WL22: A saved store ignores undeclared keys when it opens and omits them on its next write", () => {
  save({
    mode: "manual",
    futurePanel: true,
    transient: "from disk",
    setTransient: "not an action",
  });
  openAccountLifetime(OWNER);
  expect(store.getState()).not.toHaveProperty("futurePanel");
  expect(store.getState().transient).toBe("");

  store.getState().setTransient("in memory");
  const saved = JSON.parse(storage.getItem(storedKey())!);
  expect(saved.state).not.toHaveProperty("futurePanel");
});

// witness: apps/web/src/lib/storedState.ts | entries.map(([field, schema]) => [field, Schema.encodeSync(schema)(state[field])]), → [...Object.entries(state), ...entries.map(([field, schema]) => [field, Schema.encodeSync(schema)(state[field])])],
it("WL23: Updating a store writes only the declared fields", () => {
  save({ mode: "manual" });
  openAccountLifetime(OWNER);
  store.getState().setTransient("in memory");

  const saved = JSON.parse(storage.getItem(storedKey())!);
  expect(Object.keys(saved.state).sort()).toEqual(["label", "list", "map", "mode", "width"]);
  expect(saved.state.mode).toBe("manual");
});

// witness: apps/web/src/lib/storedState.ts | onAccountLifetimeClose(() => reset(defaults, true)); → onAccountLifetimeClose(() => api.setState(defaults, true));
it("WL24: Closing an account resets the store without overwriting its saved state, and opening an account reads that account's state", async () => {
  const otherOwner = "account-b";
  const first = save({ mode: "manual", label: "first account" });
  const second = save({ mode: "auto", label: "second account" }, otherOwner);
  openAccountLifetime(OWNER);
  expect(store.getState().label).toBe("first account");

  await closeAccountLifetime();
  expect(store.getState().mode).toBe("auto");
  expect(store.getState().label).toBe("default");
  expect(storage.getItem(storedKey())).toBe(first);

  openAccountLifetime(otherOwner);
  expect(store.getState().label).toBe("second account");
  expect(storage.getItem(storedKey(otherOwner))).toBe(second);
  openAccountLifetime(OWNER);
  expect(store.getState().label).toBe("first account");
});

// witness: apps/web/src/lib/storedState.ts | event.key === null || event.key === accountStorageKey(key) → event.key === key
it("WL25: A saved preference falls back on unreadable input, round-trips a write, and updates its reader when another tab writes", async () => {
  const key = "view-scale";
  const preference = storedValue(key, Schema.NumberFromString, 1);
  const scoped = accountStorageKeyOf(OWNER, key);
  function Preference() {
    const [value] = preference.useValue();
    return createElement("output", null, value);
  }

  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  let root: ReactTestRenderer | undefined;
  try {
    openAccountLifetime(OWNER);
    storage.setItem(scoped, "garbage");
    expect(preference.read()).toBe(1);
    storage.setItem(scoped, "17");
    expect(preference.read()).toBe(1);
    storageDenied = true;
    expect(preference.read()).toBe(1);
    storageDenied = false;

    await act(() => {
      root = create(createElement(Preference));
    });
    expect(root!.root.findByType("output").children).toEqual(["1"]);
    await act(() => preference.write(2));
    expect(preference.read()).toBe(2);
    expect(root!.root.findByType("output").children).toEqual(["2"]);

    await act(() => {
      storage.setItem(scoped, '"3"');
      events.dispatchEvent(Object.assign(new Event("storage"), { key: scoped }));
    });
    expect(root!.root.findByType("output").children).toEqual(["3"]);
  } finally {
    await act(() => root?.unmount());
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/lib/storedState.ts | storageOr(`${key}.${field}`, decodeField, Option.none()) → decodeField()
it("WL26: A store finishes opening on a field's initial value when its decode transform throws", () => {
  save({ label: "broken", mode: "manual" });
  openAccountLifetime(OWNER);

  expect(store.persist.hasHydrated()).toBe(true);
  expect(store.getState().label).toBe("default");
  expect(store.getState().mode).toBe("manual");
});

// witness: apps/web/src/lib/storedState.ts | Schema.encodeSync(schema)(state[field]) → state[field]
it("WL27: A saved field with different wire and memory types comes back in its memory type after a write and reopen", async () => {
  openAccountLifetime(OWNER);
  store.setState({ width: 360 });
  const saved = JSON.parse(storage.getItem(storedKey())!);
  expect(saved.state.width).toBe("360");

  const reopened = createLayout();
  expect(reopened.getState().width).toBe(250);
  await reopened.persist.rehydrate();
  expect(reopened.getState().width).toBe(360);
});

// witness: apps/web/src/lib/storedState.ts |     return JSON.stringify(was) === JSON.stringify(mine) ? disk : mine; →     return mine;
it("WL-TWOWINDOWS: Two windows of one browser keep each other's entries: a write changes only the conversations this window changed, an entry removed here stays removed, and a value that is no map is written only by the window that changed it; breaks: Ana reloads the window of one Mate and it opens another conversation than she left, as the other window put its old copy back", async () => {
  save({ map: { a: { open: true } }, mode: "auto" });
  const one = createLayout();
  const two = createLayout();
  openAccountLifetime(OWNER);
  const disk = () => JSON.parse(storage.getItem(storedKey())!).state;

  one.setState({ map: { ...one.getState().map, b: { open: true } } });
  two.setState({ map: { ...two.getState().map, c: { open: false } } });
  expect(disk().map).toEqual({ a: { open: true }, b: { open: true }, c: { open: false } });

  // One takes `a` away; two, which still holds it, changes `c` again: `a` is not brought back.
  const { a: _gone, ...rest } = one.getState().map;
  one.setState({ map: rest });
  two.setState({ map: { ...two.getState().map, c: { open: true } } });
  expect(disk().map).toEqual({ b: { open: true }, c: { open: true } });

  // A value that is no map is written only by the window that changed it.
  one.setState({ label: "one's" });
  two.setState({ map: { ...two.getState().map, d: { open: true } } });
  expect(disk().label).toBe("one's");
  two.setState({ label: "two's" });
  expect(disk().label).toBe("two's");

  // A reload reads what each window left.
  await closeAccountLifetime();
  const reloaded = createLayout();
  openAccountLifetime(OWNER);
  expect(reloaded.getState().map).toEqual({
    b: { open: true },
    c: { open: true },
    d: { open: true },
  });
});
