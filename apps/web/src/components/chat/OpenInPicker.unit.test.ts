import { expect, it } from "vite-plus/test";
import { editorOptionsOf } from "./OpenInPicker.tsx";

// witness: apps/web/src/components/chat/OpenInPicker.tsx | availableEditors === undefined ? null : → false ? null :
it("CS-EDITORSUNREAD: A Mate whose editors are not read yet offers no editor list; breaks: the picker says no installed editors were found before the Mate has answered", () => {
  expect(editorOptionsOf("MacIntel", undefined)).toEqual(null);
  expect(editorOptionsOf("MacIntel", [])?.length).toBe(0);
  expect(editorOptionsOf("MacIntel", ["vscode"])?.map((option) => option.value)).toEqual([
    "vscode",
  ]);
});
