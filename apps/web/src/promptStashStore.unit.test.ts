import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, PROVIDER_SEND_TURN_MAX_ATTACHMENTS, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { reconcileInlinePicturePlaceholders } from "./lib/composerPictures";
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
let refuses: (key: string, value: string) => boolean = () => false;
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
    setItem: (key: string, value: string) => {
      if (refuses(key, value)) throw new Error("The quota has been exceeded.");
      storage.set(key, value);
    },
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

// witness: apps/web/src/promptStashStore.ts | ...(unrestored.length === 0 ? [] : [newSlot(leftover(entry, unrestored))]) → ...[]
it("RP-FULL-TABLE: What a restored stash gives the composer and what it leaves in the stash, by the room there is; breaks: the pictures past the composer's limit left the stash and were gone", () => {
  const place = reconcileInlinePicturePlaceholders("", 1);
  const picture = (id: string) => ({
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 1,
    dataUrl: "data:image/png;base64,AA==",
  });
  const shots: PromptStashEntry = {
    ...prompt("shots", `Compare ${place} with ${place}`),
    attachments: [picture("before"), picture("after")],
    pictureIds: ["before", "after"],
  };
  const onlyShots: PromptStashEntry = { ...shots, prompt: `${place}${place}` };
  const saving: PromptStashEntry = { ...prompt("shots", "Saving"), pendingImageCount: 2 };
  const table = [
    { entry: shots, room: 2 },
    { entry: shots, room: 1 },
    { entry: shots, room: 0 },
    { entry: onlyShots, room: 1 },
    { entry: onlyShots, room: 0 },
    { entry: saving, room: 8 },
  ].map(({ entry, room }) => {
    // The pictures are still being saved by this tab, so its own copy says so.
    store.setState({ entries: [entry] });
    storage.set(
      stashKey,
      JSON.stringify({ version: 2, state: { entries: [first, entry, unreadable] } }),
    );
    const back = store.getState().restoreEntry("shots", {
      heldIds: new Set(["held"]),
      room,
      hydrate: (attachments) => attachments,
    });
    const words = (text: string) => text.replaceAll(place, "[]");
    const stash = (storedEntries() as PromptStashEntry[]).map(
      ({ prompt: text, attachments }) =>
        `${words(text)}|${attachments.map(({ id }) => id).join("+")}`,
    );
    return {
      composer: back && `${words(back.prompt)}|${back.images.map(({ id }) => id).join("+")}`,
      stays: back?.stayed ?? null,
      stash,
    };
  });
  const around = (entry?: string) => [
    "Review the changes|",
    ...(entry ? [entry] : []),
    "Keep this prompt|",
  ];
  expect(table).toEqual([
    { composer: "Compare [] with []|before+after", stays: [], stash: around() },
    { composer: "Compare [] with |before", stays: ["after.png"], stash: around("[]|after") },
    {
      composer: "Compare  with |",
      stays: ["before.png", "after.png"],
      stash: around("[][]|before+after"),
    },
    { composer: "[]|before", stays: ["after.png"], stash: around("[]|after") },
    { composer: "|", stays: ["before.png", "after.png"], stash: around("[][]|before+after") },
    { composer: null, stays: null, stash: around("Saving|") },
  ]);
});

// witness: apps/web/src/components/chat/stashedImages.ts | const returned = returnImagesToDraft(target, unstored); → const returned: typeof unstored = [];
it("RP-SAVED-TABLE: Where a stashed prompt's pictures are once they are saved, by what the stash could keep; breaks: a picture too large for the stash, or refused by a full browser storage, is gone from the composer and the stash", async () => {
  const { settleStashedImages } = await import("./components/chat/stashedImages");
  const { useComposerDraftStore } = await import("./composerDraftStore");
  const place = reconcileInlinePicturePlaceholders("", 1);
  const picture = (id: string) => ({
    type: "image" as const,
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 1,
    previewUrl: "data:image/png;base64,AA==",
    file: new File(["1"], `${id}.png`, { type: "image/png" }),
  });
  const copyOf = ({ id, name, mimeType, sizeBytes, previewUrl }: ReturnType<typeof picture>) => ({
    id,
    name,
    mimeType,
    sizeBytes,
    dataUrl: previewUrl,
  });
  const small = picture("small");
  const large = picture("large");
  const others = Array.from({ length: PROVIDER_SEND_TURN_MAX_ATTACHMENTS }, (_, index) =>
    picture(`later-${index}`),
  );
  const cases = {
    "both kept": { words: "Compare", copies: [small, large], composer: [] },
    "one too large": { words: "Compare", copies: [small], composer: [] },
    "one too large, the composer full again": {
      words: "Compare",
      copies: [small],
      composer: others,
    },
    "only pictures, none kept": { words: "", copies: [], composer: [] },
    "storage full": { words: "Compare", copies: [small, large], composer: [], full: true },
    "deleted while saving": { words: "Compare", copies: [small], composer: [], deleted: true },
  };
  const table: Record<string, unknown> = {};
  for (const [name, play] of Object.entries(cases)) {
    const chat = scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make(name));
    storage.set(stashKey, JSON.stringify({ version: 2, state: { entries: [] } }));
    store.setState({ entries: [] });
    useComposerDraftStore.getState().addImages(chat, [...play.composer]);
    const { durable } = store.getState().stashEntry({
      ...prompt("saving", `${play.words}${place}${place}`),
      pendingImageCount: 2,
      pictureIds: ["small", "large"],
    });
    if ("deleted" in play) store.getState().takeEntry("saving");
    if ("full" in play) {
      refuses = (key, value) => key === stashKey && value.includes("base64");
    }
    const { attached } = settleStashedImages({
      entryId: "saving",
      target: chat,
      images: [small, large],
      candidates: play.copies.map(copyOf),
      durable,
    });
    refuses = () => false;
    const held = useComposerDraftStore.getState().getComposerDraft(chat)?.images ?? [];
    table[name] = {
      attached,
      composer: held
        .filter((image) => !others.some(({ id }) => id === image.id))
        .map(({ id }) => id),
      stash: (storedEntries() as PromptStashEntry[]).map(
        ({ attachments, droppedImageNames, pendingImageCount }) =>
          [
            ...attachments.map(({ id }) => id),
            ...droppedImageNames.map((dropped) => `dropped ${dropped}`),
            ...(pendingImageCount ? ["saving"] : []),
          ].join("+"),
      ),
    };
  }
  expect(table).toEqual({
    "both kept": { attached: true, composer: [], stash: ["small+large"] },
    "one too large": { attached: true, composer: ["large"], stash: ["small"] },
    "one too large, the composer full again": {
      attached: true,
      composer: [],
      stash: ["small+dropped large.png"],
    },
    "only pictures, none kept": { attached: true, composer: ["small", "large"], stash: [] },
    "storage full": { attached: true, composer: ["small", "large"], stash: [""] },
    "deleted while saving": { attached: false, composer: [], stash: [] },
  });
});
