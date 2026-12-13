import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import type { PromptStashEntry } from "./promptStashStore";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

const owner = "prompt-stash-storage";
const stashKey = accountStorageKeyOf(owner, "t3code:prompt-stash:v2");
const prompt = (id: string, text: string): PromptStashEntry => ({
  id,
  prompt: text,
  createdAt: "2026-01-01T00:00:00.000Z",
  attachments: [],
  droppedImageNames: [],
});

const first = prompt("first", "Review the changes");
const unreadable = { ...prompt("first", "Keep this prompt"), pendingImageCount: 2 ** 32 };
const last = { ...prompt("last", "Check the release"), futureField: { revision: 3 } };
const savedEntries = [first, unreadable, last];
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

let storage: Map<string, string>;
let store: typeof import("./promptStashStore").usePromptStashStore;

function storedEntries(): unknown {
  return JSON.parse(storage.get(stashKey)!).state.entries;
}

beforeEach(async () => {
  storage = new Map();
  const localStorage = {
    get length() {
      return storage.size;
    },
    key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
  store = (await import("./promptStashStore")).usePromptStashStore;
  storage.set(stashKey, JSON.stringify({ version: 2, state: { entries: savedEntries } }));
  openAccountLifetime(owner);
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// witness: apps/web/src/promptStashStore.ts | ForwardCompatibleArray(IndexedStashEntry) → Schema.Array(IndexedStashEntry)
it("RP4: A saved prompt stash offers the readable prompts in order when an entry cannot be decoded", () => {
  expect(store.getState().entries.map((entry) => entry.prompt)).toEqual([
    "Review the changes",
    "Check the release",
  ]);
});

// witness: apps/web/src/promptStashStore.ts | const nextEntries = [newSlot(entry), ...currentEntries(get().entries)]; → const nextEntries = [newSlot(entry), ...currentEntries(get().entries).filter((slot) => slot.entry !== undefined)];
it("RP5: Stashing a prompt keeps every untouched saved entry in order, including unreadable entries", () => {
  const next = { ...prompt("next", "Describe the screenshot"), pendingImageCount: 1 };
  expect(store.getState().stashEntry(next)).toEqual({
    evicted: null,
    written: true,
    durable: true,
  });
  expect(storedEntries()).toEqual([next, ...savedEntries]);

  const images = {
    attachments: [
      {
        id: "photo",
        name: "screenshot.png",
        mimeType: "image/png",
        sizeBytes: 1,
        dataUrl: "data:image/png;base64,AA==",
      },
    ],
    droppedImageNames: [],
    unreadableImageNames: [],
  };
  expect(store.getState().finalizeEntryImages(next.id, images)).toEqual({
    attached: true,
    durable: true,
  });
  expect(storedEntries()).toEqual([{ ...next, ...images, pendingImageCount: 0 }, ...savedEntries]);
});

// witness: apps/web/src/promptStashStore.ts | const nextEntries = entries.filter((slot) => slot.entry?.id !== entryId); → const nextEntries = entries.filter((slot) => slot.entry && slot.entry.id !== entryId);
it("RP6: Taking a readable stashed prompt leaves even an unreadable entry with the same id in storage", () => {
  expect(store.getState().takeEntry(first.id)).toEqual({ entry: first, durable: true });
  expect(storedEntries()).toEqual([unreadable, last]);
});

// witness: apps/web/src/zerops/accountLifetime.ts |   if (accountId !== null) { →   if (accountId === "") {
it("RP-STASHLATE: A saved prompt stash is offered when its store loads after the account opened, as a conversation's code loads after sign-in; breaks: stashed prompts vanish from the composer after a reload though the browser still holds them", async () => {
  // A second instance of the module, loaded while the account is open, beside the one above.
  const lateModule: string = "./promptStashStore?loaded-after-sign-in";
  const late = ((await import(lateModule)) as typeof import("./promptStashStore"))
    .usePromptStashStore;
  await Promise.resolve();
  expect(late.getState().entries.map((entry) => entry.prompt)).toEqual([
    "Review the changes",
    "Check the release",
  ]);
});
