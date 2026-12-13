import { expect, it } from "vite-plus/test";

import {
  askConfirm,
  completeConfirmDialogClose,
  readConfirmDialogState,
  registerConfirmDialogHost,
  respondToConfirmDialog,
  type ConfirmAsk,
} from "./confirmDialog";

const ask = (title: string): ConfirmAsk => ({ title, confirm: "Delete", tone: "destructive" });

// witness: apps/web/src/confirmDialog.ts | if (registeredHostCount === 0) return Promise.resolve(false); → if (registeredHostCount === 0) return Promise.resolve(true);
it("RP-CONFIRMASK: A confirmation asks one question at a time and nothing goes ahead unasked", async () => {
  expect(await askConfirm(ask("Delete with no host?"))).toBe(false);

  const unregister = registerConfirmDialogHost();
  const first = askConfirm(ask("Delete the first?"));
  const second = askConfirm(ask("Delete the second?"));
  expect(readConfirmDialogState()).toEqual({ status: "confirming", ask: ask("Delete the first?") });

  respondToConfirmDialog(true);
  expect(await first).toBe(true);
  expect(readConfirmDialogState().status).toBe("closing");
  completeConfirmDialogClose();
  expect(readConfirmDialogState()).toEqual({
    status: "confirming",
    ask: ask("Delete the second?"),
  });

  unregister();
  expect(await second).toBe(false);
  expect(readConfirmDialogState()).toEqual({ status: "idle" });
});
