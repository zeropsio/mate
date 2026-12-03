import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { createJSONStorage } from "zustand/middleware";

import { createMemoryStorage, type StateStorage } from "~/lib/storage";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";

const thread = { environmentId: EnvironmentId.make("wren"), threadId: ThreadId.make("thread") };
const change = { repository: "web", number: 42 };
const app = "recipes";
const store = useRightPanelStore;
const { name: storageKey, storage: browserStorage } = store.persist.getOptions();
const panel = () => selectThreadRightPanelState(store.getState().byThreadKey, thread);
let storage: StateStorage;

beforeEach(() => {
  storage = createMemoryStorage();
  store.persist.setOptions({ storage: createJSONStorage(() => storage) });
});

afterEach(() => {
  store.setState(store.getInitialState(), true);
  store.persist.setOptions({ storage: browserStorage });
});

// witness: apps/web/src/rightPanelStore.ts | return upsertSurface(current, surface, { replace: true }); → return upsertSurface(current, surface);
it("WK30: Opening a different Work target in a conversation retargets that application's page without adding a tab", () => {
  const { openWork } = store.getState();
  openWork(thread, { groupId: app, tab: "draft", work: change });
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, tab: "draft", work: change }],
  });

  openWork(thread, { groupId: "ledger", tab: "production" });
  openWork(thread, { groupId: app, tab: "preview" });
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [
      { id: "work:recipes", kind: "work", groupId: app, tab: "preview" },
      { id: "work:ledger", kind: "work", groupId: "ledger", tab: "production" },
    ],
  });
});

// witness: apps/web/src/rightPanelStore.ts | partialize: ({ byThreadKey, workByGroupId }) => ({ byThreadKey, workByGroupId }), → partialize: ({ byThreadKey }) => ({ byThreadKey, workByGroupId: {} }),
it("WK31: The Work page's tab and change and the application's Mine preference survive reloading the account", async () => {
  store.setState({ workByGroupId: { [app]: { mine: true } } });
  const work = { ...change, title: "Work title held by HQ" };
  store.getState().openWork(thread, { groupId: app, tab: "preview", work });
  const saved = await storage.getItem(storageKey!);
  expect(saved).not.toBeNull();
  store.setState(store.getInitialState(), true);
  storage.setItem(storageKey!, saved!);
  await store.persist.rehydrate();

  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, tab: "preview", work: change }],
  });
  expect(store.getState().workByGroupId).toEqual({ [app]: { mine: true } });
});

// witness: apps/web/src/rightPanelStore.ts | surface.kind === "change" && → surface.kind === "draft" &&
it("WK32: A saved draft or change page remains open when its conversation adopts the Work page", async () => {
  const draft = { id: "draft:recipes:web:42", kind: "draft", groupId: app, ...change };
  const checked = {
    id: "change:recipes:web:43",
    kind: "change",
    groupId: app,
    ...change,
    number: 43,
  };
  storage.setItem(
    storageKey!,
    JSON.stringify({
      version: 23,
      state: {
        byThreadKey: {
          [scopedThreadKey(thread)]: {
            isOpen: true,
            activeSurfaceId: draft.id,
            surfaces: [draft, checked],
          },
        },
      },
    }),
  );
  await store.persist.rehydrate();
  expect(panel()).toEqual({ isOpen: true, activeSurfaceId: draft.id, surfaces: [draft, checked] });

  store.getState().openWork(thread, { groupId: app, tab: "preview", work: change });
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [
      draft,
      checked,
      { id: "work:recipes", kind: "work", groupId: app, tab: "preview", work: change },
    ],
  });
});
