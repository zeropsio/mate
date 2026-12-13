import { useEffect, useSyncExternalStore } from "react";

import {
  completeConfirmDialogClose,
  readConfirmDialogState,
  registerConfirmDialogHost,
  respondToConfirmDialog,
  subscribeConfirmDialog,
} from "../confirmDialog";
import { ConfirmDialog } from "./ConfirmDialog";

/** Draws what `askConfirm` asks, one ask at a time. */
export function ConfirmDialogHost() {
  const state = useSyncExternalStore(
    subscribeConfirmDialog,
    readConfirmDialogState,
    readConfirmDialogState,
  );

  useEffect(() => registerConfirmDialogHost(), []);

  const ask = state.status === "idle" ? null : state.ask;
  return (
    <ConfirmDialog
      open={state.status === "confirming"}
      onOpenChange={(open) => {
        if (!open) respondToConfirmDialog(false);
      }}
      onOpenChangeComplete={(open) => {
        if (!open) completeConfirmDialogClose();
      }}
      title={ask?.title ?? ""}
      description={ask?.description}
      confirm={ask?.confirm ?? ""}
      tone={ask?.tone ?? "primary"}
      onConfirm={() => respondToConfirmDialog(true)}
    />
  );
}
