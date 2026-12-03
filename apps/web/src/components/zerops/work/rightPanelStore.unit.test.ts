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
  openWork(thread, { groupId: app, work: change });
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, work: change }],
  });

  const other = { repository: "ledger", number: 2 };
  const next = { taskId: "recipe" };
  openWork(thread, { groupId: "ledger", work: other });
  openWork(thread, { groupId: app, work: next });
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [
      { id: "work:recipes", kind: "work", groupId: app, work: next },
      { id: "work:ledger", kind: "work", groupId: "ledger", work: other },
    ],
  });
  store.getState().closeSurface(thread, "work:recipes");
  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:ledger",
    surfaces: [{ id: "work:ledger", kind: "work", groupId: "ledger", work: other }],
  });
  store.getState().closeSurface(thread, "work:ledger");
  expect(panel()).toEqual({ isOpen: false, activeSurfaceId: null, surfaces: [] });
});

// witness: apps/web/src/rightPanelStore.ts | Object.entries(state.byThreadKey).map(([key, panel]) → Object.entries({} as typeof state.byThreadKey).map(([key, panel])
it("WK31: The selected Work survives reloading the account", async () => {
  const work = { ...change, title: "Work title held by HQ" };
  store.getState().openWork(thread, { groupId: app, work });
  const saved = await storage.getItem(storageKey!);
  expect(saved).not.toBeNull();
  store.setState(store.getInitialState(), true);
  storage.setItem(storageKey!, saved!);
  await store.persist.rehydrate();

  expect(panel()).toEqual({
    isOpen: true,
    activeSurfaceId: "work:recipes",
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, work: change }],
  });
});

// witness: apps/web/src/rightPanelStore.ts | const page = workSurface({ groupId, work }); → const page = workSurface({ groupId, work: { repository, number: number + 1 } });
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
        {
          id: work.id,
          kind: work.kind,
          groupId: work.groupId,
          work:
            "number" in active
              ? { repository: active.repository, number: active.number }
              : work.work,
        },
      ],
    });
  }
});

// witness: apps/web/src/rightPanelStore.ts | openedWork.add(workPageWorkKey(groupId, work)); → openedWork.delete(workPageWorkKey(groupId, work));
it("WK59: Migrating a closed draft page keeps that work closed when its ready result arrives again", async () => {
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
    surfaces: [{ id: "work:recipes", kind: "work", groupId: app, work: change }],
  });
  expect(store.getState().openedWorkByThreadKey[threadKey]).toEqual([
    priorOpenedWork,
    JSON.stringify([app, "web", 42]),
  ]);
});
