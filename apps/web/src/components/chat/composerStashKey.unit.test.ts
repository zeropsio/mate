// @vitest-environment happy-dom

import { expect, it } from "vite-plus/test";

import { isComposerStashKey } from "./composerStashKey";

// witness: apps/web/src/components/chat/composerStashKey.ts | !isEditableFocused(target) || → true ||
it("CS-STASHHERE: ⌘S stashes the composer's draft from the composer or from no field, never from another field or under a dialog the composer is not in; breaks: saving in the Files editor or a settings field empties the composer into the stash", () => {
  const form = document.createElement("form");
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "true");
  form.append(editor);
  const search = document.createElement("input");
  const button = document.createElement("button");
  document.body.append(form, search, button);

  expect(isComposerStashKey(editor, form)).toBe(true);
  expect(isComposerStashKey(button, form)).toBe(true);
  expect(isComposerStashKey(search, form)).toBe(false);

  const dialog = document.createElement("div");
  dialog.setAttribute("data-slot", "dialog-popup");
  dialog.setAttribute("data-open", "");
  document.body.append(dialog);
  expect(isComposerStashKey(editor, form)).toBe(false);
  dialog.append(form);
  expect(isComposerStashKey(editor, form)).toBe(true);
  document.body.replaceChildren();
});
