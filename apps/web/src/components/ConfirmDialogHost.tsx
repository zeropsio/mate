import { useEffect, useSyncExternalStore } from "react";

import {
  completeConfirmDialogClose,
  readConfirmDialogState,
  registerConfirmDialogHost,
  respondToConfirmDialog,
  subscribeConfirmDialog,
  type ConfirmAsk,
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

  return (
    <ConfirmAskView
      ask={state.status === "idle" ? null : state.ask}
      open={state.status === "confirming"}
      onAnswer={respondToConfirmDialog}
      onClosed={completeConfirmDialogClose}
    />
  );
}

/** One ask drawn: going ahead answers yes, any other close answers no. */
export function ConfirmAskView(props: {
  readonly ask: ConfirmAsk | null;
  readonly open: boolean;
  readonly onAnswer: (confirmed: boolean) => void;
  readonly onClosed?: (() => void) | undefined;
}) {
  const { ask, onAnswer, onClosed } = props;
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) onAnswer(false);
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed?.();
      }}
      title={ask?.title ?? ""}
      description={ask?.description}
      confirm={ask?.confirm ?? ""}
      tone={ask?.tone ?? "primary"}
      onConfirm={() => onAnswer(true)}
    />
  );
}
