// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import type { PromptStashEntry } from "../../promptStashStore";
import { ComposerStashMenu } from "./ComposerStashMenu";

const prompt = (id: string): PromptStashEntry => ({
  id,
  prompt: `Prompt ${id}`,
  createdAt: "2026-12-13T09:00:00.000Z",
  attachments: [],
  droppedImageNames: [],
});

const press = (init: KeyboardEventInit) =>
  document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));

// witness: apps/web/src/components/chat/ComposerStashMenu.tsx | if (!event.repeat) { → if (true) {
it("CS-HELDDELETE: Holding ⌘⌫ in the open stash deletes the highlighted prompt once, and ⌘⇧⌫ deletes none; breaks: a held key deletes every stashed prompt, with no undo", () => {
  const deleted: string[] = [];
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      createElement(ComposerStashMenu, {
        entries: [prompt("a"), prompt("b"), prompt("c")],
        composerFormRef: { current: null },
        onRestore: () => {},
        onDelete: (entry: PromptStashEntry) => deleted.push(entry.id),
        onClose: () => {},
      }),
    ),
  );

  act(() => press({ key: "Backspace", metaKey: true, shiftKey: true }));
  expect(deleted).toEqual([]);
  act(() => press({ key: "Backspace", metaKey: true }));
  for (let repeat = 0; repeat < 3; repeat += 1) {
    act(() => press({ key: "Backspace", metaKey: true, repeat: true }));
  }
  act(() => document.body.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace" })));
  expect(deleted).toEqual(["a"]);

  act(() => root.unmount());
  host.remove();
});
