import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import ThreadTerminalDrawer from "./components/ThreadTerminalDrawer";
import { selectThreadDiffPanelSelection, useDiffPanelStore } from "./diffPanelStore";
import { createMemoryStorage } from "./lib/storage";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "./terminalUiStateStore";
import { DEFAULT_THREAD_TERMINAL_HEIGHT } from "./types";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

const owner = "account-a";
const environmentId = EnvironmentId.make("mate-a");
const thread = { environmentId, threadId: ThreadId.make("thread-a") };
const otherThread = { environmentId, threadId: ThreadId.make("thread-b") };
const threadKey = scopedThreadKey(thread);
const otherThreadKey = scopedThreadKey(otherThread);

const diffKey = accountStorageKeyOf(owner, "t3code:diff-panel-state:v2");
const legacyDiffKey = accountStorageKeyOf(owner, "t3code:diff-panel-state:v1");
const terminalKey = accountStorageKeyOf(owner, "t3code:terminal-state:v2");
const legacyTerminalKey = accountStorageKeyOf(owner, "t3code:terminal-state:v1");

let storage: ReturnType<typeof createMemoryStorage>;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

function save(key: string, version: number, state: unknown) {
  const bytes = `${JSON.stringify({ version, state })}\n`;
  storage.setItem(key, bytes);
  return bytes;
}

beforeEach(() => {
  storage = createMemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: storage, innerHeight: 1000 },
  });
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

// witness: apps/web/src/terminalUiStateStore.ts | terminalUiStateByThreadKey: ForwardCompatibleRecord( → terminalUiStateByThreadKey: Schema.Record(Schema.String,
it("RP7: An unreadable terminal layout defaults its thread and keeps other threads' layouts", async () => {
  const saved = {
    terminalOpen: true,
    terminalHeight: 360,
    terminalIds: ["shell", "logs"],
    activeTerminalId: "removed",
    terminalGroups: [{ id: "split", terminalIds: ["shell", "logs"], splitDirection: "vertical" }],
    activeTerminalGroupId: "old-group",
  };
  const legacyBytes = save(legacyTerminalKey, 4, {
    terminalUiStateByThreadKey: { [threadKey]: saved },
  });
  save(terminalKey, 0, {
    terminalUiStateByThreadKey: {
      [threadKey]: { ...saved, terminalIds: "x" },
      [otherThreadKey]: saved,
    },
  });

  openAccountLifetime(owner);
  const { terminalUiStateByThreadKey, setTerminalOpen } = useTerminalUiStateStore.getState();
  const recovered = selectThreadTerminalUiState(terminalUiStateByThreadKey, thread);
  expect(recovered).toEqual({
    terminalOpen: false,
    terminalHeight: DEFAULT_THREAD_TERMINAL_HEIGHT,
    terminalIds: [],
    activeTerminalId: "",
    terminalGroups: [],
    activeTerminalGroupId: "",
  });
  expect(selectThreadTerminalUiState(terminalUiStateByThreadKey, otherThread)).toEqual({
    ...saved,
    activeTerminalId: "shell",
    activeTerminalGroupId: "split",
  });

  const markup = renderToStaticMarkup(
    createElement(ThreadTerminalDrawer, {
      threadRef: thread,
      threadId: thread.threadId,
      cwd: "/workspace",
      height: recovered.terminalHeight,
      terminalIds: recovered.terminalIds,
      activeTerminalId: recovered.activeTerminalId,
      terminalGroups: recovered.terminalGroups,
      activeTerminalGroupId: recovered.activeTerminalGroupId,
      focusRequestId: 0,
      onSplitTerminal: () => {},
      onSplitTerminalVertical: () => {},
      onNewTerminal: () => setTerminalOpen(thread, true),
      onActiveTerminalChange: () => {},
      onCloseTerminal: () => {},
      onHeightChange: () => {},
      onAddTerminalContext: () => {},
      keybindings: [],
    }),
  );
  expect(markup).toContain("<button");

  setTerminalOpen(thread, true);
  await closeAccountLifetime();
  expect(storage.getItem(legacyTerminalKey)).toBe(legacyBytes);
});

// witness: apps/web/src/diffPanelStore.ts | byThreadKey: ForwardCompatibleRecord(DiffPanelSelection), → byThreadKey: Schema.Record(Schema.String, DiffPanelSelection),
it("RP8: An unreadable diff selection or render mode uses its default without losing other selections", () => {
  save(diffKey, 0, {
    byThreadKey: {
      [threadKey]: { kind: "future", repository: "api" },
      [otherThreadKey]: { kind: "unstaged", repository: "web" },
    },
    diffRenderMode: "unified",
  });

  openAccountLifetime(owner);
  const { byThreadKey, diffRenderMode } = useDiffPanelStore.getState();
  expect(selectThreadDiffPanelSelection(byThreadKey, thread)).toEqual({
    kind: "branch",
    baseRef: null,
  });
  expect(selectThreadDiffPanelSelection(byThreadKey, otherThread)).toEqual({
    kind: "unstaged",
    repository: "web",
  });
  expect(diffRenderMode).toBe("stacked");
});

// witness: apps/web/src/diffPanelStore.ts | ForwardCompatibleRecord(Schema.NullOr(Schema.String)) → Schema.Record(Schema.String, Schema.NullOr(Schema.String))
it("RP-BASEKEPT: A saved comparison base survives any storage version and an unreadable base in another repository", async () => {
  const legacyBytes = save(legacyDiffKey, 3, {
    branchBaseRefByThreadKey: { [threadKey]: { api: "origin/main" } },
  });
  const bases = { "": "main", api: "origin/review", web: null };
  for (const version of [0, 3, 99]) {
    save(diffKey, version, {
      branchBaseRefByThreadKey: {
        [threadKey]: { ...bases, constructor: { ref: "unreadable" } },
        [otherThreadKey]: { web: "release" },
      },
    });

    openAccountLifetime(owner);
    const store = useDiffPanelStore.getState();
    expect(store.branchBaseRefByThreadKey, `storage version ${version}`).toEqual({
      [threadKey]: bases,
      [otherThreadKey]: { web: "release" },
    });
    store.selectGitScope(thread, "branch", "api");
    expect(
      selectThreadDiffPanelSelection(useDiffPanelStore.getState().byThreadKey, thread),
    ).toEqual({
      kind: "branch",
      baseRef: "origin/review",
      repository: "api",
    });
    store.selectGitScope(thread, "branch", "constructor");
    expect(
      selectThreadDiffPanelSelection(useDiffPanelStore.getState().byThreadKey, thread),
    ).toEqual({
      kind: "branch",
      baseRef: null,
      repository: "constructor",
    });
    await closeAccountLifetime();
  }
  expect(storage.getItem(legacyDiffKey)).toBe(legacyBytes);
});
