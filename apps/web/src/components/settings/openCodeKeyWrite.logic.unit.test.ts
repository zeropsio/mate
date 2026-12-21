import { expect, it } from "vite-plus/test";

import { keyWriteHeld } from "./openCodeKeyWrite.logic";

// witness: apps/web/src/components/settings/openCodeKeyWrite.logic.ts |   return write !== null && write.answered && keySet === write.set ? null : write; →   return write !== null && keySet === write.set ? null : write;
it("TI-KEY-REPLACE-HELD: A key's Replace holds its row until the server took the new key, though the settings say a key is set before and after; breaks: Remove key is offered while the new key is still being saved", () => {
  const replacing = { set: true, answered: false };
  expect(keyWriteHeld(replacing, true)).toBe(replacing);
  expect(keyWriteHeld({ set: true, answered: true }, true)).toBeNull();
  // Taken, the line holds until the settings say it.
  const removed = { set: false, answered: true };
  expect(keyWriteHeld(removed, true)).toBe(removed);
  expect(keyWriteHeld(removed, false)).toBeNull();
  expect(keyWriteHeld(null, true)).toBeNull();
});
