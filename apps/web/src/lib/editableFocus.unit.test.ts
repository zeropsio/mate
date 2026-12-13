// @vitest-environment happy-dom

import { expect, it } from "vite-plus/test";

import { isEditableFocused } from "./editableFocus";

// witness: apps/web/src/lib/editableFocus.ts | while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement; → element = element ?? null;
it("WL-SHADOWTYPED: A key typed into an editor inside a shadow root, as the Files editor is, counts as typing in a field, and one on that root's plain text does not; breaks: digits typed into a file answer the agent's waiting question", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "true");
  editor.tabIndex = 0;
  const label = document.createElement("span");
  label.tabIndex = 0;
  root.append(editor, label);

  editor.focus();
  expect(isEditableFocused(host)).toBe(true);
  label.focus();
  expect(isEditableFocused(host)).toBe(false);
  host.remove();
});
