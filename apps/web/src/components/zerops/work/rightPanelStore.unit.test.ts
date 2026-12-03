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

// witness: apps/web/src/rightPanelStore.ts | workByGroupId: state.workByGroupId, → workByGroupId: {},
it("WK31: The Work page's tab and change and the application's Mine preference survive reloading the account", async () => {
  store.getState().setWorkMine(app, true);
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

// witness: apps/web/src/rightPanelStore.ts | workBySavedId.set(surface.id, page); → workBySavedId.set(page.id, page);
it("WK32: A saved draft or change page remains open when its conversation adopts the Work page", async () => {
  const draft = { id: "draft:recipes:web:42", kind: "draft", groupId: app, ...change } as const;
  const checked = {
    id: "change:recipes:web:43",
    kind: "change",
    groupId: app,
    ...change,
    number: 43,
  } as const;
  const files = { id: "files", kind: "files" } as const;
  const work = {
    id: "work:recipes",
    kind: "work",
    groupId: app,
    tab: "preview",
    work: { repository: change.repository, number: 44 },
  } as const;
  for (const active of [draft, checked, work, files]) {
    storage.setItem(
      storageKey!,
      JSON.stringify({
        version: 24,
        state: {
          byThreadKey: {
            [scopedThreadKey(thread)]: {
              isOpen: true,
              activeSurfaceId: active.id,
              surfaces: [files, draft, checked, work],
            },
          },
        },
      }),
    );
    await store.persist.rehydrate();
    expect(panel()).toEqual({
      isOpen: true,
      activeSurfaceId: active === files ? files.id : work.id,
      surfaces: [
        files,
        "number" in active
          ? {
              ...work,
              tab: "draft",
              work: { repository: active.repository, number: active.number },
            }
          : work,
      ],
    });
  }
});

// witness: apps/web/src/rightPanelStore.ts | openedWork.add(workPageWorkKey(groupId, work)); → openedWork.delete(workPageWorkKey(groupId, work));
it("WK+1: Migrating a closed draft page keeps that work closed when its ready result arrives again", async () => {
  const threadKey = scopedThreadKey(thread);
  const draft = { id: "draft:recipes:web:42", kind: "draft", groupId: app, ...change };
  const priorOpenedWork = JSON.stringify([app, "web", 41]);
  storage.setItem(
    storageKey!,
    JSON.stringify({
      version: 24,
      state: {
        openedWorkByThreadKey: { [threadKey]: [priorOpenedWork] },
        byThreadKey: {
          [threadKey]: {
            isOpen: false,
            activeSurfaceId: draft.id,
            surfaces: [draft],
          },
        },
      },
    }),
  );
  await store.persist.rehydrate();
  expect(panel()).toEqual({
    isOpen: false,
    activeSurfaceId: "work:recipes",
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, tab: "draft", work: change }],
  });
  expect(store.getState().openedWorkByThreadKey[threadKey]).toEqual([
    priorOpenedWork,
    JSON.stringify([app, "web", 42]),
  ]);
});
