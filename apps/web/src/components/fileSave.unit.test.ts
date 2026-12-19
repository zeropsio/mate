import { expect, it } from "vite-plus/test";

import { FileSaveCoordinator } from "./files/fileSaveCoordinator";
import { writableDraft } from "./files/useFileSaveCoordinator";

/** What an editor that typed "typed" writes when it closes, on a file the Mate says is `gone` or not. */
function writesOnClose(gone: boolean): number {
  let writes = 0;
  const coordinator = new FileSaveCoordinator({
    debounceMs: 500,
    persist: () => {
      writes += 1;
      return new Promise<never>(() => {});
    },
    onPendingChange: () => {},
    onConfirmed: () => {},
    isDraft: (contents) => writableDraft("typed", gone, contents),
  });
  coordinator.change("typed");
  coordinator.dispose();
  return writes;
}

// witness: apps/web/src/components/files/useFileSaveCoordinator.ts | return !gone && draft === contents; → return draft === contents;
it("RPB-DRAFTGONE: A draft never writes over a file the Mate says is gone or now a binary, not even when its editor closes, while a draft on a file still there is written; breaks: closing an editor saves text back over a file the agent deleted or replaced with a binary", () => {
  expect(writesOnClose(true)).toBe(0);
  expect(writesOnClose(false)).toBe(1);
  expect(writableDraft("newer", false, "typed")).toBe(false);
});
