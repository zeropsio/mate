import { expect, it } from "vite-plus/test";

import { resolveAndPersistPreferredEditor } from "./editorPreferences";
import { createMemoryStorage } from "./lib/storage";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

// witness: apps/web/src/editorPreferences.ts | if (editor) lastEditorPreference.write(editor); → if (editor && stored) lastEditorPreference.write(editor);
it("RP10: A corrupt saved editor is replaced with an available editor when opening a file", async () => {
  const account = "account-a";
  const key = accountStorageKeyOf(account, "t3code:last-editor");
  const storage = createMemoryStorage();
  storage.setItem(key, "garbage");
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }),
  });

  try {
    openAccountLifetime(account);
    expect(resolveAndPersistPreferredEditor(["vscode"])).toBe("vscode");
    expect(storage.getItem(key)).toBe('"vscode"');
  } finally {
    await closeAccountLifetime();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
