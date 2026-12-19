import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { createMemoryStorage } from "./lib/storage";
import { useUiStateStore } from "./uiStateStore";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

const owner = "ui-state";
const storageKey = accountStorageKeyOf(owner, "t3code:ui-state:v1");
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let storage: ReturnType<typeof createMemoryStorage>;

beforeEach(() => {
  storage = createMemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: storage },
  });
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// witness: apps/web/src/uiStateStore.ts | const threadLastVisitedAtById = { ...stored.threadLastVisitedAtById }; → const threadLastVisitedAtById = { ...state.threadLastVisitedAtById };
it("RP-TABS-MERGE: A conversation read in another tab stays read when this tab saves its own reads, and one this tab marked unread stays unread; breaks: two open tabs erase each other's read marks, which come back unread after a reload", async () => {
  openAccountLifetime(owner);
  // Another tab, after this one loaded, read "theirs" and "marked" later than this tab knows.
  storage.setItem(
    storageKey,
    JSON.stringify({
      threadLastVisitedAtById: {
        theirs: "2026-12-19T10:00:00.000Z",
        marked: "2026-12-19T10:00:00.000Z",
      },
      threadChangedFilesExpansionVersion: 1,
      threadChangedFilesExpandedById: {},
    }),
  );
  useUiStateStore.getState().markThreadVisited("mine", "2026-12-19T09:00:00.000Z");
  useUiStateStore.getState().markThreadUnread("marked", "2026-12-19T08:00:00.000Z");
  await closeAccountLifetime();

  expect(JSON.parse(storage.getItem(storageKey) ?? "{}").threadLastVisitedAtById).toEqual({
    theirs: "2026-12-19T10:00:00.000Z",
    mine: "2026-12-19T09:00:00.000Z",
    marked: "2026-12-19T07:59:59.999Z",
  });
});
